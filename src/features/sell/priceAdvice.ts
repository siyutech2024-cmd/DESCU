import { nicePrice, type PriceRange } from '../../../api/_lib/domain/usedPrice';

/** How fast the seller wants it gone, which is what decides between the two ends of the range. */
export type Pace = 'fast' | 'fair' | 'patient';

export interface PriceFactor { label: string; percent: number; seen: boolean; on: boolean }

/**
 * The used price already counts what is visible in the photos. Switching off something it saw takes
 * its effect back out; switching on something it could not see puts it in.
 */
export const adjustRange = (range: PriceRange, factors: PriceFactor[], currency: string): PriceRange => {
    const ratio = factors.reduce((acc, f) => {
        const effect = 1 + f.percent / 100;
        if (f.seen && !f.on) return acc / effect;
        if (!f.seen && f.on) return acc * effect;
        return acc;
    }, 1);
    return { low: nicePrice(range.low * ratio, currency), mid: nicePrice(range.mid * ratio, currency), high: nicePrice(range.high * ratio, currency) };
};

export const priceFor = (pace: Pace, range: PriceRange): number => (pace === 'fast' ? range.low : pace === 'patient' ? range.high : range.mid);

/** What one factor does to the fair price, in money, for the label next to it. */
export const factorAmount = (range: PriceRange, f: PriceFactor, currency: string): number => {
    const without = f.seen ? range.mid / (1 + f.percent / 100) : range.mid;
    const difference = Math.abs(without * (f.percent / 100));
    return Math.sign(f.percent) * Math.max(1, nicePrice(difference, currency));
};

/** A lowest price worth offering as a start: a normal amount of haggling below the asking price. */
export const startingFloor = (price: number, currency: string): number => Math.min(price, nicePrice(price * 0.9, currency));
export const floorBounds = (price: number, currency: string) => {
    const step = price >= 20_000 ? 100 : price >= 2_000 ? 50 : price >= 400 ? 10 : 1;
    const min = Math.max(step, Math.ceil((price * 0.6) / step) * step);
    return { min: Math.min(min, price), max: price, step, currency };
};
