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
