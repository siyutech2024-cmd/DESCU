import { supabase } from '../db/supabase.js';
import { asksOf, readText, type Ask } from '../domain/pageText.js';
import type { PageCard, PageView, Part, Wanted } from '../domain/pages.js';
import { isThing } from '../domain/headWord.js';
import { presentable } from '../domain/wholesaleChecks.js';
import { categoryById, groupById } from '../domain/wholesaleGroups.js';
import type { ShopType } from '../domain/shops.js';
import { leastShipping, lineTotal, linesOf, listOf, minimum, orderFromList, orderTotal, readList, type ListItem, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { isSlug } from '../domain/wholesaleShelf.js';
import type { AgentListing } from '../domain/agentListing.js';
import { searchListings, toAgentListing } from './agentSearch.js';
import type { PageKind } from '../schemas/pages.js';
import { suggestUsedPrice } from './comparablesService.js';
import { goodsBy, isNotInstalled, lookAt, orNothing, propose } from './wholesaleCatalogue.js';

/** Guides, wanted pages and themes: what is published, and what stands on a page today. Before the migration there are none. */
export interface PageRow {
    id: string; kind: PageKind; slug: string; title: string; description: string; body: string; faq: { q: string; a: string }[]; q: string | null; words: string[]; max_price: number | null;
    goods: string[]; category: string | null; keyword: string | null; status: 'draft' | 'published'; publish_at: string | null; created_at: string; updated_at: string;
}
const CARD = 'id, kind, slug, title, description, q, max_price, category, status, publish_at, updated_at';
/** The later of the two: a page that waited for its day is new on that day. */
const changedAt = (p: Pick<PageRow, 'publish_at' | 'updated_at'>) => (p.publish_at && p.publish_at > p.updated_at ? p.publish_at : p.updated_at);
export const toCard = (p: PageRow): PageCard => ({ kind: p.kind, slug: p.slug, title: p.title, description: p.description, at: p.publish_at ?? p.updated_at, changed: changedAt(p), category: p.category, q: p.q, max: p.max_price === null ? null : Number(p.max_price) });

/** Asked for by every page crawlers read, thousands a day: kept for a minute. */
const MEMORY_MS = Number(process.env.PAGES_MEMORY_MS ?? 60_000);
let kept: { until: number; pages: Promise<PageCard[]> } | null = null;
const readLive = async (): Promise<PageCard[]> => {
    const { data, error } = await supabase.from('site_pages').select(CARD).eq('status', 'published').lte('publish_at', new Date().toISOString()).order('publish_at', { ascending: false }).limit(1000);
    if (error) { if (isNotInstalled(error)) return []; throw error; }
    return ((data ?? []) as unknown as PageRow[]).map(toCard);
};
/** Everything that can be read now, the newest first. */
export const livePages = async (kind?: PageKind): Promise<PageCard[]> => {
    if (!kept || kept.until <= Date.now()) {
        const pages = readLive();
        kept = { until: Date.now() + MEMORY_MS, pages };
        pages.catch(() => { kept = null; });
    }
    const pages = await kept.pages;
    return kind ? pages.filter(p => p.kind === kind) : pages;
};
/** After a page was written, changed or taken away. */
export const forgetPages = (): void => { kept = null; };
/** Pages about this wholesale category, its parent or its groups; the newest first. */
export const pagesAbout = (pages: PageCard[], slug: string, many = 4): PageCard[] => {
    const group = groupById(slug), category = group?.category ?? categoryById(slug)?.id;
    const near = (c: string | null) => (c === null ? 0 : c === slug ? 3 : c === category ? 2 : groupById(c)?.category === category ? 1 : 0);
    return pages.filter(p => p.kind !== 'busco' && near(p.category) > 0).sort((a, b) => near(b.category) - near(a.category)).slice(0, many);
};
const relatedTo = (page: PageRow, all: PageCard[]): PageCard[] => {
    const same = all.filter(p => p.kind === page.kind), at = same.findIndex(p => p.slug === page.slug);
    // From its own place on, so that every page is linked from some others, the old ones too.
    const after = [...same.slice(at + 1), ...same.slice(0, Math.max(at, 0))];
    if (page.kind !== 'busco') return [...new Map([...(page.category ? pagesAbout(all.filter(p => p !== same[at]), page.category, 3) : []), ...after].map(p => [`${p.kind}/${p.slug}`, p])).values()].slice(0, 6);
    // The other iPhones first.
    const make = (q: string | null) => (q ?? '').toLowerCase().split(' ')[0];
    return [...after.filter(p => make(p.q) === make(page.q)), ...after.filter(p => make(p.q) !== make(page.q))].slice(0, 12);
};

// ---------- requests ----------

const DAYS_SHOWN = 60;
const toWanted = (r: { id: string; q: string; max_price: number | null; city: string | null; created_at: string; page: string | null }): Wanted => ({ id: r.id, q: r.q, max: r.max_price === null ? null : Number(r.max_price), city: r.city, at: r.created_at, page: r.page });
/** Open requests that may be shown, of one page or all; and how many there are. */
export const wantedNow = async (page?: string, many = 24): Promise<{ wanted: Wanted[]; asking: number }> => {
    let ask = supabase.from('buy_requests').select('id, q, max_price, city, created_at, page', { count: 'exact' }).eq('status', 'open').eq('shown', true)
        .gt('expires_at', new Date().toISOString()).gt('created_at', new Date(Date.now() - DAYS_SHOWN * 86_400_000).toISOString()).order('created_at', { ascending: false }).limit(many);
    if (page) ask = ask.eq('page', page);
    const { data, count, error } = await ask;
    if (error) { if (isNotInstalled(error)) return { wanted: [], asking: 0 }; throw error; }
    return { wanted: (data ?? []).map(toWanted), asking: count ?? data?.length ?? 0 };
};

// ---------- what stands on a page ----------

const cents = (n: number) => Math.round(n * 100) / 100;
/** Something that cannot be read leaves a gap, never a broken page. */
const quietly = async <T, N>(work: Promise<T>, nothing: N): Promise<T | N> => { try { return await work; } catch (err) { console.error('[pages]', (err as Error).message); return nothing; } };

const SEEN = 40;
/** Second-hand listings of the thing itself: the search also finds the cover for a laptop, which has no place under "Laptop". */
const second = async (words: string[], many: number): Promise<AgentListing[]> => {
    const said = words.filter(Boolean).slice(0, 8);
    if (said.length === 0) return [];
    const { data, error } = await supabase.rpc('search_any', { p_terms: said, p_categories: null, p_country: 'MX', p_sort: 'relevance', p_limit: SEEN, p_offset: 0 });
    // The first word alone, where the function is not there yet.
    const found = error ? await searchListings({ q: said[0], limit: SEEN }) : ((data ?? []) as Record<string, unknown>[]).map(toAgentListing);
    return found.filter(l => isThing(l.title, words)).slice(0, many);
};
/** Goods of a category, or found with words. Brands and characters of others may be on sale, but a text does not put them in front. */
const found = async (what: string): Promise<{ slug: string | null; goods: WholesaleProduct[] }> => {
    const slug = isSlug(what) ? what : null, shelf = await orNothing(lookAt(slug ? { slug } : { q: what }), null);
    return { slug, goods: (shelf?.cards ?? []).map(c => c[0]).filter(p => p.in_stock && p.images?.[0] && presentable(p)) };
};
/** A first order as a card. What has sold out is left out of it. */
const stock = (products: WholesaleProduct[], items: ListItem[], wish: { shop?: ShopType; budget?: number } = {}): Part => {
    const { order } = orderFromList(products, items), chosen = linesOf(products, order);
    return chosen.length === 0 ? null : {
        is: 'stock', ...wish, list: listOf(products, order), products: chosen.length, total: orderTotal(chosen, order), shipping: leastShipping(chosen, order),
        pictures: chosen.filter(presentable).map(p => p.images?.[0]).filter((x): x is string => !!x).slice(0, 5),
    };
};
const partFor = async (ask: Ask, live: PageCard[]): Promise<Part> => {
    switch (ask.do) {
        case 'mayoreo': { const { slug, goods } = await found(ask.what); return goods.length > 0 ? { is: 'goods', goods: goods.slice(0, ask.many), slug, q: slug ? null : ask.what } : null; }
        case 'codigos': {
            const picked = (await orNothing(goodsBy(ask.codes), [])).filter(p => p.in_stock), gap = ask.more ? ask.codes.length - picked.length : 0, slug = ask.more && isSlug(ask.more) ? ask.more : null;
            // What has sold out makes room for others of its kind.
            const goods = gap > 0 ? [...picked, ...(await found(ask.more!)).goods.filter(p => !ask.codes.includes(p.code)).slice(0, gap)] : picked;
            return goods.length > 0 ? { is: 'goods', goods, slug, q: slug ? null : ask.more ?? null } : null;
        }
        case 'usado': { const listings = await second([ask.what], ask.many); return listings.length > 0 ? { is: 'listings', listings, q: ask.what } : null; }
        case 'cuenta': {
            const [product] = await orNothing(goodsBy([ask.code]), []);
            if (!product) return null;
            const pieces = minimum(product), units = pieces * (product.pack && product.pack > 1 ? product.pack : 1), cost = lineTotal(product, pieces), income = cents(units * ask.price);
            // A price that has gone up since the text was written makes no sum worth showing.
            return income > cost ? { is: 'sum', product, pieces, cost, price: ask.price, income, left: cents(income - cost) } : null;
        }
        case 'lista': {
            const offer = await orNothing(propose(ask.shop, ask.budget), null);
            if (!offer?.list) return null;
            return stock(offer.products, readList(offer.list), { shop: ask.shop, budget: ask.budget });
        }
        case 'surtido': return stock(await orNothing(goodsBy(ask.items.map(i => i.code)), []), ask.items);
        case 'busco': { const page = live.find(p => p.kind === 'busco' && p.slug === ask.slug); return page ? { is: 'page', page } : null; }
    }
};
export const partsOfText = async (body: string, live?: PageCard[]): Promise<Part[]> => {
    const asks = asksOf(readText(body));
    if (asks.length === 0) return [];
    const pages = asks.some(a => a.do === 'busco') ? live ?? await livePages('busco') : [];
    return Promise.all(asks.map(a => quietly(partFor(a, pages), null)));
};

export const fill = async (page: PageRow): Promise<PageView> => {
    const live = await livePages(), wanting = page.kind === 'busco', words = page.words?.length ? page.words : page.q ? [page.q.toLowerCase()] : [];
    const [parts, goods, listings, requests, price] = await Promise.all([
        partsOfText(page.body, live),
        page.goods?.length ? quietly(orNothing(goodsBy(page.goods), []), []) : [],
        wanting ? quietly(second(words, 12), []) : [],
        wanting ? quietly(wantedNow(page.slug), { wanted: [], asking: 0 }) : { wanted: [], asking: 0 },
        wanting && page.q ? quietly(suggestUsedPrice([page.q], null, { currency: 'MXN' }), null) : null,
    ]);
    return {
        ...toCard(page), body: page.body, faq: page.faq ?? [], words, parts, goods, listings, wanted: requests.wanted, asking: requests.asking,
        price: price && price.basis !== 'estimate' ? { low: price.low, mid: price.mid, high: price.high, sample: price.sample, sold: price.basis === 'sold' } : null,
        related: relatedTo(page, live),
    };
};
/** One page as it can be read now; null when there is none, or its day has not come. */
export const pageView = async (kind: PageKind, slug: string): Promise<PageView | null> => {
    const { data, error } = await supabase.from('site_pages').select('*').eq('kind', kind).eq('slug', slug).eq('status', 'published').lte('publish_at', new Date().toISOString()).maybeSingle();
    if (error) { if (isNotInstalled(error)) return null; throw error; }
    return data ? fill(data as PageRow) : null;
};
/** Photos for the picture on top: of the goods first, then of what is on sale second-hand. */
export const picturesOf = (v: PageView): string[] => [...new Set([
    ...v.goods.map(p => p.images?.[0]), ...v.parts.flatMap(p => (p?.is === 'goods' ? p.goods.map(g => g.images?.[0]) : p?.is === 'stock' ? p.pictures : p?.is === 'listings' ? p.listings.map(l => l.image) : [])), ...v.listings.map(l => l.image),
].filter((x): x is string => !!x))].slice(0, 6);
