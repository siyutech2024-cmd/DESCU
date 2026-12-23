import type { Product } from '@/types';
import { DeliveryType } from '@/types';

/**
 * The one result worth opening first, and why. Every reason is something that can be checked
 * against the other results on the page; there are no scores or claims about quality.
 */
export type PickReason =
    | { kind: 'cheapest'; of: number }
    | { kind: 'nearest' }
    | { kind: 'fresh'; days: number }
    | { kind: 'unused' }
    | { kind: 'verified' }
    | { kind: 'ships' }
    | { kind: 'photos'; n: number };
export type PickCaution = { kind: 'too_cheap' } | { kind: 'old'; months: number } | { kind: 'no_condition' };
export interface BestPick { product: Product; reasons: PickReason[]; caution: PickCaution | null }

const DAY = 86_400_000;
const CONSIDERED = 12;
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const mentions = (p: Product, q: string): boolean => {
    const words = fold(q).split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1).map(w => (w.length > 4 ? w.replace(/(?:es|s)$/, '') : w));
    if (words.length === 0) return true;
    const title = fold([p.title, p.title_es, p.title_en, p.title_zh].filter(Boolean).join(' '));
    return words.some(w => title.includes(w));
};

export const bestPick = (results: Product[], q: string, now = Date.now()): BestPick | null => {
    const candidates = results.filter(p => p.status !== 'sold' && mentions(p, q)).slice(0, CONSIDERED);
    const currency = candidates[0]?.currency;
    const rivals = candidates.filter(p => p.currency === currency && Number(p.price) > 0);
    // With one or two results there is nothing to choose between.
    if (rivals.length < 3) return null;

    const prices = rivals.map(p => Number(p.price)).sort((a, b) => a - b);
    const median = prices[Math.floor(prices.length / 2)];
    const suspicious = (p: Product) => Number(p.price) < median * 0.3;
    const fairLow = Math.min(...rivals.filter(p => !suspicious(p)).map(p => Number(p.price)));
    // Measured from the middle of a city, "the nearest one" would be a guess.
    const distances = rivals.map(p => (p.distanceIsRough ? undefined : p.distance)).filter((d): d is number => typeof d === 'number');
    const closest = distances.length >= 2 ? Math.min(...distances) : null;

    let best: { pick: BestPick; score: number } | null = null;
    rivals.forEach((product, index) => {
        const price = Number(product.price);
        const days = Math.max(0, Math.floor((now - product.createdAt) / DAY));
        const reasons: PickReason[] = [];
        let score = -0.15 * index;
        if (!suspicious(product) && price === fairLow && prices[prices.length - 1] > fairLow) { reasons.push({ kind: 'cheapest', of: rivals.length }); score += 2; }
        if (closest !== null && product.distance === closest && Math.max(...distances) > closest) { reasons.push({ kind: 'nearest' }); score += 2; }
        if (days <= 14) { reasons.push({ kind: 'fresh', days }); score += 1.5; }
        if (product.condition === 'new') { reasons.push({ kind: 'unused' }); score += 1; }
        if (product.seller?.isVerified) { reasons.push({ kind: 'verified' }); score += 1; }
        if (product.images.length >= 3) { reasons.push({ kind: 'photos', n: product.images.length }); score += 0.5; }
        if (product.deliveryType === DeliveryType.Both || product.deliveryType === DeliveryType.Shipping) { reasons.push({ kind: 'ships' }); score += 0.25; }
        if (suspicious(product)) score -= 3;
        const months = Math.floor(days / 30);
        const caution: PickCaution | null = suspicious(product) ? { kind: 'too_cheap' } : months >= 2 ? { kind: 'old', months } : !product.condition ? { kind: 'no_condition' } : null;
        if (reasons.length > 0 && (!best || score > best.score)) best = { score, pick: { product, reasons: reasons.slice(0, 3), caution } };
    });
    return (best as { pick: BestPick } | null)?.pick ?? null;
};
