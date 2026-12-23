import { ALL_CATEGORIES, categoryById, groupById, groupOf } from './wholesaleGroups.js';
import { KINDS, SIZES, designOf, kindsOf, sizeOf, type Kind } from './wholesaleKinds.js';
import { buildOrder, linesFor, linesOf, listOf, minimum, sellsTo, type WholesaleProduct } from './wholesaleOrder.js';

/**
 * Looking through thousands of wholesale products: by category and group, motif, size, warehouse and words; one card
 * per design, one screen at a time. It runs on the server over the whole catalogue; the page only gets what it shows.
 */
export interface Ask {
    /** A category or a group, as in /mayoreo/c/{slug}. */
    slug?: string;
    kind?: string;
    size?: string;
    depot?: string;
    q?: string;
    /** Cheapest first. */
    cheap?: boolean;
    page?: number;
}
export interface Choice { id: string; /** Cards behind it. */ designs: number; picture: string | null }
export interface Shelf {
    /** Where one is. A catalogue with a single category, or a category with a single group, starts inside it. */
    category: string | null;
    group: string | null;
    products: number;
    designs: number;
    page: number;
    pages: number;
    /** One card per design; its sizes from the cheapest up. */
    cards: WholesaleProduct[][];
    /** Nothing has all the words; these have most of them. */
    near: boolean;
    /** Price per piece at the smallest order, from and to, and the smallest order in pieces; with the first page only, like all below. */
    from?: number | null;
    to?: number | null;
    least?: number | null;
    /** The ways on. */
    categories?: Choice[];
    groups?: Choice[];
    kinds?: Choice[];
    sizes?: Choice[];
}

/** Goods of which no warehouse is known. */
export const NO_DEPOT = '-';
/** Cards on one page. */
export const CARDS = 24;
/** Motifs and sizes fewer designs have are not worth a button. */
const MIN_DESIGNS = 3;
/** Where the motif is what one chooses by. */
const BY_MOTIF = new Set(['regalos', 'fiesta', 'papeleria']);

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/(\d)\s*[×x*]\s*(?=\d)/g, '$1x');
/** "flores" finds "flor", "medianas" finds "mediana". */
const stem = (w: string) => (w.length > 4 ? w.replace(/es$|s$/, '') : w);
/** Words that say nothing about the goods. */
const EMPTY = new Set('a al an and con de del el en for in la las los mi of para por que sin the to un una unas unos with y'.split(' '));
const HAN = /\p{Script=Han}/u;

export const wordsOf = (q: string): string[] => {
    const all = fold(q).split(/[^\p{L}\p{N}.-]+/u).filter(Boolean);
    const said = all.filter(w => !EMPTY.has(w));
    return (said.length > 0 ? said : all).slice(0, 12).map(stem);
};
/** Chinese is written without spaces: "生日礼品袋" is looked for in pieces when it is found nowhere as a whole. */
const pieces = (words: string[]) => words.flatMap(w => (HAN.test(w) && w.length > 2 ? Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2)) : [w]));

interface Facts { category: string; group: string; kinds: string[]; size: string | null; design: string; title: string; text: string; price: number }
const read = new WeakMap<WholesaleProduct, Facts>();
/** What a product says about itself, worked out once. */
const facts = (p: WholesaleProduct): Facts => {
    let f = read.get(p);
    if (!f) {
        const group = groupById(p.group) ?? groupOf(p), category = categoryById(group.category)!, design = designOf(p.title_es);
        const title = ` ${fold(p.title_es)} `;
        f = {
            category: category.id, group: group.id, kinds: kindsOf(p.title_es), size: sizeOf(p.title_es),
            // Two warehouses never have the same design, however they call it.
            design: design ? `${group.id}|${p.depot ?? ''}|${design}` : p.id,
            title, text: `${title} ${fold([p.title_zh, p.code, ...Object.values(group.name), ...Object.values(category.name)].join(' '))}`,
            price: p.tiers[0]?.price ?? 0,
        };
        read.set(p, f);
    }
    return f;
};

interface Card { products: WholesaleProduct[]; at: Facts; in_stock: boolean; price: number }
/** The same design in several sizes is one card. The order of the catalogue stays; what is sold out goes last in its card. */
const cardsOf = (products: WholesaleProduct[]): Card[] => {
    const all = new Map<string, WholesaleProduct[]>();
    for (const p of products) {
        const key = facts(p).design, list = all.get(key);
        if (list) list.push(p); else all.set(key, [p]);
    }
    return [...all.values()].map(list => {
        const sorted = list.length === 1 ? list : [...list].sort((a, b) => Number(b.in_stock) - Number(a.in_stock) || facts(a).price - facts(b).price);
        return { products: sorted, at: facts(sorted[0]), in_stock: sorted[0].in_stock, price: Math.min(...sorted.map(p => facts(p).price)) };
    });
};

/** The place of a group when goods are mixed: the first group of every category, then the second of every one, and so on. */
const TURN = new Map(ALL_CATEGORIES.flatMap((c, i) => c.groups.map((g, j) => [g.id, j * 100 + i] as const)));
/** One of every group in turn, so that the first screens show how much there is. */
const mixed = (cards: Card[]): Card[] => {
    const lines = new Map<string, Card[]>();
    for (const c of cards) { const line = lines.get(c.at.group); if (line) line.push(c); else lines.set(c.at.group, [c]); }
    if (lines.size < 2) return cards;
    const queues = [...lines].sort(([a], [b]) => TURN.get(a)! - TURN.get(b)!).map(([, line]) => line);
    const out: Card[] = [];
    for (let i = 0; out.length < cards.length; i++) for (const line of queues) if (line[i]) out.push(line[i]);
    return out;
};

const picture = (cards: Card[]): string | null => (cards.find(c => c.in_stock && c.products[0].images[0]) ?? cards.find(c => c.products[0].images[0]))?.products[0].images[0] ?? null;
const choices = (ids: string[], cards: Card[], of: (c: Card) => string): Choice[] => {
    const by = new Map<string, Card[]>();
    for (const c of cards) { const list = by.get(of(c)); if (list) list.push(c); else by.set(of(c), [c]); }
    return ids.filter(id => by.has(id)).map(id => ({ id, designs: by.get(id)!.length, picture: picture(by.get(id)!) }));
};
const features = (list: readonly Kind[], cards: Card[], has: (f: Facts, id: string) => boolean, mainly: (f: Facts, id: string) => boolean): Choice[] =>
    list.map(k => {
        const found = cards.filter(c => c.products.some(p => has(facts(p), k.id)));
        // Something of which it is the main thing, not a birthday bag that happens to have a bow.
        return { id: k.id, designs: found.length, picture: picture(found.filter(c => mainly(c.at, k.id))) ?? picture(found) };
    }).filter(k => k.designs >= MIN_DESIGNS);

/** What the words find: everything that has them all or, when nothing does, what has most of them. */
const search = (products: WholesaleProduct[], q: string): { found: WholesaleProduct[]; near: boolean; words: string[] } => {
    const words = wordsOf(q);
    if (words.length === 0) return { found: products, near: false, words };
    const all = products.filter(p => words.every(w => facts(p).text.includes(w)));
    if (all.length > 0) return { found: all, near: false, words };
    const parts = pieces(words);
    const hits = products.map(p => parts.reduce((n, w) => n + Number(facts(p).text.includes(w)), 0));
    const most = hits.reduce((a, b) => Math.max(a, b), 0);
    return most > 0 && most * 2 >= parts.length ? { found: products.filter((_, i) => hits[i] === most), near: true, words: parts } : { found: [], near: false, words };
};
/** Names that begin with the word first, then names that have the words, then what only its category says. */
const place = (c: Card, words: string[]): number => (c.at.title.startsWith(` ${words[0]}`) ? 0 : words.every(w => c.at.title.includes(w)) ? 1 : 2);

export const isSlug = (slug: string): boolean => !!groupById(slug) || !!categoryById(slug);

export const shelf = (catalogue: WholesaleProduct[], ask: Ask = {}): Shelf => {
    const offered = catalogue.filter(p => p.tiers.length > 0);
    const only = (list: string[]) => (new Set(list).size === 1 ? list[0] : null);
    const asked = groupById(ask.slug);
    const category = asked?.category ?? categoryById(ask.slug)?.id ?? only(offered.map(p => facts(p).category));
    const group = asked?.id ?? (category ? only(offered.filter(p => facts(p).category === category).map(p => facts(p).group)) : null);

    const { found, near, words } = search(ask.depot === undefined ? offered : offered.filter(p => (p.depot ?? '') === (ask.depot === NO_DEPOT ? '' : ask.depot)), ask.q ?? '');
    const inCategory = category ? found.filter(p => facts(p).category === category) : found;
    const inGroup = group ? inCategory.filter(p => facts(p).group === group) : inCategory;
    const shown = inGroup.filter(p => (!ask.kind || facts(p).kinds.includes(ask.kind)) && (!ask.size || facts(p).size === ask.size));

    let cards = cardsOf(shown);
    if (ask.cheap) cards.sort((a, b) => a.price - b.price);
    else if (words.length > 0) cards.sort((a, b) => place(a, words) - place(b, words));
    else if (!group) cards = mixed(cards);
    cards = [...cards.filter(c => c.in_stock), ...cards.filter(c => !c.in_stock)];

    const pages = Math.max(1, Math.ceil(cards.length / CARDS)), page = Math.max(1, ask.page ?? 1);
    const result: Shelf = { category, group, products: shown.length, designs: cards.length, page, pages, near, cards: cards.slice((page - 1) * CARDS, page * CARDS).map(c => c.products) };
    if (page > 1) return result;
    const within = category ? cardsOf(inGroup) : [];
    const least = (of: (p: WholesaleProduct) => number, pick: (a: number, b: number) => number) => shown.reduce<number | null>((n, p) => (n === null ? of(p) : pick(n, of(p))), null);
    return {
        ...result,
        from: least(p => facts(p).price, Math.min), to: least(p => facts(p).price, Math.max), least: least(minimum, Math.min),
        categories: choices(ALL_CATEGORIES.map(c => c.id), cardsOf(found), c => c.at.category),
        groups: category ? choices(categoryById(category)!.groups.map(g => g.id), cardsOf(inCategory), c => c.at.group) : [],
        // Motif and size belong to one kind of thing; between boxes and ribbons they say nothing.
        kinds: group && BY_MOTIF.has(category!) ? features(KINDS, within, (f, id) => f.kinds.includes(id), (f, id) => f.kinds[0] === id) : [],
        sizes: !group ? [] : features(SIZES, within, (f, id) => f.size === id, (f, id) => f.size === id),
    };
};

const byPrice = (a: WholesaleProduct, b: WholesaleProduct) => facts(a).price - facts(b).price;
/** The design in every size it comes in, smallest first; just the product when it has no others. */
export const sizesOf = (catalogue: WholesaleProduct[], p: WholesaleProduct): WholesaleProduct[] =>
    catalogue.filter(x => facts(x).design === facts(p).design).sort(byPrice);

/** The whole catalogue by design, each as sizesOf gives it. */
export const bySizes = (catalogue: WholesaleProduct[]): WholesaleProduct[][] => {
    const all = new Map<string, WholesaleProduct[]>();
    for (const p of catalogue) { const list = all.get(facts(p).design); if (list) list.push(p); else all.set(facts(p).design, [p]); }
    return [...all.values()].map(list => list.sort(byPrice));
};

/** Others of the same group, those with the same motif first; one of each design. */
export const similarTo = (catalogue: WholesaleProduct[], p: WholesaleProduct, most = 8): WholesaleProduct[] => {
    const own = facts(p), motif = own.kinds[0];
    const others = cardsOf(catalogue.filter(x => x.in_stock && x.tiers.length > 0 && facts(x).group === own.group && facts(x).design !== own.design));
    const alike = (c: Card) => Number(c.at.kinds[0] === motif);
    // Of each design the size nearest in price.
    return others.sort((a, b) => alike(b) - alike(a)).slice(0, most)
        .map(c => c.products.reduce((best, x) => (Math.abs(facts(x).price - own.price) < Math.abs(facts(best).price - own.price) ? x : best)));
};

export interface Proposal { products: WholesaleProduct[]; /** As in ?lista=…, in the order they were picked. */ list: string; /** false: nothing is meant for this kind of shop, so it was made from everything. */ suited: boolean }
/** A first order for a shop and a budget. */
export const propose = (catalogue: WholesaleProduct[], shop: string, budget: number): Proposal => {
    const order = buildOrder(catalogue, shop, budget, linesFor(budget));
    return { products: linesOf(catalogue, order), list: listOf(catalogue, order), suited: sellsTo(catalogue, shop) };
};

/** Categories with something on sale, for the way in and the pages of the search engines. */
export const directory = (catalogue: WholesaleProduct[]): (Choice & { groups: Choice[] })[] => {
    const cards = cardsOf(catalogue.filter(p => p.tiers.length > 0));
    return choices(ALL_CATEGORIES.map(c => c.id), cards, c => c.at.category)
        .map(c => ({ ...c, groups: choices(categoryById(c.id)!.groups.map(g => g.id), cards.filter(x => x.at.category === c.id), x => x.at.group) }));
};
