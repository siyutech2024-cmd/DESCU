import { buyingList, customerReply, orderSum, phoneIn } from '../reply';
import type { WholesaleOrder, WholesaleProduct } from '@/admin/types/admin';

const order = (over: Partial<WholesaleOrder> = {}): WholesaleOrder => ({
    id: '1', number: '1222-7K3Q', status: 'new', shop: 'papeleria', city: 'Puebla', language: 'es', total: 600, shipping: null, customer: '', tracking: '', note: '', replaced_by: null, history: [], created_at: '', updated_at: '',
    items: [
        { code: 'M-0002', title_es: 'Bolsa chica', title_zh: '小号礼品袋', pieces: 24, unit_price: 9, total: 216 },
        { code: 'M-0001', title_es: 'Bolsa grande', title_zh: '大号礼品袋', pieces: 48, unit_price: 8, total: 384 },
    ],
    ...over,
});
const without = (code: string) => order().items.map(l => (l.code === code ? { ...l, missing: true } : l));

test('the answer lists what there is, shipping and the total', () => {
    expect(customerReply(order({ shipping: 300 }))).toBe('¡Hola! Ya revisé tu pedido 1222-7K3Q:\n• 24 × Bolsa chica = MX$216\n• 48 × Bolsa grande = MX$384\n\nProductos: MX$600\nEnvío: MX$300\nTotal: MX$900\n¿Te lo preparo? Dime y te paso los datos para el pago.');
});
test('it never promises a total before shipping is known, and names what is missing', () => {
    const text = customerReply(order({ items: without('M-0001') }));
    expect(text).toContain('Por ahora no tengo: Bolsa grande');
    expect(text).toContain('Productos: MX$216');
    expect(text).toContain('Envío: te lo confirmo en un momento');
    expect(text).not.toMatch(/^Total/m);
    expect(customerReply(order({ shipping: 0 }))).toContain('Envío: sin costo\nTotal: MX$600');
    expect(customerReply(order({ items: order().items.map(l => ({ ...l, missing: true })) }))).toContain('no tengo ninguno');
});
test('it follows the order and the language it was placed in, and holds no account number', () => {
    expect(customerReply(order({ status: 'paid' }))).toContain('Ya recibí tu pago');
    expect(customerReply(order({ status: 'shipped', tracking: 'Estafeta 123' }))).toContain('Guía: Estafeta 123.');
    expect(customerReply(order({ language: 'zh', shipping: 300 }))).toContain('• 24 × 小号礼品袋 = MX$216');
    for (const status of ['new', 'confirmed', 'paid', 'shipped', 'done'] as const) expect(customerReply(order({ status, shipping: 300 }))).not.toMatch(/clabe|\d{16,}/i);
});
test('what the customer pays leaves out what is missing', () => {
    expect(orderSum(order({ shipping: 300 }))).toEqual({ goods: 600, total: 900 });
    expect(orderSum({ items: without('M-0002'), shipping: 99.5 })).toEqual({ goods: 384, total: 483.5 });
});
test('the buying list says how many packs and where', () => {
    const products = new Map([['M-0002', { code: 'M-0002', step: 12, note_zh: '仓库 1' } as WholesaleProduct]]);
    expect(buyingList(order({ items: without('M-0001') }), products)).toBe('订单 1222-7K3Q\n\nM-0002 小号礼品袋：24 件（2 包）\n仓库 1');
});
test('a telephone number next to the name opens the right chat', () => {
    expect(phoneIn('Laura 55 1234 5678')).toBe('525512345678');
    expect(phoneIn('+52 (55) 1234-5678 Laura')).toBe('525512345678');
    expect(phoneIn('+1 305 555 0100')).toBe('13055550100');
    for (const none of ['', 'Laura', 'local 24', 'pedido 1222-7K3Q']) expect(phoneIn(none)).toBeNull();
});
