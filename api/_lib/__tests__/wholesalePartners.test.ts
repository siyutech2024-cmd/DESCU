import { db, resetDb } from './helpers/fakeSupabase';
import { closeWholesale, sql } from './helpers/wholesaleDb';

jest.mock('../db/supabase', () => ({ supabase: jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));

import { adminChangePartner, adminListPartners, adminPayPartner, joinPartners, myPartnership } from '../controllers/wholesalePartnerController';
import { adminUpdateWholesaleOrder, placeWholesaleOrder } from '../controllers/wholesaleOrderController';
import { PARTNER_CODE } from '../domain/wholesaleOrders';
import { errorMiddleware } from '../lib/http';

jest.setTimeout(60_000);
afterAll(closeWholesale);

const run = (handler: any, req: any = {}) => new Promise<{ status: number; body: any }>(resolve => {
    const res: any = { headersSent: false, code: 200, set() { return this; }, status(c: number) { this.code = c; return this; }, json(body: any) { resolve({ status: this.code, body }); return this; } };
    const full = { method: 'POST', path: '/x', originalUrl: '/x', query: {}, params: {}, body: {}, headers: {}, user: { id: '99999999-0000-4000-8000-000000000001' }, admin: { id: '99999999-0000-4000-8000-0000000000aa' }, ...req };
    handler(full, res, (err: unknown) => errorMiddleware(err, full, res, () => undefined));
});
const me = { name: 'Rosa', phone: '55 1234 5678', city: 'Puebla' };
let ids = 0;
/** The database gives every row its id and time. */
const table = (name: string) => { const rows: any[] = []; rows.push = (...added: any[]) => { for (const r of added) { r.id ??= `dddddddd-0000-4000-8000-${String(++ids).padStart(12, '0')}`; r.created_at ??= new Date().toISOString(); } return Array.prototype.push.apply(rows, added); }; return { [name]: rows }; };
beforeEach(() => resetDb({
    wholesale_products: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', code: 'M-0001', title_es: 'Bolsa', title_zh: '', tiers: [{ min: 12, price: 10 }], step: 12, in_stock: true, status: 'active' }],
    ...table('wholesale_orders'), ...table('wholesale_partners'), ...table('wholesale_payouts'),
}));
let n = 0;
const order = async (partner: string | null, pieces = 120) => { const number = `1224-A${['2', '3', '4', '5', '6', '7', '8', '9'][Math.floor(n / 8) % 8]}${['2', '3', '4', '5', '6', '7', '8', '9'][n++ % 8]}B`; await run(placeWholesaleOrder, { body: { number, list: `M-0001.${pieces}`, partner } }); return db.wholesale_orders.find(o => o.number === number)!; };
const change = (id: string, body: object) => run(adminUpdateWholesaleOrder, { params: { id }, body });

test('anybody with an account has a link at once, and always the same one', async () => {
    expect((await run(myPartnership)).body).toMatchObject({ partner: null, rate: 0.02 });
    const joined = await run(joinPartners, { body: me });
    expect(joined).toMatchObject({ status: 201, body: { partner: { ...me, status: 'active', rate: 0.02 }, orders: [], sums: { open: 0, earned: 0, paid: 0 } } });
    const { code } = joined.body.partner;
    expect(code).toMatch(PARTNER_CODE);
    expect((await run(joinPartners, { body: { ...me, city: 'Cholula' } })).body.partner).toMatchObject({ code, city: 'Cholula' });
    expect(db.wholesale_partners).toHaveLength(1);
    for (const bad of [{ ...me, phone: 'x' }, { ...me, name: '' }, {}]) expect((await run(joinPartners, { body: bad })).status).toBe(400);
});
test('two percent of the goods the customer kept, once they have them, and paid only once', async () => {
    const { code } = (await run(joinPartners, { body: me })).body.partner;
    const { id } = await order(code);
    await order(null);
    expect((await run(myPartnership)).body).toMatchObject({ orders: [{ stage: 'open', goods: 1200, commission: 24 }], sums: { open: 24, earned: 0 } });
    // What a distributor sees says nothing about the customer.
    await change(id, { customer: 'Laura 55 1234 5678', address: 'Calle 5', status: 'done', shipping: 300, invoice: true });
    const seen = (await run(myPartnership)).body;
    expect(seen).toMatchObject({ orders: [{ stage: 'earned', commission: 24 }], sums: { open: 0, earned: 24 } });
    expect(JSON.stringify(seen)).not.toMatch(/Laura|Calle|M-0001/);
    // Something is still being settled: not yet. Money given back is taken off.
    const issue = { id: 'i', code: 'M-0001', pieces: 10, kind: 'missing', solution: 'refund', amount: 100, note: '', at: '2026-12-28T10:00:00.000Z', solved_at: null as string | null };
    await change(id, { issues: [issue] });
    expect((await run(myPartnership)).body.sums).toMatchObject({ open: 24, earned: 0 });
    await change(id, { issues: [{ ...issue, solved_at: '2026-12-29T10:00:00.000Z' }] });
    expect((await run(myPartnership)).body.sums).toMatchObject({ open: 0, earned: 22 });

    const { partners } = (await run(adminListPartners)).body;
    expect(partners).toMatchObject([{ code, sums: { earned: 22 }, orders: [{ id, stage: 'earned', goods: 1100, commission: 22 }] }]);
    const pay = (body: object) => run(adminPayPartner, { params: { id: partners[0].id }, body });
    expect((await pay({ orders: [id], amount: 24 })).status).toBe(409); // not what the person saw
    expect(await pay({ orders: [id], amount: 22, note: 'folio 12' })).toMatchObject({ status: 201, body: { amount: 22 } });
    expect((await pay({ orders: [id], amount: 22 })).status).toBe(409);
    expect((await run(myPartnership)).body).toMatchObject({ orders: [{ stage: 'paid' }], sums: { open: 0, earned: 0, paid: 22 }, payouts: [{ amount: 22, orders: 1 }] });
});
test('a paused link brings no more commissions; what was earned stays', async () => {
    const { code } = (await run(joinPartners, { body: me })).body.partner, { id } = await order(code);
    await change(id, { status: 'done' });
    const partner = db.wholesale_partners[0].id;
    expect((await run(adminChangePartner, { params: { id: partner }, body: { status: 'paused' } })).status).toBe(200);
    expect((await order(code)).partner).toBeUndefined();
    expect((await run(myPartnership)).body.sums).toMatchObject({ earned: 24 });
    expect((await order('ZZZZZ')).partner).toBeUndefined();
    expect((await change(id, { partner: 'ZZZZZ' })).status).toBe(400);
});
test('a cancelled order earns nothing', async () => {
    const { code } = (await run(joinPartners, { body: me })).body.partner, { id } = await order(code);
    await change(id, { status: 'cancelled' });
    expect((await run(myPartnership)).body).toMatchObject({ orders: [{ stage: 'lost' }], sums: { open: 0, earned: 0 } });
    expect((await run(adminListPartners)).body.partners[0].orders).toEqual([]);
});
test('in the database a settlement is all or nothing', async () => {
    const order = async (number: string, partner: string, status: string) => (await sql(`insert into wholesale_orders (number, partner, status, items, total, history) values ('${number}', '${partner}', '${status}', '[]', 100, '[]') returning id`))[0].id as string;
    const [a, b, open] = [await order('1224-AAAA', 'ABCDE', 'done'), await order('1224-BBBB', 'ABCDE', 'done'), await order('1224-CCCC', 'ABCDE', 'shipped')];
    const pay = (...orders: string[]) => sql(`select wholesale_pay_partner('ABCDE', $1::uuid[], 4, '[{"number": "1224-AAAA"}]', 'folio', null) as id`, [orders]);
    await expect(pay(a, open)).rejects.toMatchObject({ code: '40001' });
    expect(await sql('select count(*)::int as n from wholesale_payouts')).toEqual([{ n: 0 }]);
    const [{ id }] = await pay(a, b);
    expect(await sql('select count(*)::int as n from wholesale_orders where payout = $1', [id])).toEqual([{ n: 2 }]);
    await expect(pay(a)).rejects.toMatchObject({ code: '40001' });
    expect(await sql('select partner, amount::int, note from wholesale_payouts')).toEqual([{ partner: 'ABCDE', amount: 4, note: 'folio' }]);
});
