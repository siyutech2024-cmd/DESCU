import { buildOrder, changePieces, lineTotal, listLink, listOf, nextTier, orderFromList, orderMessage, orderTotal, readList, unitPrice, whatsappLink, type WholesaleProduct } from '../order';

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
test('the message says what a pack holds, how many warehouses send, and who recommended us', () => {
    const list = [product('1', { depot: '7', pack: 4 }), product('2', { depot: '11' })];
    const text = orderMessage({ products: list, order: { 1: 12, 2: 12 }, shop: 'papelería', city: '', number: '1224-7K3Q', partner: 'K7Q2M', money: n => `$${n}` });
    expect(text).toContain('• 12 × Producto 1, paquete de 4 (M-1) a $10 = $120');
    for (const part of ['Pedido 1224-7K3Q', 'Sale de 2 bodegas', 'Me recomendó: K7Q2M']) expect(text).toContain(part);
});
test('a list travels in a link and comes back the same', () => {
    const list = [product('0001'), product('0002', { in_stock: false }), product('0003', { tiers: [{ min: 20, price: 5 }], step: 20 })];
    expect(listOf(list, { '0003': 40, '0001': 24 })).toBe('M-0003.40_M-0001.24'); // first added first
    expect(listLink(list, { '0001': 24 })).toBe('https://descu.ai/mayoreo?lista=M-0001.24');
    expect(readList('M-0001.24_M-0003.40')).toEqual([{ code: 'M-0001', pieces: 24 }, { code: 'M-0003', pieces: 40 }]);
    // Quantities are raised to what can be ordered; what is sold out or unknown is counted, not guessed.
    expect(orderFromList(list, readList('m-0003.25_M-0002.12_M-0099.5_M-0001.1'))).toEqual({ order: { '0003': 40, '0001': 12 }, missing: ['M-0002', 'M-0099'] });
});
test('nonsense in the link is ignored', () => {
    for (const bad of [null, undefined, '', 'hola', 'M-0001', 'M-0001.0', 'M-0001.-5', '<script>.5', 'M-0001.1e9', ['M-0001.5']]) expect(readList(bad)).toEqual([]);
    expect(readList('M-0001.5_M-0001.9')).toEqual([{ code: 'M-0001', pieces: 5 }]);
    expect(readList(Array.from({ length: 250 }, (_, i) => `M-${i + 1}.5`).join('_'))).toHaveLength(200);
});
test('a long order names fifteen lines and leaves the rest to the link', () => {
    const list = Array.from({ length: 20 }, (_, i) => product(String(i + 1).padStart(4, '0')));
    const text = orderMessage({ products: list, order: Object.fromEntries(list.map(p => [p.id, 12])), shop: 'papelería', city: '', money: n => `$${n}` });
    expect(text.split('\n').filter(l => l.startsWith('•'))).toHaveLength(15);
    expect(text).toContain('… y 5 productos más en la lista');
    expect(text).toContain('Total: $2400');
    expect(text).toMatch(/Ver la lista: https:\/\/descu\.ai\/mayoreo\?lista=M-0001\.12_.*_M-0020\.12\n/);
    expect(whatsappLink(text).length).toBeLessThan(2500);
});
