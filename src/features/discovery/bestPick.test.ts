import { bestPick } from './bestPick';

const now = Date.UTC(2026, 11, 21);
const item = (id: string, title: string, price: number, over: Record<string, unknown> = {}) => ({
    id, title, price, currency: 'MXN', images: ['a'], createdAt: now - 200 * 86_400_000, status: 'active', deliveryType: 'meetup', seller: { isVerified: false }, ...over,
}) as any;

test('explains the choice with facts from the results', () => {
    const pick = bestPick([
        item('a', 'Audífonos Sony', 150), item('b', 'Audífonos F9', 90, { distance: 2, images: ['a', 'b', 'c'] }), item('c', 'Audifonos JBL', 200, { distance: 9 }),
    ], 'audífonos', now)!;
    expect(pick.product.id).toBe('b');
    expect(pick.reasons).toEqual([{ kind: 'cheapest', of: 3 }, { kind: 'nearest' }, { kind: 'photos', n: 3 }]);
    expect(pick.caution).toEqual({ kind: 'old', months: 6 });
});
test('does not recommend a price that is too good to be true', () => {
    const pick = bestPick([item('a', 'iPhone 12', 300), item('b', 'iPhone 12 usado', 4800), item('c', 'iPhone 12 mini', 5200)], 'iphone', now)!;
    expect(pick.product.id).toBe('b');
});
test('says nothing when there is nothing to compare', () => {
    expect(bestPick([item('a', 'Mouse', 50), item('b', 'Mouse', 60)], 'mouse', now)).toBeNull();
    expect(bestPick([item('a', 'Mesa', 50), item('b', 'Silla', 60), item('c', 'Banco', 70)], 'mouse', now)).toBeNull();
});
