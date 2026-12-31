import { db, postgres, resetDb } from './helpers/fakeSupabase';
import { closeWholesale } from './helpers/wholesaleDb';

jest.mock('../db/supabase', () => ({ supabase: jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));

import { adminDeleteWholesaleOrder, adminListWholesaleOrders, adminPlaceWholesaleOrder, adminUpdateWholesaleOrder, placeWholesaleOrder } from '../controllers/wholesaleOrderController';
import { ORDER_NUMBER, goodsTotal, newOrderNumber, readPasted, sums, type OrderLine } from '../domain/wholesaleOrders';
import { errorMiddleware } from '../lib/http';

jest.setTimeout(60_000);
afterAll(closeWholesale);

const run = (handler: any, req: any) => new Promise<{ status: number; body: any }>(resolve => {
    const res: any = { headersSent: false, code: 200, status(c: number) { this.code = c; return this; }, json(body: any) { resolve({ status: this.code, body }); return this; } };
    const full = { method: 'POST', path: '/x', originalUrl: '/x', query: {}, params: {}, body: {}, headers: {}, ...req };
    handler(full, res, (err: unknown) => errorMiddleware(err, full, res, () => undefined));
});
const bag = (n: number, over: object = {}) => ({
    id: `aaaaaaaa-0000-4000-8000-00000000000${n}`, code: `M-000${n}`, title_es: `Bolsa ${n}`, title_zh: `礼品袋 ${n}`, description_es: '', category: 'papeleria', shops: [], images: [],
    tiers: [{ min: 12, price: 9 }, { min: 48, price: 8 }], step: 12, box_units: 480, box_weight_kg: null, floor_price: 5, note_zh: 'interno', in_stock: true, status: 'active', ...over,
});
const order = (over: object = {}) => ({ number: '1222-7K3Q', list: 'M-0002.24_M-0001.48', shop: 'papeleria', city: 'Puebla', language: 'es', ...over });
const place = (over: object = {}) => run(placeWholesaleOrder, { body: order(over) });
const byNumber = (number: string) => db.wholesale_orders.find(o => o.number === number)!;

let ids = 0;
beforeEach(() => {
    postgres.strict = false;
    resetDb({ wholesale_products: [bag(1), bag(2), bag(3, { in_stock: false }), bag(4, { status: 'hidden' })], wholesale_orders: [] });
    // The database gives every row its id and time.
    const rows = db.wholesale_orders;
    rows.push = (...added: any[]) => { for (const r of added) { r.id ??= `bbbbbbbb-0000-4000-8000-${String(++ids).padStart(12, '0')}`; r.created_at ??= new Date().toISOString(); } return Array.prototype.push.apply(rows, added); };
});

describe('the number of an order', () => {
    it('says the day in Mexico and is hard to guess or misread', () => {
        const late = new Date('2026-12-23T02:41:00Z'); // still the 22nd in Mexico City
        const numbers = Array.from({ length: 200 }, () => newOrderNumber(late));
        for (const n of numbers) { expect(n).toMatch(ORDER_NUMBER); expect(n.startsWith('1222-')).toBe(true); expect(n.slice(5)).not.toMatch(/[IO01]/); }
        expect(new Set(numbers).size).toBeGreaterThan(195);
    });
});

describe('a customer sends a list', () => {
    it('is recorded at our prices, in the order the products were added', async () => {
        expect(await place()).toEqual({ status: 201, body: { number: '1222-7K3Q' } });
        expect(byNumber('1222-7K3Q')).toMatchObject({
            status: 'new', shop: 'papeleria', city: 'Puebla', total: 600, history: [{ status: 'new' }],
            items: [{ code: 'M-0002', title_zh: '礼品袋 2', pieces: 24, unit_price: 9, total: 216 }, { code: 'M-0001', pieces: 48, unit_price: 8, total: 384 }],
        });
        expect(JSON.stringify(byNumber('1222-7K3Q'))).not.toMatch(/interno|floor/);
    });
    it('keeps the number to answer the customer on; what is no telephone costs nobody the order', async () => {
        await place({ phone: '+52 1 222 123 4567' });
        expect(byNumber('1222-7K3Q').customer).toBe('222 123 4567');
        for (const [i, phone] of [undefined, null, '', 'mañana', 55, '5'.repeat(41)].entries()) {
            expect((await place({ number: `1222-AAA${'BCDEFG'[i]}`, phone })).status).toBe(201);
            expect(byNumber(`1222-AAA${'BCDEFG'[i]}`).customer ?? '').toBe('');
        }
    });
    it('leaves out what is sold out, hidden or unknown', async () => {
        await place({ list: 'M-0001.12_M-0003.12_M-0004.12_M-0099.12' });
        expect(byNumber('1222-7K3Q').items.map((l: OrderLine) => l.code)).toEqual(['M-0001']);
        expect((await place({ number: '1222-AAAA', list: 'M-0003.12' })).status).toBe(400);
        expect((await place({ number: '1222-AAAA', list: '' })).status).toBe(400);
    });
    it('is one order however often the button is pressed', async () => {
        await place();
        expect((await place()).status).toBe(201);
        expect(db.wholesale_orders).toHaveLength(1);
    });
    it('a changed list takes the place of the earlier one, unless somebody works on that already', async () => {
        await place();
        await place({ number: '1222-BBBB', list: 'M-0001.12', replaces: '1222-7K3Q' });
        expect(byNumber('1222-7K3Q')).toMatchObject({ status: 'replaced', replaced_by: '1222-BBBB' });
        byNumber('1222-BBBB').status = 'confirmed';
        await place({ number: '1222-CCCC', list: 'M-0001.24', replaces: '1222-BBBB' });
        expect(byNumber('1222-BBBB').status).toBe('confirmed');
        expect(byNumber('1222-CCCC').status).toBe('new');
    });
    it.each([{ number: 'x' }, { number: '1322-7K3Q' }, { number: '1222-7K3O' }, { shop: 'banco' }, { city: 'x'.repeat(61) }, { language: 'fr' }])('refuses %j', async bad => {
        expect((await place(bad)).status).toBe(400);
        expect(db.wholesale_orders).toHaveLength(0);
    });
    it('stops recording when far too many arrive at once', async () => {
        for (let i = 0; i < 60; i++) db.wholesale_orders.push({ number: `n${i}`, status: 'new', items: [] });
        expect((await place()).status).toBe(429);
    });
});

describe('the back office', () => {
    const update = (id: string, body: object) => run(adminUpdateWholesaleOrder, { method: 'PATCH', params: { id }, body });
    it('lists orders, and works on them step by step', async () => {
        await place();
        const { body } = await run(adminListWholesaleOrders, {});
        expect(body).toMatchObject({ ready: true, orders: [{ number: '1222-7K3Q' }] });
        const { id } = body.orders[0];
        const missing = (await update(id, { missing: ['M-0001'], shipping: 300, customer: ' Laura 55 1234 5678 ' })).body;
        expect(missing).toMatchObject({ shipping: 300, customer: 'Laura 55 1234 5678', total: 600, status: 'new' });
        expect(goodsTotal(missing.items)).toBe(216);
        expect(goodsTotal((await update(id, { missing: [] })).body.items)).toBe(600);
        const done = (await update(id, { status: 'confirmed' })).body;
        expect(done.history.map((h: any) => h.status)).toEqual(['new', 'confirmed']);
        expect((await update(id, { status: 'confirmed' })).body.history).toHaveLength(2);
        for (const bad of [{}, { status: 'replaced' }, { shipping: -1 }]) expect((await update(id, bad)).status).toBe(400);
        expect((await update('bbbbbbbb-0000-4000-8000-0000000000ff', { note: 'x' })).status).toBe(404);
    });
    it('from the first call to the doorstep: changed list, payments, parcels, days', async () => {
        await place();
        const { id } = byNumber('1222-7K3Q');
        const lines = [{ code: 'M-0002', pieces: 36, unit_price: 8.5 }, { code: 'm-0003', pieces: 12 }, { code: 'M-0001', pieces: 48, missing: true }];
        const { body } = await update(id, { lines, address: 'Calle 5 #3, 72000 Puebla', adjust: -10, invoice: true, shipping: 300 });
        // What is new on the list is looked up, also when it is sold out in the catalogue: the supplier said it is there.
        expect(body.items.map((l: OrderLine) => [l.code, l.pieces, l.unit_price, l.total, !!l.missing])).toEqual([['M-0002', 36, 8.5, 306, false], ['M-0003', 12, 9, 108, false], ['M-0001', 48, 8, 384, true]]);
        expect(body.total).toBe(798);
        expect(sums(body)).toMatchObject({ goods: 414, iva: 112.64, total: 816.64, due: 816.64 });
        const pay = (amount: number, n: string) => ({ id: n, amount, method: 'transfer', note: '', at: '2026-12-24T18:00:00.000Z' });
        const paid = (await update(id, { payments: [pay(500, 'a'), pay(316.64, 'b')], status: 'paid' })).body;
        expect(sums(paid).due).toBe(0);
        expect(paid.paid_at).toBeTruthy();
        const parcels = [{ depot: '', count: 2, carrier: 'Estafeta', tracking: 'E1, E2' }];
        const sent = (await update(id, { parcels, bought: { '': '2026-12-25T10:00:00.000Z' }, status: 'shipped' })).body;
        expect(sent).toMatchObject({ parcels, paid_at: paid.paid_at });
        expect(sent.shipped_at).toBeTruthy();
        const broken = { id: 'i', code: 'M-0002', pieces: 6, kind: 'broken', solution: 'refund', amount: 51, note: 'fotos', at: '2026-12-29T10:00:00.000Z', solved_at: null };
        expect((await update(id, { issues: [broken], status: 'done' })).body).toMatchObject({ issues: [broken], status: 'done' });
        // A step back forgets when it was reached, not what was paid.
        expect((await update(id, { status: 'paid' })).body).toMatchObject({ shipped_at: null, done_at: null, paid_at: paid.paid_at, payments: [{ id: 'a' }, { id: 'b' }] });
        for (const bad of [{ lines: [] }, { lines: [lines[0], lines[0]] }, { lines: [{ code: 'M-0099', pieces: 12 }] }, { payments: [pay(0, 'c')] }, { parcels: [{ depot: '', count: 0 }] }, { issues: [{ ...broken, kind: 'x' }] }]) expect((await update(id, bad)).status).toBe(400);
        // It has payments: it stays in the books.
        await update(id, { status: 'cancelled' });
        expect((await run(adminDeleteWholesaleOrder, { params: { id } })).status).toBe(400);
    });
    it('keeps what goods cost for itself, as it was that day', async () => {
        Object.assign(db.wholesale_products[1], { cost: 7.92, supplier_sku: 'KK-2', pack: 4 });
        await place();
        expect(byNumber('1222-7K3Q').items[0]).toMatchObject({ code: 'M-0002', cost: 7.92, sku: 'KK-2', pack: 4 });
        expect(JSON.stringify((await place({ number: '1222-DDDD' })).body)).not.toMatch(/7\.92|KK-2/);
    });
    it('two people at one order: the second one is told', async () => {
        await place();
        const { id } = byNumber('1222-7K3Q'), seen = (await update(id, { note: 'a' })).body.updated_at as string;
        await new Promise(done => setTimeout(done, 5));
        expect((await update(id, { note: 'b', seen })).status).toBe(200);
        expect((await update(id, { note: 'c', seen })).status).toBe(409);
        expect(byNumber('1222-7K3Q').note).toBe('b');
    });
    it('all open orders, the closed ones in pieces, and any of them by a word', async () => {
        for (let i = 0; i < 302; i++) db.wholesale_orders.push({ number: `0101-A${String(i).padStart(3, '0')}`, status: i < 301 ? 'done' : 'paid', customer: i === 7 ? 'Laura 55 1234 5678' : '', items: [], created_at: new Date(Date.UTC(2026, 0, 1) + i * 3_600_000).toISOString() });
        const { body } = await run(adminListWholesaleOrders, {});
        expect(body).toMatchObject({ ready: true, more: true });
        expect(body.orders).toHaveLength(301);
        expect(body.orders[0].status).toBe('paid');
        const older = (await run(adminListWholesaleOrders, { query: { before: body.orders[300].created_at } })).body;
        expect(older).toMatchObject({ more: false, orders: [{ number: '0101-A000' }] });
        expect((await run(adminListWholesaleOrders, { query: { count: 'new' } })).body).toEqual({ count: 0 });
    });
    it('records a list that came as a link, once', async () => {
        expect((await run(adminPlaceWholesaleOrder, { body: order() })).body).toMatchObject({ number: '1222-7K3Q', total: 600 });
        expect((await run(adminPlaceWholesaleOrder, { body: order() })).status).toBe(409);
    });
    it('deletes tests, not orders in progress', async () => {
        await place();
        const { id } = byNumber('1222-7K3Q');
        await update(id, { status: 'paid' });
        expect((await run(adminDeleteWholesaleOrder, { params: { id } })).status).toBe(400);
        await update(id, { status: 'cancelled' });
        expect((await run(adminDeleteWholesaleOrder, { params: { id } })).status).toBe(200);
        expect(db.wholesale_orders).toHaveLength(0);
    });
});

describe('what somebody pasted from WhatsApp', () => {
    const link = 'https://descu.ai/mayoreo?tienda=papeleria&lista=M-0441.24_M-0100.36';
    const list = 'M-0441.24_M-0100.36';
    it.each([
        ['the link', link], ['only the codes', list], ['a wrapped link', `https://l.wl.co/l?u=${encodeURIComponent(link)}&e=AT0abc`], ['wrapped twice', `https://x.y/?u=${encodeURIComponent(encodeURIComponent(link))}`],
        ['with tracking behind it', `${link}&fbclid=IwY2xjawROW_eEzgdw`],
        ['the message without its link', 'Hola, DESCU Mayoreo.\n• 24 × Bolsa grande · 30 × 39 × 12 cm (M-0441) a MX$15 = MX$360\n• 36 × Bolsa chica · 18 × 23 × 10 cm (M-0100) a MX$9 = MX$324\nTotal: MX$684'],
    ])('%s', (_what, text) => expect(readPasted(text).list).toBe(list));
    it('finds the number too', () => {
        expect(readPasted(`Pedido 1222-7K3Q\nVer la lista: ${link}`)).toEqual({ number: '1222-7K3Q', list });
        expect(readPasted('1222-7K3Q')).toEqual({ number: '1222-7K3Q', list: '' });
    });
    it('finds nothing where there is nothing', () => {
        for (const text of ['', 'hola', 'ROW_eEzgdwAAAAAZye4sO64pLx3q', '100% algodón', 'M-0441', '小号礼品袋', '+52 55 1222-7834']) expect(readPasted(text)).toEqual({ number: null, list: '' });
    });
});
