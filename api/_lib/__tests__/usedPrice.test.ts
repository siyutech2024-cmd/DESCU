import { matchComparables, nicePrice, priceTokens, priceVerdict, titleSimilarity, usedPriceFrom, type Comparable } from '../domain/usedPrice';
import { cleanAnalysis } from '../domain/listingAnalysis';

const item = (title: string, price: number, kind: 'sold' | 'listed' = 'sold', sellerId = `s-${price}`): Comparable =>
    ({ titles: [title], price, currency: 'MXN', kind, sellerId });

describe('which items count as similar', () => {
    it('ignores accents, plurals, filler and condition words', () => {
        expect(priceTokens('Audífonos inalámbricos usados, buen estado')).toEqual(['audifono', 'inalambrico']);
    });
    it('keeps different model numbers apart', () => {
        expect(titleSimilarity('Mouse Logitech M170', 'Mouse Logitech G203')).toBe(0);
        expect(titleSimilarity('iPhone 12 128GB', 'iPhone 12 de 128 GB')).toBeGreaterThan(0.6);
    });
    it('does not match an accessory with the device it fits', () => {
        expect(titleSimilarity('iPhone 12 128GB', 'Cable de entrada iPhone a USB C')).toBeLessThan(0.62);
    });
    it('needs a shared word, not only a shared number', () => {
        expect(titleSimilarity('Foco LED 200W', 'Cargador 200W')).toBe(0);
    });
    it('matches Chinese titles too', () => {
        expect(titleSimilarity('无线蓝牙耳机', '蓝牙耳机')).toBeGreaterThan(0.62);
    });
    it('counts repeated listings of one seller once and drops other currencies', () => {
        const pool = [
            item('Audífonos inalámbricos F9', 100, 'listed', 'a'), item('Audífonos inalámbricos F9', 100, 'listed', 'a'),
            item('Audífonos inalámbricos', 80, 'listed', 'b'), { ...item('Audífonos inalámbricos', 9, 'listed', 'c'), currency: 'USD' },
        ];
        expect(matchComparables(['Audífonos inalámbricos'], pool, 'MXN')).toHaveLength(2);
    });
});

describe('used price range', () => {
    it('uses what was really sold when there are at least three sales', () => {
        const p = usedPriceFrom([item('Bici', 2700), item('Bici', 3200), item('Bici', 3500), item('Bici', 9000, 'listed')], null, 'MXN')!;
        expect(p).toMatchObject({ basis: 'sold', sample: 3, mid: 3200 });
        expect(p.low).toBeLessThanOrEqual(p.mid);
        expect(p.high).toBeGreaterThanOrEqual(p.mid);
    });
    it('discounts asking prices when there are too few sales', () => {
        const p = usedPriceFrom([item('Bici', 1000, 'listed'), item('Bici', 1001, 'listed'), item('Bici', 1002, 'listed')], null, 'MXN')!;
        expect(p).toMatchObject({ basis: 'listed', sample: 3, mid: 900 });
    });
    it('says it is an estimate, with a wide range, when DESCU has too little data', () => {
        const p = usedPriceFrom([item('Bici', 3000)], { low: 2950, mid: 3000, high: 3050 }, 'MXN')!;
        expect(p).toMatchObject({ basis: 'estimate', sample: 0, low: 2400, mid: 3000, high: 3600, points: [] });
    });
    it('does not let badly matched items override the photo', () => {
        const p = usedPriceFrom([item('Mesa', 50), item('Mesa', 60), item('Mesa', 70)], { low: 2000, mid: 2500, high: 3000 }, 'MXN')!;
        expect(p.basis).toBe('estimate');
    });
    it('returns nothing rather than inventing a number', () => {
        expect(usedPriceFrom([], null, 'MXN')).toBeNull();
        expect(usedPriceFrom([], { low: 0, mid: 0, high: 0 }, 'MXN')).toBeNull();
    });
    it('rounds to prices people write', () => {
        expect([87, 1234, 12340].map(n => nicePrice(n))).toEqual([85, 1250, 12300]);
        expect(nicePrice(2)).toBe(5);
        expect(nicePrice(87, 'USD')).toBe(87);
    });
    it('places an asking price against the range', () => {
        const r = { low: 100, mid: 150, high: 200 };
        expect([80, 150, 260].map(p => priceVerdict(p, r))).toEqual(['below', 'fair', 'above']);
    });
});

describe('photo analysis clean-up', () => {
    const base = { title: 'Trek Marlin 5', description: 'x', category: 'sports', suggestedPrice: 3200, suggestedDeliveryType: 'meetup', itemName: 'Trek Marlin 5', conditionGrade: 'good', usedPriceLow: 2800, usedPriceMid: 3200, usedPriceHigh: 3600, newPrice: 9900, priceFactors: [], missingPhotos: [] };
    it('keeps a sensible used estimate', () => {
        expect(cleanAnalysis(base)!.estimate).toEqual({ low: 2800, mid: 3200, high: 3600 });
    });
    it('does not pass a shop price off as a used price', () => {
        expect(cleanAnalysis({ ...base, usedPriceMid: 9900, usedPriceHigh: 11000 })!.estimate!.mid).toBeCloseTo(5940);
        // Sealed items may well sell near the shop price.
        expect(cleanAnalysis({ ...base, conditionGrade: 'new', usedPriceMid: 9500 })!.estimate!.mid).toBe(9500);
    });
    it('survives missing and nonsensical fields', () => {
        const a = cleanAnalysis({ title: 'Mesa', usedPriceMid: 'abc', priceFactors: [{ label: 'Caja', percent: 900, seen: 'x' }, { label: '', percent: 5, seen: true }], missingPhotos: 'no' })!;
        expect(a.estimate).toBeNull();
        expect(a.priceFactors).toEqual([{ label: 'Caja', percent: 40, seen: false }]);
        expect(a.missingPhotos).toEqual([]);
        expect(cleanAnalysis({ description: 'no title' })).toBeNull();
    });
});
