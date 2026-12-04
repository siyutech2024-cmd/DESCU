import { allowedListStatuses } from '../controllers/productController';

describe('allowedListStatuses', () => {
    it('defaults to the active feed', () => {
        expect(allowedListStatuses(undefined, false)).toEqual(['active']);
        expect(allowedListStatuses(undefined, true)).toEqual(['active']);
    });

    it('never shows non-public listings to strangers', () => {
        expect(allowedListStatuses('pending_review', false)).toEqual([]);
        expect(allowedListStatuses('inactive', false)).toEqual([]);
        expect(allowedListStatuses('all', false)).toEqual(['active', 'sold']);
        expect(allowedListStatuses('sold', false)).toEqual(['sold']);
    });

    it('lets the seller or an admin see everything they ask for', () => {
        expect(allowedListStatuses('all', true)).toBeNull();
        expect(allowedListStatuses('pending_review', true)).toEqual(['pending_review']);
    });
});

import { resolveSort } from '../controllers/productController';
import { ListProductsQuerySchema } from '../schemas/products';

describe('feed sort and search query parsing', () => {
    const parse = (q: Record<string, string>) => ListProductsQuerySchema.parse(q);

    it('searches by relevance, otherwise nearest when the position is known, else newest', () => {
        expect(resolveSort(parse({ q: 'bici' }))).toBe('relevance');
        expect(resolveSort(parse({ lat: '19.4', lng: '-99.1' }))).toBe('nearest');
        expect(resolveSort(parse({}))).toBe('newest');
        expect(resolveSort(parse({ q: 'bici', sort: 'price_asc' }))).toBe('price_asc');
    });

    it('drops bad optional values instead of rejecting the request', () => {
        const q = parse({ lat: 'abc', sort: 'weird', country: 'Mexico', q: '   ' });
        expect(q.lat).toBeUndefined();
        expect(q.sort).toBeUndefined();
        expect(q.country).toBeUndefined();
        expect(q.q).toBeUndefined();
    });
});
