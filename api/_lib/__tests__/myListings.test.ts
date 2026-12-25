process.env.SUPABASE_URL = 'https://test.supabase.co';
import { db, postgres, resetDb, type Row } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));
jest.mock('../services/auditService', () => ({ reviewSoon: jest.fn() }));
const notices: any[] = [];
jest.mock('../services/notificationService', () => ({ notify: (n: any) => { notices.push(n); }, createNotifications: async (n: any[]) => { notices.push(...n); } }));
jest.mock('../services/orderNotificationService', () => ({ notifyOrderStatus: async () => undefined }));

import { bulkMine, listMine } from '../controllers/myListingsController';
import { updateOwnProduct } from '../controllers/productController';
import { batchUpdateProducts, updateAdminProduct } from '../controllers/adminProductController';
import { getAdminDisputes, resolveDispute } from '../controllers/adminDealsController';
import { isPausedBySeller, pausedNote } from '../domain/sellerPause';
import { withReason } from '../domain/reviewReasons';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ME = id(1), OTHER = id(2), ADMIN = id(3);
const run = (handler: any, req: object) => new Promise<any>((resolve, reject) => {
    const res: any = { json: resolve, status: () => res };
    handler({ user: { id: ME }, admin: { id: ADMIN, email: 'x' }, params: {}, query: {}, body: {}, ip: '', get: () => '', ...req }, res, reject);
});
const listing = (n: number, more: Row = {}): Row => ({ id: id(n), seller_id: ME, title: `Cosa ${n}`, price: 100, currency: 'MXN', images: ['a', 'b'], status: 'active', review_note: 'ok', delivery_type: 'meetup', deleted_at: null, created_at: `2026-12-0${n % 9 + 1}T00:00:00Z`, ...more });
const bulk = (action: string, ids: number[], more: object = {}) => run(bulkMine, { body: { ids: ids.map(id), action, ...more } });
beforeEach(() => {
    postgres.ids = true; notices.length = 0;
    resetDb({
        products: [listing(11), listing(12, { review_note: null }), listing(13, { status: 'inactive', review_note: pausedNote('ok') }), listing(14, { status: 'sold' }), listing(15, { seller_id: OTHER }), listing(16, { status: 'inactive', review_note: withReason('photos', '模糊') }), listing(17, { currency: 'USD', delivery_type: 'shipping' })],
        orders: [{ id: id(50), product_id: id(11), status: 'paid', payment_method: 'cash', closes_at: '2027-01-01T00:00:00Z' }], price_negotiations: [], admin_logs: [], disputes: [], order_timeline: [], users: [], conversations: [],
    });
});
afterAll(() => { postgres.ids = false; });

it('all listings of a seller, light, with what they need to know', async () => {
    const { listings } = await run(listMine, {});
    expect(listings).toHaveLength(6);
    const by = Object.fromEntries(listings.map((l: Row) => [l.id, l]));
    expect(by[id(13)]).toMatchObject({ paused: true, images: ['a'] });
    expect(by[id(16)]).toMatchObject({ reason: 'photos' });
    expect(by[id(16)].paused).toBeUndefined();
    expect(JSON.stringify(listings)).not.toContain('模糊');
});

describe('many at once', () => {
    it('pauses what is on sale and brings it back as it was', async () => {
        const r = await bulk('pause', [11, 12, 13, 14, 15]);
        expect(r.done.sort()).toEqual([id(11), id(12)]);
        expect(r.skipped).toEqual([{ id: id(13), why: 'status' }, { id: id(14), why: 'status' }]);
        expect(db.products.filter(isPausedBySeller).map(p => p.id)).toEqual([id(11), id(12), id(13)]);
        expect(db.products[4].status).toBe('active');
        // The first one has an order in progress.
        const back = await bulk('resume', [11, 12, 13, 16]);
        expect(back.skipped).toEqual([{ id: id(11), why: 'order' }, { id: id(16), why: 'status' }]);
        expect(db.products.slice(1, 3).map(p => [p.status, p.review_note])).toEqual([['active', null], ['active', 'ok']]);
    });
    it('turns shipping on, with the size, only where it can be paid online', async () => {
        const r = await bulk('ship', [11, 12, 17], { parcel: 's' });
        expect(r).toMatchObject({ done: [id(11), id(12)], skipped: [{ id: id(17), why: 'currency' }] });
        expect(db.products.map(p => p.delivery_type)).toEqual(['both', 'both', 'meetup', 'meetup', 'meetup', 'meetup', 'shipping']);
        expect(db.products[0]).toMatchObject({ parcel: 's', no_shipping_at: null });
        await bulk('meet', [11]);
        expect(db.products[0].delivery_type).toBe('meetup');
    });
    it('deletes, except what somebody is buying', async () => {
        expect(await bulk('delete', [11, 12, 15])).toMatchObject({ done: [id(12)], skipped: [{ id: id(11), why: 'order' }] });
        expect(db.products.map(p => !!p.deleted_at)).toEqual([false, true, false, false, false, false, false]);
    });
});

it('an order that nobody paid does not lock the listing', async () => {
    Object.assign(db.orders[0], { status: 'pending_payment', payment_method: 'online' });
    const { product } = await run(updateOwnProduct, { params: { id: id(11) }, body: { delivery_type: 'both', parcel: 'l' } });
    expect(product).toMatchObject({ delivery_type: 'both', parcel: 'l' });
});

describe('what support does to a listing is told to its seller', () => {
    it('with the reason, in words that help', async () => {
        db.products[0].status = 'pending_review';
        await run(updateAdminProduct, { params: { id: id(11) }, body: { status: 'inactive', review_note: withReason('contact', '电话') } });
        expect(notices).toEqual([expect.objectContaining({ userId: ME, type: 'listing_review', productId: id(11), data: { result: 'flagged', reason: 'contact', productTitle: 'Cosa 11' } })]);
    });
    it('many in one sentence, and nothing about what was not on sale', async () => {
        db.products.push(...[21, 22, 23].map(n => listing(n)));
        await run(batchUpdateProducts, { body: { product_ids: [11, 12, 13, 14, 21, 22, 23].map(id), action: 'deactivate' } });
        expect(notices).toEqual([expect.objectContaining({ userId: ME, data: { result: 'delisted', reason: null, count: 5 } })]);
    });
});

describe('a dispute', () => {
    const order = { id: id(60), product_id: id(14), buyer_id: OTHER, seller_id: ME, status: 'disputed', total_amount: 100, currency: 'MXN' };
    it('comes with the order, the people, their chat and every step', async () => {
        db.disputes.push({ id: id(70), order_id: id(60), status: 'open', reason: 'damaged', photos: [], order: { ...order } });
        db.orders.push(order);
        db.users.push({ id: ME, name: 'Linda', email: 'l@x.mx' }, { id: OTHER, name: 'Ana', email: 'a@x.mx' });
        db.conversations.push({ id: id(80), product_id: id(14), user1_id: OTHER, user2_id: ME });
        db.order_timeline.push({ id: id(90), order_id: id(60), event_type: 'shipped', description: 'x', created_at: '2026-12-20' });
        const { disputes } = await run(getAdminDisputes, { query: { status: 'open' } });
        expect(disputes[0]).toMatchObject({ reason: 'damaged', order: { buyer: { name: 'Ana' }, seller: { name: 'Linda' }, product: { title: 'Cosa 14' }, conversationId: id(80) }, steps: [{ event_type: 'shipped' }] });
    });
    it('about cash is only closed: no money is moved', async () => {
        const row = { ...order, payment_method: 'cash' };
        db.orders.push(row);
        db.disputes.push({ id: id(70), order_id: id(60), status: 'open', reason: 'x', order: { ...row } });
        expect(await run(resolveDispute, { body: { disputeId: id(70), action: 'refund' } })).toMatchObject({ success: true, paidBack: null });
        expect(db.orders[1]).toMatchObject({ status: 'refunded', closed_reason: 'admin' });
        expect(db.disputes[0].status).toBe('resolved_refund');
    });
});
