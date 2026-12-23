import type { PriceTier } from './shops.js';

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

const MAX_LINES = 8;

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

export const orderTotal = (products: WholesaleProduct[], order: Order): number =>
    Math.round(products.reduce((sum, p) => sum + (order[p.id] ? lineTotal(p, order[p.id]) : 0), 0) * 100) / 100;

/**
 * A first order for a shop and a budget: as many different products as fit at their minimum (the
 * cheapest to start with first, mixing categories), then one more step for whichever has least
 * money in it, for as long as the budget allows.
 */
export const buildOrder = (products: WholesaleProduct[], shop: string, budget: number): Order => {
    const available = products.filter(p => p.in_stock && p.tiers.length > 0);
    const forShop = available.filter(p => p.shops.length === 0 || p.shops.includes(shop));
    const entry = (p: WholesaleProduct) => lineTotal(p, minimum(p));
    const queue = [...(forShop.length > 0 ? forShop : available)].sort((a, b) => entry(a) - entry(b));

    const order: Order = {};
    let spent = 0;
    const used = new Map<string, number>();
    while (queue.length > 0 && Object.keys(order).length < MAX_LINES) {
        const affordable = queue.filter(p => spent + entry(p) <= budget);
        if (affordable.length === 0) break;
        const fewest = Math.min(...affordable.map(p => used.get(p.category) ?? 0));
        const pick = affordable.find(p => (used.get(p.category) ?? 0) === fewest)!;
        queue.splice(queue.indexOf(pick), 1);
        order[pick.id] = minimum(pick);
        spent += entry(pick);
        used.set(pick.category, fewest + 1);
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
