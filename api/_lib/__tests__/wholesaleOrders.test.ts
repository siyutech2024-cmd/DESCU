import { db, postgres, resetDb } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: jest.requireActual('./helpers/fakeSupabase').fakeSupabase }));

import { adminDeleteWholesaleOrder, adminListWholesaleOrders, adminPlaceWholesaleOrder, adminUpdateWholesaleOrder, placeWholesaleOrder } from '../controllers/wholesaleOrderController';
import { ORDER_NUMBER, goodsTotal, newOrderNumber, readPasted, type OrderLine } from '../domain/wholesaleOrders';
import { errorMiddleware } from '../lib/http';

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
