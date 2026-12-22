process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import { db, resetDb } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));

import { decideUserReport, listUserReports } from '../controllers/moderationController';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ana, luis, admin] = [id(1), id(2), id(3)];

const run = (handler: any, over: Record<string, unknown> = {}) => new Promise<{ code: number; body: any }>((resolve, reject) => {
    const res: any = { code: 200, status(c: number) { this.code = c; return this; }, json(body: any) { resolve({ code: this.code, body }); } };
    handler({ query: {}, params: {}, body: {}, headers: {}, admin: { id: admin, email: 'a@descu.ai', role: 'super_admin' }, ...over }, res, (e: any) => (e?.status ? resolve({ code: e.status, body: { error: e.message } }) : reject(e)));
});

beforeEach(() => resetDb({
    users: [{ id: ana, name: 'Ana', email: 'ana@x.mx' }, { id: luis, name: 'Luis', email: 'luis@x.mx' }],
    products: [{ id: id(10), title: 'Bike', title_es: 'Bici', images: ['b.jpg'], status: 'active', seller_id: luis, reported_count: 2 }],
    conversations: [{ id: id(20), user1_id: ana, user2_id: luis, product_id: id(10) }],
    reports: [
        { id: id(30), reporter_id: ana, target_type: 'product', target_id: id(10), reason: 'scam', description: 'No existe', status: 'open', created_at: '2026-12-01' },
        { id: id(31), reporter_id: ana, target_type: 'user', target_id: luis, reason: 'harassment', status: 'open', created_at: '2026-12-02' },
        { id: id(32), reporter_id: luis, target_type: 'conversation', target_id: id(20), reason: 'other', status: 'resolved', created_at: '2026-12-03' },
    ],
    admin_logs: [],
}));

describe('user reports in the back office', () => {
    it('lists open reports with who and what they are about', async () => {
        const { body } = await run(listUserReports);
        expect(body.reports.map((r: any) => r.id)).toEqual([id(31), id(30)]);
        expect(body.reports[0]).toMatchObject({ reason: 'harassment', reporter: { name: 'Ana' }, reported: { name: 'Luis' }, product: null });
        expect(body.reports[1]).toMatchObject({ description: 'No existe', reported: { name: 'Luis' }, product: { title: 'Bici', image: 'b.jpg', times: 2 } });
    });
    it('finds the other person of a reported chat', async () => {
        const { body } = await run(listUserReports, { query: { status: 'closed' } });
        expect(body.reports).toHaveLength(1);
        expect(body.reports[0]).toMatchObject({ reporter: { name: 'Luis' }, reported: { name: 'Ana' } });
    });
    it('closes and reopens a report and writes it down', async () => {
        expect((await run(decideUserReport, { params: { id: id(30) }, body: { status: 'resolved', note: 'Retirado' } })).code).toBe(200);
        expect(db.reports[0]).toMatchObject({ status: 'resolved', resolved_by: admin, admin_notes: 'Retirado' });
        expect(db.admin_logs).toHaveLength(1);
        await run(decideUserReport, { params: { id: id(30) }, body: { status: 'open' } });
        expect(db.reports[0]).toMatchObject({ status: 'open', resolved_by: null, resolved_at: null });
        expect((await run(decideUserReport, { params: { id: id(99) }, body: { status: 'open' } })).code).toBe(404);
        expect((await run(decideUserReport, { params: { id: id(30) }, body: { status: 'deleted' } })).code).toBe(400);
    });
});
