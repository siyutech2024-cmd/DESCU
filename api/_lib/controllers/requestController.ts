import { createHash, randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { ruleCheckListing } from '../domain/ruleModeration.js';
import { HttpError, asyncHandler, badRequest, notFound, parseBody, parseParams, unauthorized } from '../lib/http.js';
import { callerAddress, withinLimit } from '../lib/limits.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import { resolveViewer, type AuthenticatedRequest } from '../middleware/userAuth.js';
import { contactOf } from '../domain/contact.js';
import { RequestInput } from '../schemas/pages.js';
import { namesFor } from '../services/requestService.js';
import type { SpokenLanguage } from '../services/searchUnderstanding.js';
import { isNotInstalled } from '../services/wholesaleCatalogue.js';

/**
 * Buy requests: somebody says what they want and what they can pay, and sellers see it without a name. An account is not needed:
 * then they leave a WhatsApp number or an e-mail that only the back office sees, and the browser keeps a key to take it down.
 */
const TABLE = 'buy_requests', DAYS = 60;
const ok = (error: { code?: string } | null) => { if (error) throw isNotInstalled(error) ? new HttpError(503, 'Requests are not installed (database/migrations/2026-12-26_pages_and_requests.sql)') : error; };
const hashed = (secret: string) => createHash('sha256').update(secret).digest('hex');
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Links, addresses and telephone numbers do not belong into what everybody reads. */
const CONTACT = /https?:|www\.|@|\.com|(?:\d[\s.-]?){8,}/i;

/** Which wanted page it belongs to: the one it was made on, or the one about the same thing. And what listings of it are called. */
const placeFor = async (q: string, lang: SpokenLanguage, slug?: string | null): Promise<{ page: string | null; words: string[] }> => {
    const { data } = await supabase.from('site_pages').select('slug, q, words').eq('kind', 'busco').eq('status', 'published').lte('publish_at', new Date().toISOString());
    const said = fold(q), pages = (data ?? []) as { slug: string; q: string | null; words: string[] }[];
    const same = (p: { q: string | null; words: string[] }) => [p.q ?? '', ...(p.words ?? [])].some(w => fold(w) === said);
    const page = pages.find(p => p.slug === slug && same(p)) ?? pages.find(same), on = page ?? pages.find(p => p.slug === slug && said.includes(fold(p.q ?? '-')));
    // A certain one of them: what the model makes of it, or else any of the kind.
    return { page: on?.slug ?? null, words: page?.words?.length ? page.words : await namesFor(q, lang, on?.words) };
};

/** POST /api/busco */
export const postRequest = asyncHandler<Request>(async (req, res) => {
    const input = parseBody(RequestInput, req.body), viewer = await resolveViewer(req), left = viewer ? null : contactOf(input.contact ?? '');
    if (!viewer && !left) throw badRequest('Leave a WhatsApp number or an e-mail');
    if (!/[\p{L}\p{N}]{2}/u.test(input.q) || CONTACT.test(input.q) || CONTACT.test(input.city ?? '') || !ruleCheckListing(input.q, '').ok) throw badRequest('Not allowed');
    if (!withinLimit(`busco:${callerAddress(req)}`, 8, 60 * 60_000)) throw new HttpError(429, 'Too many requests, try again later');
    const { page, words } = await placeFor(input.q, input.lang, input.page), secret = randomUUID(), now = new Date();
    const mine = supabase.from(TABLE).select('id').eq('q', input.q).eq('status', 'open');
    const { data: before, error: failed } = await (viewer ? mine.eq('user_id', viewer.id) : mine.eq('contact', left!.contact)).limit(1);
    ok(failed);
    const row = {
        page, q: input.q, words, max_price: input.max_price ?? null, city: input.city || null, user_id: viewer?.id ?? null, contact: left?.contact ?? null, contact_kind: left?.kind ?? null,
        secret: hashed(secret), shown: input.shown, source: input.source || null, lang: input.lang, expires_at: new Date(now.getTime() + DAYS * 86_400_000).toISOString(),
    };
    // The same thing again is a correction, not a second request.
    const { data, error } = before?.[0] ? await supabase.from(TABLE).update(row).eq('id', before[0].id).select('id').maybeSingle() : await supabase.from(TABLE).insert({ id: randomUUID(), status: 'open', created_at: now.toISOString(), ...row }).select('id').maybeSingle();
    ok(error);
    res.status(201).json({ id: data!.id, secret, page });
});

const Id = z.object({ id: z.guid() });
/** POST /api/busco/:id/close — found, or not wanted any more: by the account it belongs to or the browser that made it. */
export const closeRequest = asyncHandler<Request>(async (req, res) => {
    const { id } = parseParams(Id, req.params), { secret } = parseBody(z.object({ secret: z.string().max(80).optional() }), req.body), viewer = await resolveViewer(req);
    if (!viewer && !secret) throw unauthorized();
    const change = supabase.from(TABLE).update({ status: 'closed', closed_at: new Date().toISOString() }).eq('id', id);
    const { data, error } = await (viewer && !secret ? change.eq('user_id', viewer.id) : change.eq('secret', hashed(secret!))).select('id');
    ok(error);
    if (!data?.length) throw notFound('Request not found');
    res.json({ success: true });
});
/** GET /api/busco/mine */
export const myRequests = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { data, error } = await supabase.from(TABLE).select('id, page, q, max_price, city, shown, status, created_at, expires_at').eq('user_id', req.user!.id).eq('status', 'open').order('created_at', { ascending: false }).limit(50);
    res.set('Cache-Control', 'private, no-store');
    if (error && isNotInstalled(error)) return res.json([]);
    ok(error);
    res.json(data ?? []);
});

// ---------- the desk ----------

interface Row { id: string; page: string | null; q: string; words: string[]; max_price: number | null; city: string | null; user_id: string | null; contact: string | null; contact_kind: string | null; shown: boolean; status: string; source: string | null; lang: string | null; created_at: string; expires_at: string }
interface Find { request_id: string; product_id: string; found_at: string; told_at: string | null }
/** GET /api/admin/busco — every request with what came up for it. */
export const adminListRequests = asyncHandler<AdminRequest>(async (_req, res) => {
    const { data, error } = await supabase.from(TABLE).select('*').order('created_at', { ascending: false }).limit(500);
    if (error && isNotInstalled(error)) return res.json({ ready: false, requests: [] });
    ok(error);
    const rows = (data ?? []) as Row[], finds = rows.length > 0 ? ((await supabase.from('buy_request_finds').select('*').in('request_id', rows.map(r => r.id)).order('found_at', { ascending: false }).limit(2000)).data ?? []) as Find[] : [];
    const ids = [...new Set(finds.map(f => f.product_id))], listings = ids.length > 0 ? (await supabase.from('products').select('id, title, title_es, price, currency, images, status').in('id', ids.slice(0, 500))).data ?? [] : [];
    const byId = new Map(listings.map(l => [l.id as string, l]));
    res.json({
        ready: true,
        requests: rows.map(({ words: _w, ...r }) => ({
            ...r, secret: undefined, member: !!r.user_id, user_id: undefined,
            finds: finds.filter(f => f.request_id === r.id).flatMap(f => { const l = byId.get(f.product_id); return l && l.status === 'active' ? [{ id: l.id, title: l.title_es || l.title, price: Number(l.price), currency: l.currency || 'MXN', image: l.images?.[0] ?? null, told: !!f.told_at }] : []; }),
        })),
    });
});
/** PATCH /api/admin/busco/:id — hides, reopens or closes it, or notes that the person was told. */
export const adminChangeRequest = asyncHandler<AdminRequest>(async (req, res) => {
    const { id } = parseParams(Id, req.params), { status, told } = parseBody(z.object({ status: z.enum(['open', 'closed', 'hidden']).optional(), told: z.literal(true).optional() }), req.body);
    if (status) ok((await supabase.from(TABLE).update({ status, closed_at: status === 'open' ? null : new Date().toISOString() }).eq('id', id)).error);
    if (told) ok((await supabase.from('buy_request_finds').update({ told_at: new Date().toISOString() }).eq('request_id', id).is('told_at', null)).error);
    res.json({ success: true });
});
