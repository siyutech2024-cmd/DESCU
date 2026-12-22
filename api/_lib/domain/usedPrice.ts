/**
 * Second-hand price suggestions. Pure functions, no I/O.
 *
 * The number shown to a seller comes, in this order, from:
 *   'sold'     at least 3 similar items that were actually sold on DESCU
 *   'listed'   at least 3 similar items sold or on sale (asking prices count 10% lower,
 *              because people settle below what they first ask)
 *   'estimate' the AI's estimate of the used price, with a wide range, when DESCU has too
 *              little data. The app says so instead of pretending to know.
 * The price of a new item is only ever a reference; nothing is derived from it here.
 */

export type PriceBasis = 'sold' | 'listed' | 'estimate';

export interface Comparable {
    /** The item's title in every language we have (the match uses the best one). */
    titles: string[];
    price: number;
    currency: string;
    kind: 'sold' | 'listed';
    sellerId?: string | null;
}

export interface PriceRange { low: number; mid: number; high: number }

export interface UsedPrice extends PriceRange {
    basis: PriceBasis;
    /** How many similar items the range is based on (0 for a pure estimate). */
    sample: number;
    currency: string;
    /** Prices of those items, ascending, for the little chart. Empty for an estimate. */
    points: number[];
}

export const MIN_SAMPLE = 3;
/** Sellers usually close below their first asking price. */
export const ASKING_DISCOUNT = 0.9;

const STOP_WORDS = new Set([
    'de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'y', 'o', 'con', 'sin', 'para', 'por', 'en', 'al', 'a',
    'the', 'an', 'and', 'or', 'with', 'for', 'of', 'in', 'on', 'to', 'by',
    'nuevo', 'nueva', 'nuevos', 'nuevas', 'usado', 'usada', 'usados', 'usadas', 'seminuevo', 'seminueva', 'segunda', 'mano',
    'new', 'used', 'original', 'oferta', 'venta', 'vendo', 'barato', 'buen', 'buena', 'estado', 'excelente', 'condicion', 'condition',
]);

/** Lower case, no accents, words only. Chinese titles are split into overlapping pairs. */
export const priceTokens = (title: string): string[] => {
    const folded = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        // "128 GB" and "128GB" are one word.
        .replace(/(\d)\s+(gb|tb|mb|mah|w|v|cm|mm|kg|ml|hz|mp)\b/g, '$1$2');
    const words = (folded.match(/[a-z0-9]+/g) ?? []).filter(w => (w.length > 1 || /\d/.test(w)) && !STOP_WORDS.has(w));
    const han = folded.match(/[\u4e00-\u9fff]+/g) ?? [];
    const pairs = han.flatMap(run => (run.length === 1 ? [run] : Array.from({ length: run.length - 1 }, (_, i) => run.slice(i, i + 2))));
    // "audifonos" and "audifono" are the same thing for a price.
    return [...new Set([...words.map(w => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w)), ...pairs])];
};

const hasDigit = (w: string) => /\d/.test(w);

/** 0–1. Two different model numbers ("M170" / "G203") are different items whatever else matches. */
export const titleSimilarity = (a: string, b: string): number => {
    const x = priceTokens(a), y = priceTokens(b);
    if (!x.length || !y.length) return 0;
    const inY = new Set(y);
    const shared = x.filter(w => inY.has(w));
    if (!shared.some(w => !hasDigit(w))) return 0;
    const modelsX = x.filter(hasDigit), modelsY = y.filter(hasDigit);
    if (modelsX.length && modelsY.length && !modelsX.some(w => modelsY.includes(w))) return 0;
    return (2 * shared.length) / (x.length + y.length);
};

export const SIMILAR_ENOUGH = 0.62;

const bestSimilarity = (targets: string[], c: Comparable): number =>
    Math.max(0, ...targets.flatMap(t => c.titles.filter(Boolean).map(other => titleSimilarity(t, other))));

/** The comparables that are the same kind of item; repeated listings of one seller count once. */
export const matchComparables = (targets: string[], pool: Comparable[], currency: string): Comparable[] => {
    const wanted = targets.map(t => t?.trim()).filter(Boolean) as string[];
    if (!wanted.length) return [];
    const seen = new Set<string>();
    return pool.filter(c => {
        if (c.currency !== currency || !(c.price > 0)) return false;
        if (bestSimilarity(wanted, c) < SIMILAR_ENOUGH) return false;
        const key = `${c.kind}:${c.sellerId ?? ''}:${priceTokens(c.titles.find(Boolean) ?? '').sort().join(' ')}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
};

/** 87 → 85, 1 234 → 1 250, 12 340 → 12 300: prices people would actually write. */
export const nicePrice = (n: number, currency = 'MXN'): number => {
    if (!(n > 0)) return 0;
    const steps: [number, number][] = currency === 'JPY'
        ? [[1000, 50], [10000, 100], [Infinity, 1000]]
        : currency === 'MXN' || currency === 'CNY'
          ? [[100, 5], [1000, 10], [10000, 50], [Infinity, 100]]
          : [[100, 1], [1000, 5], [Infinity, 50]];
    const step = steps.find(([below]) => n < below)![1];
    return Math.max(step, Math.round(n / step) * step);
};

const quantile = (sorted: number[], q: number): number => {
    const pos = (sorted.length - 1) * q;
    const lo = Math.floor(pos), hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
};

const ordered = (r: PriceRange, currency: string): PriceRange => {
    const mid = nicePrice(r.mid, currency);
    return { low: Math.min(mid, nicePrice(r.low, currency)), mid, high: Math.max(mid, nicePrice(r.high, currency)) };
};

const isRange = (r: Partial<PriceRange> | null | undefined): r is PriceRange =>
    !!r && [r.low, r.mid, r.high].every(v => typeof v === 'number' && Number.isFinite(v) && v > 0);

/** null when there is neither enough data nor a usable estimate: the seller then types their own price. */
export const usedPriceFrom = (matches: Comparable[], estimate: Partial<PriceRange> | null, currency: string): UsedPrice | null => {
    const sold = matches.filter(c => c.kind === 'sold').map(c => c.price);
    const all = [...sold, ...matches.filter(c => c.kind === 'listed').map(c => c.price * ASKING_DISCOUNT)];
    const basis: 'sold' | 'listed' | null = sold.length >= MIN_SAMPLE ? 'sold' : all.length >= MIN_SAMPLE ? 'listed' : null;
    const guess = isRange(estimate) ? estimate : null;

    if (basis) {
        const values = (basis === 'sold' ? sold : all).sort((a, b) => a - b);
        const range = { low: quantile(values, 0.25), mid: quantile(values, 0.5), high: quantile(values, 0.75) };
        // Three times off the AI's reading of the photo means the matched titles are not the same kind of thing.
        const plausible = !guess || (range.mid <= guess.mid * 3 && range.mid >= guess.mid / 3);
        if (plausible) {
            return { ...ordered(range, currency), basis, sample: values.length, currency, points: values.map(v => nicePrice(v, currency)) };
        }
    }
    if (!guess) return null;
    return {
        ...ordered({ low: Math.min(guess.low, guess.mid * 0.8), mid: guess.mid, high: Math.max(guess.high, guess.mid * 1.2) }, currency),
        basis: 'estimate', sample: 0, currency, points: [],
    };
};

export type PriceVerdict = 'below' | 'fair' | 'above';
/** Where an asking price stands against the used range (only meaningful for 'sold' / 'listed'). */
export const priceVerdict = (price: number, range: PriceRange): PriceVerdict =>
    price < range.low ? 'below' : price > range.high ? 'above' : 'fair';
