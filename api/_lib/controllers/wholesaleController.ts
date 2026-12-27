import type { Request } from 'express';
import { z } from 'zod';
import { asyncHandler, notFound, parseParams, parseQuery } from '../lib/http.js';
import { SHOP_TYPES } from '../domain/shops.js';
import { categoryById } from '../domain/wholesaleGroups.js';
import { MAX_LIST } from '../domain/wholesaleOrder.js';
import { isSlug, type Shelf } from '../domain/wholesaleShelf.js';
import { WANTED_MOST } from '../domain/wholesaleTypes.js';
import { countLater, detailOf, directory, goodsBy, lookAt, newestOf, orNothing, propose } from '../services/wholesaleCatalogue.js';

/** What shops see of Mayoreo: one screen at a time, however many products there are. */

/**
 * Kept close to the visitor for five minutes; whoever comes later gets the kept answer at once while a new one is fetched. What
 * is ordered is always priced anew (/api/mayoreo/products?codes=…, and when the order is recorded).
 */
const CACHE = 'public, s-maxage=300, stale-while-revalidate=3600';
const word = z.string().trim().max(60).optional().transform(s => s || undefined);

const AskSchema = z.object({
    /** A category or a group, as in /mayoreo/c/{slug}. */
    slug: word, kind: word, size: word, q: z.string().trim().max(80).optional(),
    /** The number of a warehouse. */
    depot: z.string().max(12).optional(),
    sort: z.enum(['cheap']).optional(),
    page: z.coerce.number().int().min(1).max(2000).default(1),
});
const NOTHING: Shelf = { category: null, group: null, products: 0, designs: 0, page: 1, pages: 1, near: false, cards: [], from: null, to: null, least: null, categories: [], groups: [], kinds: [], sizes: [] };

/** GET /api/mayoreo/shelf — 24 designs of what was asked for and, with the first page, the ways to narrow it further. */
export const wholesaleShelf = asyncHandler<Request>(async (req, res) => {
    const { sort, ...ask } = parseQuery(AskSchema, req.query);
    if (ask.slug && !isSlug(ask.slug)) throw notFound('No such category');
    const shelf = await orNothing(lookAt({ ...ask, cheap: sort === 'cheap' }), NOTHING);
    res.set('Cache-Control', CACHE);
    res.json(shelf);
    countLater();
});

const CODES = z.string().max(5000).optional().transform(s => [...new Set((s ?? '').toUpperCase().split(/[\s,]+/).filter(c => /^[A-Z]{1,3}-\d{1,9}$/.test(c)))].slice(0, MAX_LIST));
/** Without codes: the newest designs. The whole catalogue is at /api/mayoreo/shelf, page by page. */
const NEWEST = 200;

/** GET /api/mayoreo/products?codes=M-0001,M-0002 — these products as they are today; what is not on sale is missing. */
export const listWholesale = asyncHandler<Request>(async (req, res) => {
    const { codes } = parseQuery(z.object({ codes: CODES }), req.query);
    const products = await orNothing(codes.length > 0 ? goodsBy(codes) : newestOf(undefined, NEWEST).then(list => list.map(n => n.product)), []);
    res.set('Cache-Control', codes.length > 0 ? 'public, s-maxage=20, stale-while-revalidate=60' : CACHE);
    res.json({ products });
});

/** GET /api/mayoreo/products/M-0001 — one product, the sizes or colours it comes in and others like it. */
export const wholesaleProduct = asyncHandler<Request>(async (req, res) => {
    const { code } = parseParams(z.object({ code: z.string().regex(/^[A-Za-z]{1,3}-\d{1,9}$/) }), req.params);
    const found = await orNothing(detailOf(code), null);
    if (!found) throw notFound('Product not found');
    res.set('Cache-Control', CACHE);
    res.json(found);
});

const ProposalSchema = z.object({ shop: z.enum(SHOP_TYPES), budget: z.coerce.number().min(100).max(1e7) });
/** GET /api/mayoreo/proposal?shop=papeleria&budget=5000 — a first order somebody can change. */
export const wholesaleProposal = asyncHandler<Request>(async (req, res) => {
    const { shop, budget } = parseQuery(ProposalSchema, req.query);
    const proposal = await orNothing(propose(shop, budget), { products: [], list: '', suited: false });
    res.set('Cache-Control', CACHE);
    res.json(proposal);
});

/** GET /api/mayoreo/front — how much there is, the categories and a few pictures, for the way in from the home page. */
export const wholesaleFront = asyncHandler<Request>(async (_req, res) => {
    const there = (await orNothing(directory(), [])).filter(c => c.in_stock > 0);
    // One picture of each category or, with a single category, of each motif and design: not six times the same.
    const first = there.length === 0 || there.length > 5 ? null : await lookAt();
    const pictures = [...new Set([...(there.length > 1 ? there : first?.kinds ?? []).map(w => w.picture), ...(first?.cards ?? []).map(c => c[0].images[0])].filter((x): x is string => !!x))].slice(0, 6);
    res.set('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=86400');
    res.json({
        products: there.reduce((n, c) => n + c.in_stock, 0), from: there.reduce<number | null>((least, c) => (c.from === null ? least : Math.min(least ?? Infinity, c.from)), null), pictures,
        // With their names, so that the home page need not carry the whole list of them.
        categories: there.map(({ id, designs, picture }) => ({ id, designs, picture, name: categoryById(id)!.name })),
        wanted: WANTED_MOST.map(({ slug, name }) => ({ slug, name })),
    });
    countLater();
});
