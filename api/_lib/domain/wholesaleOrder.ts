import type { PriceTier } from './shops.js';
import { KINDS, kindsOf, sizeOf } from './wholesaleKinds.js';

/** Order arithmetic of Mayoreo, shared by the web page and the ChatGPT tools so both quote the same. */

export interface WholesaleProduct {
    id: string;
    code: string;
    title_es: string;
    title_zh: string | null;
    description_es: string | null;
    /** Ids of wholesaleGroups.ts, chosen by hand or read from the name. */
    category: string;
    group?: string;
    shops: string[];
    images: string[];
    tiers: PriceTier[];
    step: number;
    box_units: number | null;
    box_weight_kg: number | null;
    in_stock: boolean;
    /** Pieces inside one unit, when a unit is a set: a card with 4 clips. Prices and quantities are of units. */
    pack?: number | null;
    /** The warehouse it leaves from, a bare number. */
    depot?: string | null;
}
/** Pieces by product id, in the order the products were added. */
export type Order = Record<string, number>;
/** One line of a list as a link carries it. */
export interface ListItem { code: string; pieces: number }

/** Products in a proposal: enough variety for a small shop, still read at a glance. */
export const MAX_LINES = 12;
/** Products ChatGPT may price in one go. */
export const MAX_ITEMS = 40;
/** Products in one list. Its link stays short enough for every browser and for a WhatsApp message. */
export const MAX_LIST = 200;

export const minimum = (p: WholesaleProduct): number => p.tiers[0]?.min ?? 1;
export const stepOf = (p: WholesaleProduct): number => Math.max(1, p.step || 1);
/** Price per piece at this quantity: the best tier it reaches. */
export const unitPrice = (p: WholesaleProduct, pieces: number): number =>
    Number([...p.tiers].reverse().find(t => pieces >= t.min)?.price ?? p.tiers[0]?.price ?? 0);
export const lineTotal = (p: WholesaleProduct, pieces: number): number => Math.round(unitPrice(p, pieces) * pieces * 100) / 100;
/** "1,250" or "181.50": cents are written in full or not at all. */
export const amount = (n: number): string => n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });

/** The quantity somebody asks for, raised to what can be ordered: the minimum, then whole steps. */
export const orderable = (p: WholesaleProduct, wanted: number): number =>
    wanted <= minimum(p) ? minimum(p) : minimum(p) + Math.ceil((wanted - minimum(p)) / stepOf(p)) * stepOf(p);

/** Pieces a cheaper tier would still need, to say "12 más y te sale a MX$40". */
export const nextTier = (p: WholesaleProduct, pieces: number): (PriceTier & { missing: number }) | null => {
    const next = p.tiers.find(t => t.min > pieces);
    return next && next.price < unitPrice(p, pieces) ? { ...next, missing: next.min - pieces } : null;
};

/**
 * A list written into a link: M-0003.40_M-0007.12. The link is the whole list, so it needs no account and
 * nothing is stored; it uses only characters that WhatsApp and every browser leave alone.
 */
export const writeList = (items: ListItem[]): string => items.map(i => `${i.code}.${i.pieces}`).join('_');

export const readList = (text: unknown): ListItem[] => {
    const items = new Map<string, ListItem>();
    for (const part of typeof text === 'string' ? text.slice(0, 5000).split('_') : []) {
        const m = /^([A-Za-z]{1,3}-\d{1,8})\.(\d{1,6})$/.exec(part.trim());
        const code = m?.[1].toUpperCase();
        if (code && Number(m![2]) > 0 && !items.has(code) && items.size < MAX_LIST) items.set(code, { code, pieces: Number(m![2]) });
    }
    return [...items.values()];
};

/** What of a list can be ordered today: quantities raised to what is allowed, and the codes that cannot. */
export const orderFromList = (products: WholesaleProduct[], items: ListItem[]): { order: Order; missing: string[] } => {
    const order: Order = {};
    const missing: string[] = [];
    for (const { code, pieces } of items) {
        const p = products.find(x => x.code.toUpperCase() === code.toUpperCase());
        if (p?.in_stock && p.tiers.length > 0) order[p.id] = orderable(p, pieces);
        else missing.push(code);
    }
    return { order, missing };
};

/** The products of an order, first added first. */
export const linesOf = (products: WholesaleProduct[], order: Order): WholesaleProduct[] => {
    const byId = new Map(products.map(p => [p.id, p]));
    return Object.keys(order).filter(id => order[id] > 0).map(id => byId.get(id)).filter((p): p is WholesaleProduct => !!p);
};

/** The link part of an order. */
export const listOf = (products: WholesaleProduct[], order: Order): string =>
    writeList(linesOf(products, order).map(p => ({ code: p.code, pieces: order[p.id] })));

export const orderTotal = (products: WholesaleProduct[], order: Order): number =>
    Math.round(products.reduce((sum, p) => sum + (order[p.id] ? lineTotal(p, order[p.id]) : 0), 0) * 100) / 100;

/** One parcel: what it costs and what fits in it. The customer pays what shipping really costs; it is confirmed first. */
export const WHOLESALE_SHIPPING = { parcelMxn: 300, parcelKg: 25, parcelCm: '40\u00a0×\u00a040\u00a0×\u00a060' } as const;

/** The goods of an order by warehouse, in the order they were added. Goods of two warehouses never share a parcel. */
export const byDepot = (products: WholesaleProduct[]): { depot: string; products: WholesaleProduct[] }[] => {
    const all = new Map<string, WholesaleProduct[]>();
    for (const p of products) {
        const list = all.get(p.depot ?? '');
        if (list) list.push(p); else all.set(p.depot ?? '', [p]);
    }
    return [...all].map(([depot, list]) => ({ depot, products: list }));
};

/** How much of a supplier's box this many units fill. A box smaller than the smallest order is a slip in the data, and so is a box of one, unless it says what it weighs: a machine comes in a box of its own. */
const boxes = (p: WholesaleProduct, pieces: number): number => (p.box_units && (p.box_units > 1 || p.box_weight_kg) && p.box_units >= minimum(p) ? pieces / p.box_units : 0);
/** Parcels for the goods of one warehouse, at least: by weight where it is known, and by how many of the supplier's boxes they fill. */
export const parcelsFor = (products: WholesaleProduct[], order: Order): number => {
    const kg = products.reduce((w, p) => w + (p.box_weight_kg ? boxes(p, order[p.id]) * p.box_weight_kg : 0), 0);
    // A supplier's box is about as big as a parcel may be. Rounded kindly: half a box more still finds its place.
    const filled = products.reduce((n, p) => n + (p.box_weight_kg ? 0 : boxes(p, order[p.id])), 0);
    return Math.max(1, Math.ceil(kg / WHOLESALE_SHIPPING.parcelKg), Math.round(filled));
};
/** Parcels an order takes at least: one per warehouse, more where what we know does not fit. */
export const leastParcels = (products: WholesaleProduct[], order: Order): number =>
    byDepot(linesOf(products, order)).reduce((sum, d) => sum + parcelsFor(d.products, order), 0);
export const leastShipping = (products: WholesaleProduct[], order: Order): number => leastParcels(products, order) * WHOLESALE_SHIPPING.parcelMxn;
/** Shipping of the smallest order of one product, as search engines and shop windows ask for it. */
export const shippingOf = (p: WholesaleProduct): number => parcelsFor([p], { [p.id]: minimum(p) }) * WHOLESALE_SHIPPING.parcelMxn;

/** A small order does not pay for many parcels: one warehouse for every so many pesos. */
const PESOS_PER_DEPOT = 5000;

const suits = (p: WholesaleProduct, shop: string) => p.shops.length === 0 || p.shops.includes(shop);
/** Whether there is anything for this kind of shop; without it a proposal takes from everything there is. */
export const sellsTo = (products: WholesaleProduct[], shop: string): boolean => products.some(p => p.in_stock && p.tiers.length > 0 && suits(p, shop));

/** How many products a proposal has on the page: more money, more variety. */
export const linesFor = (budget: number): number => Math.min(2 * MAX_LINES, Math.max(MAX_LINES, Math.round(budget / 420)));

/**
 * A first order for a shop and a budget: as many different products as fit at their minimum (the
 * cheapest to start with first, mixing groups, then sizes and motifs), then one more step for
 * whichever has least money in it, for as long as the budget allows.
 */
export const buildOrder = (products: WholesaleProduct[], shop: string, budget: number, most = MAX_LINES): Order => {
    const available = products.filter(p => p.in_stock && p.tiers.length > 0);
    const suited = available.filter(p => suits(p, shop));
    // The warehouses with most to choose from, only as many as the budget is worth.
    const depots = byDepot(suited.length > 0 ? suited : available).sort((a, b) => b.products.length - a.products.length)
        .slice(0, Math.max(1, Math.floor(budget / PESOS_PER_DEPOT)));
    const forShop = depots.flatMap(d => d.products);
    const entry = (p: WholesaleProduct) => lineTotal(p, minimum(p));
    const queue = [...forShop].sort((a, b) => entry(a) - entry(b));

    const order: Order = {};
    let spent = 0;
    // Very large and odd sizes wait until every everyday size is in twice.
    const used = new Map<string, number>([['size:extra', 2], ['size:', 2]]);
    const traits = new Map(queue.map(p => [p.id, { group: `group:${p.group ?? p.category}`, size: `size:${sizeOf(p.title_es) ?? ''}`, motif: `motif:${kindsOf(p.title_es)[0] ?? ''}` }]));
    /** How much of the same is in the order already: the group weighs most, then size and motif alike. */
    const repeats = (p: WholesaleProduct) => {
        const t = traits.get(p.id)!;
        return (used.get(t.group) ?? 0) * 1000 + (used.get(t.size) ?? 0) + (used.get(t.motif) ?? 0);
    };
    // Between equals the motif listed first goes first (birthdays before plain ones), then the cheaper one.
    const rank = new Map(KINDS.map((k, i) => [`motif:${k.id}`, i]));
    const place = (p: WholesaleProduct) => rank.get(traits.get(p.id)!.motif) ?? KINDS.length;
    queue.sort((a, b) => place(a) - place(b));
    while (queue.length > 0 && Object.keys(order).length < most) {
        const affordable = queue.filter(p => spent + entry(p) <= budget);
        if (affordable.length === 0) break;
        const { pick } = affordable.reduce<{ pick: WholesaleProduct; again: number }>((best, p) => { const again = repeats(p); return again < best.again ? { pick: p, again } : best; }, { pick: affordable[0], again: Infinity });
        queue.splice(queue.indexOf(pick), 1);
        order[pick.id] = minimum(pick);
        spent += entry(pick);
        for (const t of Object.values(traits.get(pick.id)!)) used.set(t, (used.get(t) ?? 0) + 1);
    }

    const chosen = linesOf(products, order);
    for (let guard = 0; guard < 2000; guard++) {
        const next = chosen
            .map(p => ({ p, now: lineTotal(p, order[p.id]), then: lineTotal(p, order[p.id] + stepOf(p)) }))
            .filter(x => spent + x.then - x.now <= budget)
            .sort((a, b) => a.now - b.now)[0];
        if (!next) break;
        order[next.p.id] += stepOf(next.p);
        spent += next.then - next.now;
    }
    return order;
};
