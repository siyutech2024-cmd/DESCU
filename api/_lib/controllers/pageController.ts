import type { Request } from 'express';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { pagePath } from '../domain/pages.js';
import { slugOf } from '../domain/pageText.js';
import { HttpError, asyncHandler, conflict, notFound, parseBody, parseParams, parseQuery } from '../lib/http.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import { PAGE_KINDS, PageInput } from '../schemas/pages.js';
import { BASE_URL, OG_IMAGE } from '../seo/site.js';
import { coverOf } from '../services/coverService.js';
import { draftPage, inChinese } from '../services/draftService.js';
import { hotWords } from '../services/hotService.js';
import { announceSoon } from '../services/indexing.js';
import { fill, forgetPages, livePages, pageView, pagesAbout, partsOfText, wantedNow, type PageRow } from '../services/pageService.js';
import { isNotInstalled } from '../services/wholesaleCatalogue.js';

/** Guides, wanted pages and themes: what everybody reads, and the desk where they are written. */
const CACHE = 'public, max-age=60, s-maxage=600, stale-while-revalidate=86400';
const notReady = () => new HttpError(503, 'Pages are not installed (database/migrations/2026-12-26_pages_and_requests.sql)');
const ok = (error: { code?: string } | null) => { if (error) throw isNotInstalled(error) ? notReady() : error; };
const Address = z.object({ kind: z.enum(PAGE_KINDS), slug: z.string().regex(/^[a-z0-9-]{1,80}$/) });

/** GET /api/pages?kind=guia&about=peluches&many=3 */
export const listPages = asyncHandler<Request>(async (req, res) => {
    const { kind, about, many } = parseQuery(z.object({ kind: z.enum(PAGE_KINDS).optional(), about: z.string().max(60).optional(), many: z.coerce.number().int().min(1).max(500).default(100) }), req.query);
    const pages = await livePages(kind);
    res.set('Cache-Control', CACHE);
    res.json({ pages: (about ? pagesAbout(pages, about, many) : pages.slice(0, many)) });
});
/** GET /api/pages/:kind/:slug — with the goods, listings and requests of today. */
export const readPage = asyncHandler<Request>(async (req, res) => {
    const { kind, slug } = parseParams(Address, req.params);
    const page = await pageView(kind, slug);
    if (!page) throw notFound('Page not found');
    // Requests should be there soon after somebody posted one.
    res.set('Cache-Control', kind === 'busco' ? 'public, max-age=0, s-maxage=30, stale-while-revalidate=300' : CACHE);
    res.json(page);
});
/** GET /api/busco — the newest requests of everybody. */
export const listWanted = asyncHandler<Request>(async (_req, res) => {
    res.set('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=300');
    res.json(await wantedNow(undefined, 40));
});
/** GET /portada/:kind/:file — the large picture of a page. */
export const cover = asyncHandler<Request>(async (req, res) => {
    const { kind, slug } = parseParams(Address, { kind: req.params.kind, slug: String(req.params.file).replace(/\.jpg$/, '') });
    const picture = await coverOf(kind, slug);
    if (!picture) return res.set('Cache-Control', 'public, s-maxage=600').redirect(302, OG_IMAGE);
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=2592000' }).send(picture);
});

// ---------- the desk ----------

/** GET /api/admin/pages */
export const adminListPages = asyncHandler<AdminRequest>(async (_req, res) => {
    const { data, error } = await supabase.from('site_pages').select('*').order('updated_at', { ascending: false }).limit(1000);
    if (error && isNotInstalled(error)) return res.json({ ready: false, pages: [] });
    ok(error);
    res.json({ ready: true, pages: data ?? [] });
});
const row = (input: PageInput) => ({
    ...input, words: input.kind === 'busco' && input.words.length === 0 && input.q ? [input.q.toLowerCase()] : input.words,
    publish_at: input.status === 'published' ? input.publish_at ?? new Date().toISOString() : input.publish_at, updated_at: new Date().toISOString(),
});
/** Search engines hear of it when it can be read; a page that waits for its day is told by the hourly round. */
const tell = (page: Pick<PageRow, 'kind' | 'slug' | 'status' | 'publish_at'>) => {
    if (page.status !== 'published' || (page.publish_at && Date.parse(page.publish_at) > Date.now())) return;
    announceSoon([pagePath(page), page.kind === 'guia' ? '/guias' : page.kind === 'busco' ? '/busco' : '/mayoreo', '/']);
};
const save = async (input: PageInput, id?: string): Promise<PageRow> => {
    if (input.kind === 'busco' && !input.q) throw new HttpError(400, 'A wanted page needs the thing it is about');
    const table = supabase.from('site_pages'), { data, error } = await (id ? table.update(row(input)).eq('id', id) : table.insert(row(input))).select().maybeSingle();
    if (error?.code === '23505') throw conflict('There is already a page at this address');
    ok(error);
    if (!data) throw notFound('Page not found');
    forgetPages();
    tell(data as PageRow);
    return data as PageRow;
};
export const adminCreatePage = asyncHandler<AdminRequest>(async (req, res) => { res.status(201).json({ page: await save(parseBody(PageInput, req.body)) }); });
const Id = z.object({ id: z.guid() });
export const adminUpdatePage = asyncHandler<AdminRequest>(async (req, res) => { res.json({ page: await save(parseBody(PageInput, req.body), parseParams(Id, req.params).id) }); });
export const adminDeletePage = asyncHandler<AdminRequest>(async (req, res) => {
    const { error } = await supabase.from('site_pages').delete().eq('id', parseParams(Id, req.params).id);
    ok(error);
    forgetPages();
    res.json({ success: true });
});
/** POST /api/admin/pages/preview — the page as it would be read, without keeping it. */
const unkept = (input: PageInput): PageRow => { const now = new Date().toISOString(); return { ...input, id: '', created_at: now, updated_at: now, publish_at: input.publish_at ?? now }; };
export const adminPreviewPage = asyncHandler<AdminRequest>(async (req, res) => { res.json(await fill(unkept(parseBody(PageInput, req.body)))); });
/** POST /api/admin/pages/chinese — the same page in Chinese, to know what it says. */
export const adminChinesePage = asyncHandler<AdminRequest>(async (req, res) => {
    const input = parseBody(PageInput, req.body);
    res.json(await fill(unkept({ ...input, ...await inChinese(input) })));
});
/** POST /api/admin/pages/draft — a first text about a subject, with goods we really have. */
export const adminDraftPage = asyncHandler<AdminRequest>(async (req, res) => {
    const { kind, subject } = parseBody(z.object({ kind: z.enum(PAGE_KINDS), subject: z.string().trim().min(3).max(200) }), req.body);
    const draft = await draftPage(kind, subject);
    res.json({ draft: { ...draft, slug: slugOf(draft.slug || draft.title) }, parts: (await partsOfText(draft.body)).map(p => !!p) });
});
/** GET /api/admin/hot-words — what Mexico searches, what our visitors did not find, and how much of it we have. */
export const adminHotWords = asyncHandler<AdminRequest>(async (_req, res) => { res.json(await hotWords()); });

export const pageUrl = (p: Pick<PageRow, 'kind' | 'slug'>) => `${BASE_URL}${pagePath(p)}`;
