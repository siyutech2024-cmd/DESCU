import { buyingList, customerReply, issueReply, leavesBy, orderSum, phoneIn } from '../reply';
import type { WholesaleOrder, WholesaleProduct } from '@/admin/types/admin';
import { commissionOf, nextPayday, type Issue } from '../../../../api/_lib/domain/wholesaleOrders';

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
    expect(customerReply(order({ shipping: 300 }))).toBe('¡Hola! Ya revisé tu pedido 1222-7K3Q:\n• 24 × Bolsa chica = MX$216\n• 48 × Bolsa grande = MX$384\n\nProductos: MX$600\nEnvío: MX$300\nTotal: MX$900\nPara mandártelo necesito nombre, teléfono y dirección completa con código postal.\n¿Te lo preparo? Dime y te paso los datos para el pago; sale en 3 días o menos.');
    // An address that is there is not asked for again; packs say how many are inside.
    const known = customerReply(order({ shipping: 300, address: 'Calle 5, 72000 Puebla', items: order().items.map((l, i) => (i === 0 ? { ...l, pack: 4 } : l)) }));
    expect(known).not.toContain('dirección');
    expect(known).toContain('• 24 × Bolsa chica, paquete de 4 = MX$216');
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
    expect(customerReply(order({ status: 'shipped', tracking: 'Estafeta 123' }))).toContain('Guía: Estafeta 123\n');
    expect(customerReply(order({ language: 'zh', shipping: 300 }))).toContain('• 24 × 小号礼品袋 = MX$216');
    for (const status of ['new', 'confirmed', 'paid', 'shipped', 'done'] as const) expect(customerReply(order({ status, shipping: 300 }))).not.toMatch(/clabe|\d{16,}/i);
});
test('what the customer pays leaves out what is missing', () => {
    expect(orderSum(order({ shipping: 300 }))).toMatchObject({ goods: 600, total: 900, iva: 0, paid: 0, due: 900 });
    expect(orderSum({ items: without('M-0002'), shipping: 99.5 })).toMatchObject({ goods: 384, total: 483.5 });
});
test('discount, shipping by parcels, invoice and what is paid already', () => {
    const o = order({ shipping: 600, adjust: -50, invoice: true, parcels: [{ depot: '7', count: 2, carrier: '', tracking: '' }], payments: [{ id: 'a', amount: 1000, method: 'transfer', note: '', at: '2026-12-24T18:00:00Z' }] });
    // (600 − 50 + 600) × 1.16
    expect(orderSum(o)).toMatchObject({ goods: 600, adjust: -50, iva: 184, total: 1334, paid: 1000, due: 334 });
    const text = customerReply(o);
    for (const part of ['Descuento: -MX$50', 'Envío, 2 paquetes: MX$600', 'IVA 16% (con factura): MX$184', 'Total: MX$1,334', 'Ya recibí MX$1,000, faltan MX$334.']) expect(text).toContain(part);
});
test('after the payment: the day it leaves, then every tracking number, then the same list again', () => {
    const paid = order({ status: 'paid', paid_at: '2026-12-24T18:00:00Z' });
    expect(leavesBy(paid)!.toISOString()).toBe('2026-12-27T18:00:00.000Z');
    expect(customerReply(paid)).toContain('Sale a más tardar el domingo, 27 de diciembre.');
    const parcels = [{ depot: '7', count: 2, carrier: 'Estafeta', tracking: 'E1, E2' }, { depot: '11', count: 1, carrier: 'DHL', tracking: 'D9' }];
    expect(customerReply(order({ status: 'shipped', parcels }))).toBe('Tu pedido 1222-7K3Q ya va en camino.\n• Bodega 7, 2 paquetes: Estafeta E1, E2\n• Bodega 11, 1 paquete: DHL D9\nCuando lo recibas revisa que esté completo. Si falta algo o llegó dañado, mándame fotos por aquí y lo resolvemos.');
    expect(customerReply(order({ status: 'done' }))).toContain('https://descu.ai/mayoreo?lista=M-0002.24_M-0001.48');
});
test('something missing or broken: what we do about it, and what it does to the money', () => {
    const issue = (over: Partial<Issue>): Issue => ({ id: 'i', code: 'M-0002', pieces: 6, kind: 'missing', solution: null, amount: 54, note: '', at: '2026-12-28T00:00:00Z', solved_at: null, ...over });
    expect(issueReply(order(), issue({}))).toBe('Sobre tu pedido 1222-7K3Q: ya lo estoy revisando y te digo hoy mismo cómo lo resolvemos.');
    expect(issueReply(order(), issue({ solution: 'resend' }))).toContain('te reponemos 6 × Bolsa chica. Sale en 3 días o menos');
    expect(issueReply(order(), issue({ solution: 'refund' }))).toContain('te devolvemos MX$54 por 6 × Bolsa chica');
    expect(issueReply(order({ language: 'zh' }), issue({ solution: 'credit', code: null }))).toBe('关于订单 1222-7K3Q：货款 MX$54 从你的下一单里减掉。');
    const solved = order({ shipping: 300, issues: [issue({ solution: 'refund', solved_at: '2026-12-29T00:00:00Z' }), issue({ id: 'j', solution: 'refund' })] });
    expect(orderSum(solved)).toMatchObject({ total: 900, back: 54 });
    expect(commissionOf(solved)).toBe(10.92); // 2 % of 546: neither shipping nor what was given back
});
test('what the goods cost is only said when it is known of all of them', () => {
    const items = order().items.map(l => ({ ...l, cost: 5 }));
    expect(orderSum({ items, shipping: null }).cost).toBe(360);
    expect(orderSum({ items: [items[0], order().items[1]], shipping: null }).cost).toBeNull();
    expect(orderSum({ items: [items[0], { ...order().items[1], missing: true }], shipping: null }).cost).toBe(120);
});
test('distributors are paid every second Friday', () => {
    expect(['2026-12-24', '2027-01-08', '2027-01-09', '2027-01-22', '2027-01-23'].map(d => nextPayday(new Date(`${d}T15:00:00Z`)))).toEqual(['2027-01-08', '2027-01-08', '2027-01-22', '2027-01-22', '2027-02-05']);
});
test('the buying list of a warehouse: its own numbers, how many packs, what it costs', () => {
    const products = new Map([['M-0002', { code: 'M-0002', step: 12, note_zh: '仓库 1' } as WholesaleProduct]]);
    expect(buyingList(order({ items: without('M-0001') }), products)).toBe('采购单 1222-7K3Q\n1. 小号礼品袋：24 件（2 包）（M-0002，仓库 1）\n共 1 种，24 件');
    const items = [{ ...order().items[0], depot: '7', cost: 7.92, sku: 'KK-77' }, { ...order().items[1], depot: '11' }];
    const own = new Map([['M-0002', { code: 'M-0002', step: 12, supplier: '老王' } as WholesaleProduct]]);
    expect(buyingList(order({ items }), own, '7')).toBe('采购单 1222-7K3Q，仓库 7 老王\n1. KK-77  小号礼品袋：24 件（2 包），标价 MX$7.92，共 MX$190.08（M-0002）\n共 1 种，24 件，按标价合计 MX$190.08');
    expect(buyingList(order({ items }), own).split('\n\n')).toHaveLength(2);
});
test('a telephone number next to the name opens the right chat', () => {
    expect(phoneIn('Laura 55 1234 5678')).toBe('525512345678');
    expect(phoneIn('+52 (55) 1234-5678 Laura')).toBe('525512345678');
    expect(phoneIn('+1 305 555 0100')).toBe('13055550100');
    for (const none of ['', 'Laura', 'local 24', 'pedido 1222-7K3Q']) expect(phoneIn(none)).toBeNull();
});
