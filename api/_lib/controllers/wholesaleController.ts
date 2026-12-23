import type { Request } from 'express';
import { z } from 'zod';
import { asyncHandler, notFound, parseParams, parseQuery } from '../lib/http.js';
import { SHOP_TYPES } from '../domain/shops.js';
import { MAX_LIST, minimum, unitPrice, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { directory, isSlug, propose, shelf, similarTo, sizesOf } from '../domain/wholesaleShelf.js';
import { readAll, readCatalogue } from '../services/wholesaleCatalogue.js';

/** What shops see of Mayoreo: one screen at a time out of thousands of products. */

/** Kept close to the visitor; a change in the back office shows within a minute or so. */
const CACHE = 'public, s-maxage=60, stale-while-revalidate=600';
const word = z.string().trim().max(60).optional().transform(s => s || undefined);

const AskSchema = z.object({
    /** A category or a group, as in /mayoreo/c/{slug}. */
    slug: word, kind: word, size: word, q: z.string().trim().max(80).optional(),
    /** The number of a warehouse. */
    depot: z.string().max(12).optional(),
    sort: z.enum(['cheap']).optional(),
    page: z.coerce.number().int().min(1).max(5000).default(1),
});

/** GET /api/mayoreo/shelf — 24 designs of what was asked for and, with the first page, the ways to narrow it further. */
export const wholesaleShelf = asyncHandler<Request>(async (req, res) => {
    const { sort, ...ask } = parseQuery(AskSchema, req.query);
    if (ask.slug && !isSlug(ask.slug)) throw notFound('No such category');
    const products = await readCatalogue();
    res.set('Cache-Control', CACHE);
    res.json(shelf(products, { ...ask, cheap: sort === 'cheap' }));
});

const CODES = z.string().max(5000).optional().transform(s => [...new Set((s ?? '').toUpperCase().split(/[\s,]+/).filter(c => /^[A-Z]{1,3}-\d{1,8}$/.test(c)))].slice(0, MAX_LIST));
/** Without codes: the first thousand, newest first. The whole catalogue is at /api/mayoreo/shelf, page by page. */
const MOST = 1000;

/** GET /api/mayoreo/products?codes=M-0001,M-0002 — these products as they are today; what is not on sale is missing. */
export const listWholesale = asyncHandler<Request>(async (req, res) => {
    const { codes } = parseQuery(z.object({ codes: CODES }), req.query);
    const { products, byCode } = await readAll();
    res.set('Cache-Control', codes.length > 0 ? 'public, s-maxage=20, stale-while-revalidate=60' : CACHE);
    res.json({ products: codes.length > 0 ? codes.map(c => byCode.get(c)).filter((p): p is WholesaleProduct => !!p) : products.slice(0, MOST) });
});

/** GET /api/mayoreo/products/M-0001 — one product, the sizes it comes in and others like it. */
export const wholesaleProduct = asyncHandler<Request>(async (req, res) => {
    const { code } = parseParams(z.object({ code: z.string().regex(/^[A-Za-z]{1,3}-\d{1,8}$/) }), req.params);
    const { products, byCode } = await readAll();
    const product = byCode.get(code.toUpperCase());
    if (!product) throw notFound('Product not found');
    res.set('Cache-Control', CACHE);
    res.json({ product, sizes: sizesOf(products, product), similar: similarTo(products, product) });
});

const ProposalSchema = z.object({ shop: z.enum(SHOP_TYPES), budget: z.coerce.number().min(100).max(1e7) });
/** GET /api/mayoreo/proposal?shop=papeleria&budget=5000 — a first order somebody can change. */
export const wholesaleProposal = asyncHandler<Request>(async (req, res) => {
    const { shop, budget } = parseQuery(ProposalSchema, req.query);
    const products = await readCatalogue();
    res.set('Cache-Control', CACHE);
    res.json(propose(products, shop, budget));
});

/** GET /api/mayoreo/front — how much there is and a few pictures, for the way in from the home page. */
export const wholesaleFront = asyncHandler<Request>(async (_req, res) => {
    const there = (await readCatalogue()).filter(p => p.in_stock && p.tiers.length > 0);
    const categories = directory(there);
    // One picture of each category or, with a single category, of each motif: not six times the same.
    const ways = categories.length > 1 ? categories : shelf(there).kinds ?? [];
    const pictures = [...new Set([...ways.map(w => w.picture), ...shelf(there).cards.map(c => c[0].images[0])].filter((x): x is string => !!x))].slice(0, 6);
    res.set('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=86400');
    res.json({
        products: there.length, from: there.reduce<number | null>((least, p) => Math.min(least ?? Infinity, unitPrice(p, minimum(p))), null), pictures,
        categories: categories.map(({ id, designs }) => ({ id, designs })),
    });
});
