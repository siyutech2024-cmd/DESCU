import { buildOrder, changePieces, lineTotal, nextTier, orderMessage, orderTotal, unitPrice, whatsappLink, type WholesaleProduct } from '../order';

const product = (id: string, over: Partial<WholesaleProduct> = {}): WholesaleProduct => ({
    id, code: `M-${id}`, title_es: `Producto ${id}`, title_zh: '', description_es: '', category: 'otros', shops: ['papeleria'], images: [],
    tiers: [{ min: 12, price: 10 }, { min: 48, price: 8 }], step: 12, box_units: null, box_weight_kg: null, in_stock: true, ...over,
});

test('the price per piece follows the quantity', () => {
    const p = product('1');
    expect([12, 47, 48, 200].map(n => unitPrice(p, n))).toEqual([10, 10, 8, 8]);
    expect(nextTier(p, 36)).toEqual({ min: 48, price: 8, missing: 12 });
    expect(nextTier(p, 48)).toBeNull();
});
test('pieces move in steps and leave below the minimum', () => {
    const p = product('1');
    expect(changePieces(p, 0, 1)).toBe(12);
    expect(changePieces(p, 24, -1)).toBe(12);
    expect(changePieces(p, 12, -1)).toBe(0);
});
test('an order never goes over the budget, respects minimums and mixes categories', () => {
    const list = [product('1'), product('2'), product('3', { category: 'hogar', tiers: [{ min: 6, price: 50 }], step: 6 }), product('4', { in_stock: false }), product('5', { shops: ['belleza'] })];
    const order = buildOrder(list, 'papeleria', 1000);
    expect(orderTotal(list, order)).toBeLessThanOrEqual(1000);
    expect(orderTotal(list, order)).toBeGreaterThan(700);
    expect(Object.keys(order).sort()).toEqual(['1', '2', '3']);
    for (const p of list) if (order[p.id]) expect((order[p.id] - p.tiers[0].min) % p.step).toBe(0);
});
test('a budget below every minimum gives an empty order', () => {
    expect(buildOrder([product('1')], 'papeleria', 50)).toEqual({});
});
test('without anything for that shop it uses the whole catalogue', () => {
    expect(Object.keys(buildOrder([product('1')], 'ferreteria', 500))).toEqual(['1']);
});
test('the message lists codes, prices and total', () => {
    const list = [product('1')];
    const text = orderMessage({ products: list, order: { 1: 48 }, shop: 'papelería', city: 'Ecatepec', money: n => `$${n}` });
    expect(text).toContain('• 48 × Producto 1 (M-1) a $8 = $384');
    expect(text).toContain('en Ecatepec');
    expect(lineTotal(list[0], 48)).toBe(384);
    expect(whatsappLink('hola ñ')).toBe('https://wa.me/525545854886?text=hola%20%C3%B1');
});
