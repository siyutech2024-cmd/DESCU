import type { Request } from 'express';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { asyncHandler, parseQuery } from '../lib/http.js';
import { callerAddress, withinLimit } from '../lib/limits.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import { BatchSchema, SIDES } from '../schemas/events.js';
import { chatgptReport } from '../services/chatgptService.js';

/** What visitors do, for the order of the goods and the numbers of the back office. No address, name or account is kept. */

const MACHINE = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|curl|python|axios|monitor/i;
const MISSING = new Set(['42P01', 'PGRST205', 'PGRST202', '42883']);
const header = (req: Request, name: string): string | null => {
    const v = req.headers[name];
    if (typeof v !== 'string' || !v) return null;
    try { return decodeURIComponent(v).slice(0, 80); } catch { return v.slice(0, 80); }
};

/** POST /api/e — a handful of events. The answer never says whether they were kept: nobody waits for it. */
export const takeEvents = asyncHandler<Request>(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const read = BatchSchema.safeParse(req.body);
    if (!read.success || read.data.events.length === 0 || MACHINE.test(String(req.headers['user-agent'] ?? '')) || !withinLimit(`events:${callerAddress(req)}`, 120, 60_000)) return res.status(204).end();
    const { visitor, visit, lang, device, source, events } = read.data, now = Date.now();
    const place = { country: header(req, 'x-vercel-ip-country'), region: header(req, 'x-vercel-ip-country-region'), city: header(req, 'x-vercel-ip-city') };
    const { error } = await supabase.from('site_events').insert(events.map(({ ago, extra, ...e }) => ({
        ...e, at: new Date(now - ago).toISOString(), visitor, visit, lang: lang ?? null, device: device ?? null, source: source || null, ...place, extra: extra ?? null,
    })), { defaultToNull: true });
    if (error && !MISSING.has(String(error.code))) console.error('[events]', error.message);
    res.status(204).end();
});

/** GET /api/admin/numbers?days=7&side=mayoreo */
export const eventNumbers = asyncHandler<AdminRequest>(async (req, res) => {
    const { days, side } = parseQuery(z.object({ days: z.coerce.number().int().min(1).max(90).default(7), side: z.enum([...SIDES.slice(0, 2), 'all'] as ['mayoreo', 'usado', 'all']).default('mayoreo') }), req.query);
    const { data, error } = await supabase.rpc('events_report', { p_days: days, p_side: side });
    if (error) {
        if (MISSING.has(String(error.code))) return res.json({ ready: false });
        throw error;
    }
    res.json({ ready: true, ...(data as object) });
});

/** GET /api/admin/numbers/chatgpt?days=7: who came from ChatGPT, and what ChatGPT did before. */
export const chatgptNumbers = asyncHandler<AdminRequest>(async (req, res) => {
    const { days } = parseQuery(z.object({ days: z.coerce.number().int().min(1).max(90).default(7) }), req.query), report = await chatgptReport(days);
    res.json(report ? { ready: true, ...report } : { ready: false });
});
