import { createHash } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { supabase } from '../db/supabase.js';
import { RULE } from '../domain/assistantGoods.js';
import { ALL_CATEGORIES, categoryById, groupById } from '../domain/wholesaleGroups.js';
import { indexOf, soughtBy } from '../domain/wholesaleIndex.js';
import { KINDS, SIZES } from '../domain/wholesaleKinds.js';
import { MAX_LINES, buildOrder, linesFor, linesOf, listOf, type Order, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { BY_MOTIF, CARDS, FOCUS, NO_DEPOT, TURNS, type Ask, type Choice, type Proposal, type Shelf } from '../domain/wholesaleShelf.js';
import { STOCK_PAGE, type StockAsk, type StockFound, type StockItem } from '../domain/wholesaleStock.js';
import { OCCASIONS } from '../domain/wholesaleThings.js';
import { isMissingTable } from './sellerAssistantService.js';
import { askAssistant, understandAsk } from './wholesaleSearch.js';
import { FOR_PEOPLE, type Meant } from '../domain/wholesaleQuery.js';

/**
 * The wholesale catalogue lives in the database, however many products it has: searched, counted, sorted and paged there by the
 * functions of database/migrations/2026-12-24_wholesale_scale.sql. Here they are called by name, and what they answer is
 * put into the order of the page. Nothing of the catalogue stays in the memory of the server.
 */

const PAGE = 1000;
const MAX_ROWS = 50_000;

type Failure = { code?: string; message?: string };
type Page<T> = PromiseLike<{ data: T[] | unknown; error: Failure | null }>;

/** Every row of a query of second-hand listings, page by page: the database answers with a thousand at most. */
export const allRows = async <T>(page: (from: number, to: number) => Page<T>): Promise<{ rows: T[]; error: Failure | null }> => {
    const rows: T[] = [];
    while (rows.length < MAX_ROWS) {
        const { data, error } = await page(rows.length, rows.length + PAGE - 1);
        if (error) return { rows, error };
        const got = (data ?? []) as T[];
        rows.push(...got);
        if (got.length < PAGE) break;
    }
    return { rows, error: null };
};

/** The functions are not installed: the tables neither, or only their first version. */
export const isNotInstalled = (error: unknown): boolean =>
    isMissingTable(error as Failure) || ['PGRST202', '42883', 'PGRST204', '42703'].includes((error as Failure | null)?.code ?? '');
export const MIGRATION = 'database/migrations/2026-12-24_wholesale_scale.sql';

const call = async <T>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
    const { data, error } = await supabase.rpc(name, args);
    if (error) throw error;
    return data as T;
};

/** How long a server leaves it at the numbers there are. */
const COUNTED_FOR = 30_000;
let countedUntil = 0, counting: Promise<void> | null = null;
const catchUp = () => call('wholesale_catch_up').then(() => undefined, err => { if (!isNotInstalled(err)) console.error('[wholesale] counting:', (err as Failure).message); });
const afterwards = (work: Promise<void>) => { try { waitUntil(work); } catch { /* outside Vercel the promise simply runs */ } };
/**
 * After a change the database counts again what every group holds. With a hundred thousand products that takes seconds, so this
 * is called once the answer has gone out, and nobody waits for it. Whether there is anything to count the database knows itself.
 */
export const countLater = (): void => {
    if (Date.now() < countedUntil) return;
    countedUntil = Date.now() + COUNTED_FOR;
    afterwards(catchUp());
};
/** What sells for a day, an occasion or a kind of shop is chosen from thousands of goods, which takes seconds: its first screen is kept. */
interface Ready { found: Found; at: number }
const READY = 'ready', FRESH_FOR = 45 * 60_000, GOOD_FOR = 6 * 60 * 60_000;
const keptAnswers = () => supabase.from('search_meanings');
/** The same after a change: half a minute later, when more of the same has come in, and whether or not somebody looks at the page. */
export const countChanged = (): void => {
    if (counting) return;
    counting = new Promise<void>(on => { setTimeout(on, COUNTED_FOR + 1000).unref?.(); }).then(catchUp).then(async () => { await keptAnswers().delete().eq('side', READY); }).finally(() => { counting = null; });
    afterwards(counting);
};

// ---------- what customers see ----------

/** Nobody said which shops: those that usually sell this kind of thing. */
const dressed = (p: WholesaleProduct): WholesaleProduct => (p.shops?.length > 0 ? p : { ...p, shops: categoryById(p.category)?.shops ?? [] });

/** Null: not asked for here, between bags and cables a motif says nothing. */
type Counted = Record<string, { designs: number; picture: string | null }> | null;
interface Found {
    products: number; designs: number; exact?: number; page: number; pages: number; near: boolean; category: string | null; group: string | null; cards: WholesaleProduct[][];
    from?: number | null; to?: number | null; least?: number | null; categories?: Counted; groups?: Counted; kinds?: Counted; sizes?: Counted;
}
const inOrder = (ids: readonly string[], by?: Counted): Choice[] => ids.flatMap(id => (by?.[id] ? [{ id, designs: Number(by[id].designs), picture: by[id].picture }] : []));
const CATEGORY_IDS = ALL_CATEGORIES.map(c => c.id);

const placeOf = (slug?: string) => { const group = groupById(slug), category = group?.category ?? categoryById(slug)?.id; return { ...(category ? { cat: category } : {}), ...(group ? { grp: group.id } : {}) }; };
/** For the assistants: what a plugin may show, in stock, for one kind of shop, up to a price per piece at a quantity. */
export interface Only { plugin?: boolean; stock?: boolean; shop?: string; max?: number; quantity?: number; per?: number }

const shelfOf = (f: Found): Shelf => {
    const { category, group, products, designs, page, pages, near } = f;
    const shelf: Shelf = { category, group, products: Number(products), designs: Number(designs), ...(f.exact === undefined ? {} : { exact: Number(f.exact) }), page, pages: Number(pages), near, cards: f.cards.map(card => card.map(dressed)) };
    if (page > 1) return shelf;
    return {
        ...shelf, from: f.from ?? null, to: f.to ?? null, least: f.least ?? null,
        categories: inOrder(CATEGORY_IDS, f.categories), groups: category ? inOrder(categoryById(category)?.groups.map(g => g.id) ?? [], f.groups) : [],
        kinds: inOrder(KINDS.map(k => k.id), f.kinds), sizes: inOrder(SIZES.map(k => k.id), f.sizes),
    };
};

/** Less than this of what was asked for: then the assistant may read the sentence again. */
const FEW = 1;
/** With something to show nobody waits longer than this for something better, in ms; what comes later is kept for the next one who asks. */
const PATIENCE = 2500;
type Limits = Record<string, unknown>;

/** Looks, and keeps the answer. */
const lookFor = async (key: string, p: Limits): Promise<Found> => {
    const found = await call<Found>('wholesale_search', { p }), now = new Date();
    afterwards(Promise.resolve(keptAnswers().upsert({ side: READY, q: key, meaning: { found, at: now.getTime() }, used_at: now.toISOString() }, { onConflict: 'side,q' })).then(({ error }) => { if (error) console.error('[search] keeping an answer:', error.message); }, () => undefined));
    return found;
};
/** The kept answer at once, and a new one for the next who asks when it is no longer fresh; `renew`: only a fresh one will do. */
const broadly = async ({ said, ...p }: Limits, renew = false): Promise<Found> => {
    const key = createHash('sha1').update(JSON.stringify(p)).digest('hex');
    const { data } = await keptAnswers().select('meaning').eq('side', READY).eq('q', key).maybeSingle();
    const kept = data?.meaning as Ready | undefined, age = kept?.found ? Date.now() - kept.at : Infinity;
    if (age < FRESH_FOR) return kept!.found;
    if (renew || age > GOOD_FOR) return lookFor(key, { ...p, said });
    afterwards(lookFor(key, { ...p, said }).then(() => undefined, err => console.error('[search] renewing:', (err as Error).message)));
    return kept!.found;
};
/** The search that looks for the thing itself; null while its function is not installed (then the older one searches). */
const searchFor = async (q: string, p: Limits, renew = false): Promise<Shelf | null> => {
    const understood = await understandAsk(q);
    if (!understood) return null;
    const { meant, right, riddle } = understood;
    // Narrowed further there are too many different ones to keep.
    const first = p.page === 1 && !['cat', 'grp', 'kind', 'size', 'depot'].some(k => k in p);
    const look = async ({ max, cheap, people, unknown: _unknown, codes: _codes, ...rest }: Meant) => {
        const all: Limits = { ...p, ...rest, ...(people ? { wishes: [...rest.wishes, FOR_PEOPLE] } : {}), ...(cheap ? { thrifty: true } : {}), ...(max !== undefined && p.max === undefined ? { max, quantity: 0 } : {}) };
        return shelfOf(await (rest.broad && first ? broadly(all, renew) : call<Found>('wholesale_search', { p: all })));
    };
    let shelf = await look(meant), read = right;
    // No name says it, but a part of the catalogue is called so.
    if (shelf.designs === 0 && meant.head.some(w => w.grp && !w.all)) shelf = await look({ ...meant, head: meant.head.map(w => (w.grp ? { ...w, all: true } : w)) });
    // Nothing at all, or a riddle and nothing that is all of it: a need, a word nobody knows, a language the book does not read. When every
    // word is known and no product is all of them, what comes nearest is the answer: nobody waits seconds to be told the same.
    if (shelf.exact! < FEW && (shelf.designs === 0 || riddle)) {
        const again = await askAssistant(q, meant.said, shelf.designs > 0 ? PATIENCE : undefined);
        if (again) {
            // What the assistant adds may help and must never stand in the way of what was found without it.
            const other = await look(again).catch(err => { console.error('[search] second look:', (err as Error).message); return shelf; });
            if (other.exact! > 0 || other.designs > shelf.designs) { shelf = { ...other, near: other.designs > 0 }; read = undefined; }
        }
    }
    return { ...shelf, said: meant.said, ...(read ? { right: read } : {}) };
};

/** One screen of what was asked for and, with the first page, the ways to narrow it further. `renew`: not one that stands ready since long. */
export const lookAt = async (ask: Ask = {}, only: Only = {}, renew = false): Promise<Shelf> => {
    await readNew();
    const sought = soughtBy(ask.q), place = placeOf(ask.slug);
    const p = {
        ...place, groups: TURNS, per: only.per ?? CARDS, page: Math.max(1, ask.page ?? 1), ...(ask.cheap ? { cheap: true } : {}),
        ...(ask.depot === undefined ? {} : { depot: ask.depot === NO_DEPOT ? '' : ask.depot }),
    };
    const { per: _per, ...limits } = only, narrowed = Object.values(limits).some(x => x !== undefined && x !== false);
    if (!sought && !ask.kind && !ask.size && !narrowed) {
        const found = await call<Found>('wholesale_browse', { p });
        // Motifs and sizes belong to one kind of thing; between boxes and ribbons they say nothing.
        if (p.page > 1 || !found.group) return shelfOf(found);
        const ways = await call<Pick<Found, 'kinds' | 'sizes'>>('wholesale_traits', { p_grp: found.group, p_depot: p.depot ?? null, p_kinds: BY_MOTIF.has(found.category!) });
        return shelfOf({ ...found, ...ways });
    }
    const asked = {
        ...p, motifs: [...BY_MOTIF], ...(ask.kind ? { kind: ask.kind } : {}), ...(ask.size ? { size: ask.size } : {}),
        ...(only.plugin ? { plugin: true, strict: true, rule: RULE } : {}), ...(only.stock ? { stock: true } : {}), ...(only.max === undefined ? {} : { max: only.max, quantity: only.quantity ?? 0 }),
        ...(only.shop ? { shop: only.shop, shop_cats: ALL_CATEGORIES.filter(c => c.shops.length === 0 || c.shops.some(s => s === only.shop)).map(c => c.id) } : {}),
    };
    const byWords = sought && !sought.codes;
    const shelf = (byWords ? await searchFor(ask.q!, asked, renew).catch(err => { if (isNotInstalled(err)) return null; throw err; }) : null)
        ?? shelfOf(await call<Found>('wholesale_find', { p: { ...asked, ...sought } }));
    // After a search the way on that holds most of it comes first: "mochila" is bags, and three of nine hundred are gift bags.
    if (sought) for (const ways of [shelf.categories, shelf.groups]) ways?.sort((a, b) => b.designs - a.designs);
    return shelf;
};

/** Once an hour, one after the other: the days and occasions of the book, so that nobody waits for them. What nobody asks for any more goes. */
export const getReady = async (): Promise<number> => {
    for (const { said } of OCCASIONS) await lookAt({ q: said.split(',')[0] }, {}, true);
    await keptAnswers().delete().eq('side', READY).lt('used_at', new Date(Date.now() - 12 * GOOD_FOR).toISOString());
    return OCCASIONS.length;
};

/** These products as they are today, in this order; what is not on sale is missing. */
export const goodsBy = async (codes: string[]): Promise<WholesaleProduct[]> => {
    if (codes.length === 0) return [];
    const look = () => call<WholesaleProduct[]>('wholesale_goods', { p_codes: codes.map(c => c.toUpperCase()) });
    const goods = await look();
    // One is missing: perhaps nobody has read its name yet.
    return (goods.length < codes.length && await readNew() > 0 ? await look() : goods).map(dressed);
};

/** One product, the sizes or colours it comes in, the cheapest first, and others like it. Null: not on sale. */
export const detailOf = async (code: string, many = 8): Promise<{ product: WholesaleProduct; sizes: WholesaleProduct[]; similar: WholesaleProduct[] } | null> => {
    const look = () => call<{ product: WholesaleProduct; sizes: WholesaleProduct[]; similar: WholesaleProduct[] } | null>('wholesale_detail', { p_code: code.toUpperCase(), p_many: many });
    const d = await look() ?? (await readNew() > 0 ? await look() : null);
    return d?.product ? { product: dressed(d.product), sizes: d.sizes.map(dressed), similar: d.similar.map(dressed) } : null;
};

export interface Held { id: string; designs: number; products: number; in_stock: number; from: number | null; to: number | null; least: number | null; picture: string | null; changed: string }
export interface HeldCategory extends Held { groups: Held[] }
/** Categories and groups with something on sale, in the order of the page. */
export const directory = async (): Promise<HeldCategory[]> => {
    await readNew();
    const rows = await call<(Omit<Held, 'id'> & { grp: string; cat: string })[]>('wholesale_directory');
    return ALL_CATEGORIES.flatMap(c => {
        const groups = c.groups.flatMap(g => { const r = rows.find(x => x.grp === g.id); if (!r || r.designs === 0) return []; const { grp: _g, cat: _c, ...held } = r; return [{ id: g.id, ...held }]; });
        if (groups.length === 0) return [];
        const sum = (of: (h: Held) => number) => groups.reduce((n, h) => n + of(h), 0), most = [...groups].sort((a, b) => b.designs - a.designs);
        const least = (of: (h: Held) => number | null, pick: (...n: number[]) => number) => { const all = groups.map(of).filter((n): n is number => n !== null); return all.length > 0 ? pick(...all) : null; };
        return [{
            id: c.id, designs: sum(h => h.designs), products: sum(h => h.products), in_stock: sum(h => h.in_stock), from: least(h => h.from, Math.min), to: least(h => h.to, Math.max), least: least(h => h.least, Math.min),
            picture: most.find(h => h.picture)?.picture ?? null, changed: groups.reduce((a, h) => (h.changed > a ? h.changed : a), ''), groups,
        }];
    });
};

/** A few products a first order for this shop and budget can be made of. `suited`: false when nothing is meant for such a shop. */
export const poolFor = async (shop: string, budget: number, { plugin = false, lines = linesFor(budget) } = {}): Promise<{ products: WholesaleProduct[]; suited: boolean }> => {
    const there = await directory();
    const held = new Set(there.flatMap(c => c.groups.filter(g => g.in_stock > 0).map(g => g.id)));
    const sells = there.filter(c => (categoryById(c.id)?.shops as string[] | undefined)?.includes(shop)).flatMap(c => c.groups.map(g => g.id));
    const pick = async (groups: string[]) => (groups.length === 0 ? [] : (await call<WholesaleProduct[]>('wholesale_pool', {
        p_groups: groups, p_share: budget / lines, p_most: budget, p_depots: Math.max(1, Math.floor(budget / 5000)), p_each: groups.length < 4 ? 40 : groups.length < 8 ? 12 : 5, p_shop: shop, p_plugin: plugin,
    })).map(dressed));
    // What such a shop lives on; then anything of the categories it usually sells; then whatever there is.
    for (const groups of [FOCUS[shop] ?? [], sells]) {
        const products = await pick(groups.filter(g => held.has(g)));
        if (products.length >= Math.min(lines, 6)) return { products, suited: true };
    }
    // A small catalogue: everything somebody said is for such a shop, wherever it stands.
    const all = await pick([...held]), some = all.filter(p => p.shops.includes(shop));
    return some.length > 0 ? { products: some, suited: true } : { products: all, suited: false };
};
/** A first order for a shop and a budget. */
export const propose = async (shop: string, budget: number): Promise<Proposal> => {
    const { products, suited } = await poolFor(shop, budget), order = buildOrder(products, shop, budget, linesFor(budget));
    return { products: linesOf(products, order), list: listOf(products, order), suited };
};
export const assortmentOf = async (shop: string, budget: number): Promise<{ products: WholesaleProduct[]; order: Order; suited: boolean }> => {
    const { products, suited } = await poolFor(shop, budget, { plugin: true, lines: MAX_LINES });
    return { products, order: buildOrder(products, shop, budget, MAX_LINES), suited };
};

// ---------- for search engines, feeds and other machines ----------

/** A product as lists for machines need it. `first`: the lowest number of its design, when it comes in several sizes or colours. */
export type Piece = Pick<WholesaleProduct, 'code' | 'title_es' | 'title_zh' | 'description_es' | 'images' | 'tiers' | 'step' | 'in_stock' | 'category' | 'group' | 'pack' | 'depot'> & { no: number; changed: string; plugin: boolean; first: number | null };
/** Everything on sale by number, a thousand at a time; of one category or group, or from one number to another. */
export async function* everything({ slug, after = 0, to }: { slug?: string; after?: number; to?: number } = {}): AsyncGenerator<Piece[]> {
    const { cat, grp } = placeOf(slug) as { cat?: string; grp?: string };
    for (let last = after; ;) {
        const some = await call<Piece[]>('wholesale_after', { p_after: last, p_many: PAGE, p_to: to ?? null, p_cat: cat ?? null, p_grp: grp ?? null });
        if (some.length > 0) yield some;
        if (some.length < PAGE) return;
        last = some[some.length - 1].no;
    }
}
/** The whole catalogue, a thousand numbers at a time and in order, but five of them are read at once: a hundred thousand products in seconds. */
export async function* everythingAtOnce(ahead = 5): AsyncGenerator<Piece[]> {
    const parts = await partsOf(PAGE), waiting: Promise<Piece[]>[] = [];
    const read = (part: number) => { const work = call<Piece[]>('wholesale_after', { p_after: (part - 1) * PAGE, p_many: PAGE, p_to: part * PAGE, p_cat: null, p_grp: null }); work.catch(() => undefined); return work; };
    for (let i = 0; i < parts.length || waiting.length > 0;) {
        while (waiting.length < ahead && i < parts.length) waiting.push(read(parts[i++].part));
        const some = await waiting.shift()!;
        if (some.length > 0) yield some;
    }
}
const PIECE = 'code, code_no, title_es, title_zh, description_es, images, tiers, step, pack, in_stock, shelf_cat, shelf_grp, house, updated_at, plugin_ok';
type PieceRow = Omit<Piece, 'no' | 'changed' | 'plugin' | 'first' | 'category' | 'group' | 'depot'> & { code_no: number; shelf_cat: string; shelf_grp: string; house: string | null; updated_at: string; plugin_ok: boolean };
/**
 * Some of every one of these groups, in stock and one piece for a design. Their ids are random and never change, so in their order it is
 * a fair sample of the whole group and the same one tomorrow; only what sells out makes room for others. What may not be shown there
 * (feeds.ts) keeps its place in the sample: leaving it out here would let in goods whose pictures nobody has looked at.
 */
export async function* someOf(groups: readonly string[], each: number): AsyncGenerator<Piece[]> {
    const read = async (grp: string): Promise<Piece[]> => {
        const { data, error } = await supabase.from('wholesale_products').select(PIECE).eq('status', 'active').eq('lead', true).eq('in_stock', true).eq('shelf_grp', grp).gt('price', 0).order('id').limit(each);
        if (error) throw error;
        return ((data ?? []) as unknown as PieceRow[]).map(({ code_no, shelf_cat, shelf_grp, house, updated_at, plugin_ok, ...p }) => ({ ...p, no: code_no, category: shelf_cat, group: shelf_grp, depot: house, changed: updated_at, plugin: plugin_ok, first: null }));
    };
    for (let i = 0; i < groups.length; i += 5) for (const some of await Promise.all(groups.slice(i, i + 5).map(read))) if (some.length > 0) yield some;
}
/** What a card of another product needs. */
const CARD = 'code, title_es, title_zh, images, tiers, step, pack, in_stock, design_key', BESIDE = 3000;
type Beside = Pick<WholesaleProduct, 'code' | 'title_es' | 'title_zh' | 'images' | 'tiers' | 'step' | 'pack' | 'in_stock'> & { design_key: string | null };
/**
 * A product as crawlers get it, who come for tens of thousands of them in an hour: itself, its sizes, and what stands next to it in the
 * same group. Goods with neighbouring numbers come from the same page of a supplier's list, so they are alike, and every product is
 * linked from those around it. `detailOf` compares its name with every other name of the group: worth it for a person who chooses,
 * far too much for these. Every question here is a few rows of an index, with an end to where it looks.
 */
export const glanceAt = async (code: string, many = 8): Promise<{ product: WholesaleProduct; sizes: WholesaleProduct[]; similar: WholesaleProduct[] } | null> => {
    const [product] = await goodsBy([code]), no = Number(code.replace(/\D/g, ''));
    if (!product) return null;
    const table = (columns: string) => supabase.from('wholesale_products').select(columns).eq('status', 'active');
    const read = async <T>(ask: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => { const { data, error } = await ask; if (error) throw error; return (data ?? []) as T[]; };
    const near = () => table(CARD).eq('shelf_grp', product.group).eq('lead', true);
    const [[own], after] = await Promise.all([
        read<{ design_key: string | null }>(table('design_key').eq('code_no', no).limit(1)),
        read<Beside>(near().gt('code_no', no).lte('code_no', no + BESIDE).order('code_no').limit(many * 2)),
    ]);
    const key = own?.design_key ?? null, others = new Map<string, Beside>();
    const add = (rows: Beside[]) => { for (const p of rows) if (p.in_stock && p.tiers?.length > 0 && p.code !== product.code && (key === null || p.design_key !== key)) others.set(p.code, p); };
    add(after);
    // Among the last of its group: what comes before it; nearly alone out there: the best of the group.
    if (others.size < many) add(await read<Beside>(near().lt('code_no', no).gte('code_no', no - BESIDE).order('code_no', { ascending: false }).limit(many * 2)));
    if (others.size < Math.min(4, many)) add(await read<Beside>(near().order('in_stock', { ascending: false }).order('rank_score', { ascending: false }).order('created_at', { ascending: false }).limit(many * 2)));
    const sizes = key === null ? [] : await read<{ code: string }>(table('code').eq('design_key', key).order('price').limit(60));
    return { product, sizes: sizes.length > 1 ? await goodsBy(sizes.map(x => x.code)) : [product], similar: [...others.values()].slice(0, many) as unknown as WholesaleProduct[] };
};
export const partsOf = (size: number) => call<{ part: number; goods: number; changed: string }[]>('wholesale_parts', { p_size: size });
export const newestOf = async (slug: string | undefined, many: number): Promise<{ product: WholesaleProduct; sizes: number; at: string }[]> => {
    const { cat, grp } = placeOf(slug) as { cat?: string; grp?: string };
    return (await call<{ card: WholesaleProduct; sizes: number; at: string }[]>('wholesale_newest', { p_cat: grp ? null : cat ?? null, p_grp: grp ?? null, p_many: many })).map(({ card, ...rest }) => ({ product: dressed(card), ...rest }));
};
export const changedSince = (since: string) => call<Touched[]>('wholesale_changed', { p_since: since, p_many: 200_000 });

// ---------- the back office ----------

export interface Touched { code: string; group: string; category: string }
const inside = (rows: StockItem[]) => rows.map(r => ({ ...r, category: r.category ?? 'otros', group: r.group ?? 'otros' }));
const asFilter = ({ show, slug, depot, q }: StockAsk) => ({
    ...(show && show !== 'all' ? { show } : {}), ...placeOf(slug), ...(depot === undefined ? {} : { depot }), q: (q ?? '').toLowerCase().split(/\s+/).filter(Boolean),
});
export const stockOf = async (ask: StockAsk & { page?: number }, per = STOCK_PAGE): Promise<StockFound> => {
    await readNew({ now: true });
    const s = await call<StockFound>('wholesale_stock', { p: { ...asFilter(ask), page: ask.page ?? 1, per } });
    return { ...s, products: inside(s.products) };
};
export const insideOf = async ({ codes = [], ids = [] }: { codes?: string[]; ids?: string[] }): Promise<StockItem[]> => inside(await call<StockItem[]>('wholesale_inside', { p_codes: codes, p_ids: ids }));

export interface Known { ref: string; id: string; code: string; images: string[]; in_stock: boolean; status: string; grp: string | null }
export const knownRefs = (refs: string[]): Promise<Known[]> => (refs.length === 0 ? Promise.resolve([]) : call<Known[]>('wholesale_known', { p_refs: refs }));

type Row = Record<string, unknown> & { title_es: string };
/** What is written next to a product so that the database finds and counts it. */
export const indexed = <T extends Row>(row: T): T & Record<string, unknown> => ({ ...row, ...indexOf(row as Parameters<typeof indexOf>[0]), indexed_at: new Date().toISOString() });

export interface Imported { added: number; renewed: number; products: (Touched & { ref: string; fresh: boolean; status: string })[] }
/** A piece of a supplier's file, each with a `ref`. What is there already gets the names, prices and packing of the file and keeps its code and its place. */
export const importRows = (rows: Row[], by: string, stock = false): Promise<Imported> => call<Imported>('wholesale_import', { p_rows: rows.map(indexed), p_by: by, p_stock: stock });
/** What of a warehouse is not in its new, complete file: how many (`really` = false), or all of it sold out. */
export const absentFrom = (depot: string, refs: string[], really = false): Promise<number> => call<number>('wholesale_absent', { p_depot: depot, p_refs: refs, p_try: !really });

export interface Change { in_stock?: boolean; status?: 'active' | 'hidden'; grp?: string; settled?: boolean }
/** The same change for these products, or for everything the filters show, however many. */
export const changeMany = async (which: { ids: string[] } | { where: StockAsk }, change: Change): Promise<Touched[]> => {
    const set = { ...change, ...(change.grp ? { cat: groupById(change.grp)!.category } : {}) }, changed: Touched[] = [];
    for (let left = 1; left > 0;) {
        const done = await call<{ changed: number; left: number; products: Touched[] }>('wholesale_change', { p_ids: 'ids' in which ? which.ids : null, p_where: 'where' in which ? asFilter(which.where) : {}, p_set: set });
        changed.push(...done.products);
        left = done.changed === 0 ? 0 : done.left;
    }
    return changed;
};

/** New prices for everything the filters show: what a unit costs ÷ `by`, up to whole pesos. Goods without a known cost keep theirs. */
export const reprice = async (where: StockAsk, by: number, really = false): Promise<{ changed: number; products: Touched[] }> => {
    const p_where = asFilter(where);
    if (!really) return { changed: (await call<{ changed: number }>('wholesale_reprice', { p_where, p_by: by, p_try: true })).changed, products: [] };
    const products: Touched[] = [];
    for (let some = 1; some > 0;) { const done = await call<{ changed: number; products: Touched[] }>('wholesale_reprice', { p_where, p_by: by, p_try: false }); some = done.changed; products.push(...done.products); }
    return { changed: products.length, products };
};

/** How long a server believes that every name has been read. */
const READ_FOR = 5 * 60_000;
let readUntil = 0;
/**
 * Reads the names of products somebody added without the app, or before this version: until then no search finds them.
 * Asks at the first look of a server and then every few minutes; `now`: before anything else.
 */
export const readNew = async ({ now = false }: { now?: boolean } = {}): Promise<number> => {
    if (!now && Date.now() < readUntil) return 0;
    readUntil = Date.now() + READ_FOR;
    let read = 0;
    try {
        for (let round = 0; round < 60; round++) {
            const rows = await call<Row[]>('wholesale_unread', { p_many: 500 });
            if (rows.length === 0) break;
            const n = await call<number>('wholesale_read', { p_rows: rows.map(r => ({ ...indexOf(r as Parameters<typeof indexOf>[0]), id: r.id })) });
            read += n;
            if (n === 0) break;
        }
        if (read > 0) await call('wholesale_recount', { p_now: true });
    } catch (err) {
        readUntil = 0;
        if (isNotInstalled(err)) throw err;
        console.error('[wholesale] reading new names:', (err as Failure).message);
    }
    return read;
};
/** For tests: as if the server had just started. */
export const forgetRead = () => { readUntil = 0; };

/** An empty answer while the tables are not installed, instead of an error. */
export const orNothing = async <T, N>(work: Promise<T>, nothing: N): Promise<T | N> => { try { return await work; } catch (err) { if (isNotInstalled(err)) return nothing; throw err; } };
