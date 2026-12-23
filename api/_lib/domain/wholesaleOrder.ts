import type { PriceTier } from './shops.js';
import { KINDS, kindsOf, sizeOf } from './wholesaleKinds.js';

/** Order arithmetic of Mayoreo, shared by the web page and the ChatGPT tools so both quote the same. */

export interface WholesaleProduct {
    id: string;
    code: string;
    title_es: string;
    title_zh: string | null;
    description_es: string | null;
    category: string;
    shops: string[];
    images: string[];
    tiers: PriceTier[];
    step: number;
    box_units: number | null;
    box_weight_kg: number | null;
    in_stock: boolean;
}
/** Pieces by product id. */
export type Order = Record<string, number>;
/** One line of a list as a link carries it. */
export interface ListItem { code: string; pieces: number }

/** Products in a proposal: enough variety for a small shop, still read at a glance. */
export const MAX_LINES = 12;
/** Products in one list, by link or by ChatGPT. */
export const MAX_ITEMS = 40;

export const minimum = (p: WholesaleProduct): number => p.tiers[0]?.min ?? 1;
export const stepOf = (p: WholesaleProduct): number => Math.max(1, p.step || 1);
/** Price per piece at this quantity: the best tier it reaches. */
export const unitPrice = (p: WholesaleProduct, pieces: number): number =>
    Number([...p.tiers].reverse().find(t => pieces >= t.min)?.price ?? p.tiers[0]?.price ?? 0);
export const lineTotal = (p: WholesaleProduct, pieces: number): number => Math.round(unitPrice(p, pieces) * pieces * 100) / 100;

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
    for (const part of typeof text === 'string' ? text.slice(0, 2000).split('_') : []) {
        const m = /^([A-Za-z]{1,3}-\d{1,8})\.(\d{1,6})$/.exec(part.trim());
        const code = m?.[1].toUpperCase();
        if (code && Number(m![2]) > 0 && !items.has(code) && items.size < MAX_ITEMS) items.set(code, { code, pieces: Number(m![2]) });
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

/** The link part of an order, in the order of the catalogue. */
export const listOf = (products: WholesaleProduct[], order: Order): string =>
    writeList(products.filter(p => order[p.id]).map(p => ({ code: p.code, pieces: order[p.id] })));

export const orderTotal = (products: WholesaleProduct[], order: Order): number =>
    Math.round(products.reduce((sum, p) => sum + (order[p.id] ? lineTotal(p, order[p.id]) : 0), 0) * 100) / 100;

/** Shipping of a wholesale order; the real amount is confirmed before anybody pays. */
export const WHOLESALE_SHIPPING = { fromMxn: 300, parcelKg: 25 } as const;

/**
 * A first order for a shop and a budget: as many different products as fit at their minimum (the
 * cheapest to start with first, mixing categories, then sizes and motifs), then one more step for
 * whichever has least money in it, for as long as the budget allows.
 */
export const buildOrder = (products: WholesaleProduct[], shop: string, budget: number): Order => {
    const available = products.filter(p => p.in_stock && p.tiers.length > 0);
    const forShop = available.filter(p => p.shops.length === 0 || p.shops.includes(shop));
    const entry = (p: WholesaleProduct) => lineTotal(p, minimum(p));
    const queue = [...(forShop.length > 0 ? forShop : available)].sort((a, b) => entry(a) - entry(b));

    const order: Order = {};
    let spent = 0;
    // Very large and odd sizes wait until every everyday size is in twice.
    const used = new Map<string, number>([['size:extra', 2], ['size:', 2]]);
    const traits = new Map(queue.map(p => [p.id, { category: p.category, size: `size:${sizeOf(p.title_es) ?? ''}`, motif: `motif:${kindsOf(p.title_es)[0] ?? ''}` }]));
    /** How much of the same is in the order already: the category weighs most, then size and motif alike. */
    const repeats = (p: WholesaleProduct) => {
        const t = traits.get(p.id)!;
        return (used.get(t.category) ?? 0) * 1000 + (used.get(t.size) ?? 0) + (used.get(t.motif) ?? 0);
    };
    // Between equals the motif listed first goes first (birthdays before plain ones), then the cheaper one.
    const rank = new Map(KINDS.map((k, i) => [`motif:${k.id}`, i]));
    const place = (p: WholesaleProduct) => rank.get(traits.get(p.id)!.motif) ?? KINDS.length;
    queue.sort((a, b) => place(a) - place(b));
    while (queue.length > 0 && Object.keys(order).length < MAX_LINES) {
        const affordable = queue.filter(p => spent + entry(p) <= budget);
        if (affordable.length === 0) break;
        const fewest = Math.min(...affordable.map(repeats));
        const pick = affordable.find(p => repeats(p) === fewest)!;
        queue.splice(queue.indexOf(pick), 1);
        order[pick.id] = minimum(pick);
        spent += entry(pick);
        for (const t of Object.values(traits.get(pick.id)!)) used.set(t, (used.get(t) ?? 0) + 1);
    }

    const chosen = products.filter(p => order[p.id]);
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
