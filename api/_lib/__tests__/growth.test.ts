import { computeWindow, findPlan, promotionPlans } from '../services/promotionService.js';
import { isOwnIdentityPath } from '../services/verificationService.js';

describe('promotion plans', () => {
    const saved = process.env.PROMOTION_PRICES_MXN;
    afterEach(() => { process.env.PROMOTION_PRICES_MXN = saved; });

    it('has 1/3/7-day plans with placeholder prices', () => {
        delete process.env.PROMOTION_PRICES_MXN;
        expect(promotionPlans().map(p => [p.id, p.hours, p.amount])).toEqual([['d1', 24, 19], ['d3', 72, 39], ['d7', 168, 69]]);
    });

    it('takes prices from PROMOTION_PRICES_MXN and ignores bad values', () => {
        process.env.PROMOTION_PRICES_MXN = '25, x ,99';
        expect(promotionPlans().map(p => p.amount)).toEqual([25, 39, 99]);
        expect(findPlan('d9')).toBeUndefined();
    });

    it('extends a running promotion instead of overlapping', () => {
        const now = new Date('2026-12-04T00:00:00Z');
        expect(computeWindow(now, null, 24).endsAt.toISOString()).toBe('2026-12-05T00:00:00.000Z');
        expect(computeWindow(now, '2026-12-06T00:00:00Z', 24).endsAt.toISOString()).toBe('2026-12-07T00:00:00.000Z');
        expect(computeWindow(now, '2026-12-01T00:00:00Z', 24).endsAt.toISOString()).toBe('2026-12-05T00:00:00.000Z');
    });
});

describe('identity file paths', () => {
    const user = '11111111-1111-4111-8111-111111111111';
    const sub = '22222222-2222-4222-8222-222222222222';
    it('accepts only the caller\'s own folder and the right kind', () => {
        expect(isOwnIdentityPath(user, `${user}/${sub}/front.jpg`, 'front')).toBe(true);
        expect(isOwnIdentityPath(user, `${user}/${sub}/selfie.jpg`, 'front')).toBe(false);
        expect(isOwnIdentityPath(user, `33333333-3333-4333-8333-333333333333/${sub}/front.jpg`, 'front')).toBe(false);
        expect(isOwnIdentityPath(user, `${user}/../x/front.jpg`, 'front')).toBe(false);
        expect(isOwnIdentityPath(user, `${user}/${sub}/front.exe`, 'front')).toBe(false);
    });
});
