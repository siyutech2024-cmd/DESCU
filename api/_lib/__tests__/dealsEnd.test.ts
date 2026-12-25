process.env.SUPABASE_URL = 'https://test.supabase.co';
import { db, postgres, resetDb, type Row } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));

/** A Stripe that remembers what it was asked and can be told to refuse. */
const stripe = { intents: {} as Record<string, any>, refunds: [] as any[], transfers: [] as any[], refuse: '', /** How a refund is getting on. */ refund: {} as Row };
jest.mock('../lib/stripe', () => ({
    getStripe: () => ({
        paymentIntents: {
            create: async (what: any, how: any) => {
                const id = `pi_${Object.keys(stripe.intents).length + 1}`;
                return (stripe.intents[id] = { id, status: 'requires_payment_method', client_secret: `${id}_secret`, key: how.idempotencyKey, ...what });
            },
            retrieve: async (id: string) => stripe.intents[id] ?? { id, status: 'canceled', metadata: {} },
            cancel: async (id: string) => {
                if (stripe.intents[id]?.status === 'succeeded') throw new Error('You cannot cancel this PaymentIntent because it has a status of succeeded.');
                return (stripe.intents[id] = { ...stripe.intents[id], id, status: 'canceled' });
            },
        },
        refunds: {
            create: async (what: any, how: any) => {
                stripe.refunds.push({ ...what, key: how.idempotencyKey });
                if (stripe.refuse) throw Object.assign(new Error(stripe.refuse), stripe.refuse.includes('already') ? { code: 'charge_already_refunded' } : {});
                return { id: `re_${stripe.refunds.length}`, ...stripe.refund };
            },
            retrieve: async (id: string) => ({ id, ...stripe.refund }),
            list: async () => ({ data: [{ id: 're_failed', status: 'failed' }, { id: 're_before' }] }),
        },
        transfers: { create: async (what: any) => { stripe.transfers.push(what); return { id: 'tr_1' }; } },
    }),
}));
const told: { order: string; event: string; extra: Row; by: string | null }[] = [];
jest.mock('../services/orderNotificationService', () => ({
    notifyOrderStatus: async (order: string, event: string, extra: Row, by: string | null) => { told.push({ order, event, extra, by }); },
    chatOf: async () => 'chat-1',
}));
const notices: any[] = [];
jest.mock('../services/notificationService', () => ({ notify: (n: any) => { notices.push(n); }, createNotifications: async (n: any[]) => { notices.push(...n); } }));

import { runDeadlines } from '../services/deadlineService';
import { recheckRefunds, retryRefunds, refundOrder, returnLatePayment } from '../services/refundService';
import { autoCompleteOrders } from '../services/autoCompleteService';
import { answerCancel, askMoreTime, cancelOrder, confirmOrderByParty, createOrder } from '../controllers/orderController';
import { createDispute, getUserOrders, markOrderAsShipped } from '../controllers/paymentController';
import { confirmPayment, createPaymentIntent } from '../controllers/stripeController';
import { updateOwnProductStatus } from '../controllers/productController';
import { isPausedBySeller } from '../domain/sellerPause';
import { setShippingPrices, FIRST_PRICES } from '../domain/shippingPrices';
import { CreateOrderSchema } from '../schemas/orders';

const DAY = 86_400_000;
const P = '10000000-0000-4000-8000-000000000001', O = '20000000-0000-4000-8000-000000000001', O2 = '20000000-0000-4000-8000-000000000002';
const BUYER = '30000000-0000-4000-8000-000000000001', SELLER = '30000000-0000-4000-8000-000000000002', OTHER = '30000000-0000-4000-8000-000000000003';
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const order = (o: Row = {}): Row => ({
    id: O, product_id: P, buyer_id: BUYER, seller_id: SELLER, status: 'paid', order_type: 'shipping', payment_method: 'online', payment_captured: true, escrow_status: 'none',
    product_amount: 450, shipping_fee: 50, platform_fee: 22.5, seller_fee: 27.5, total_amount: 522.5, currency: 'MXN', stripe_payment_intent_id: 'pi_a', created_at: ago(6), updated_at: ago(6), paid_at: ago(6), closes_at: ago(0.1), more_time: 0, ...o,
});
const start = (orders: Row[], product: Row = { status: 'sold' }) => {
    resetDb({
        orders, order_timeline: [], disputes: [], price_negotiations: [], sellers: [], users: [], system_settings: [],
        products: [{ id: P, seller_id: SELLER, title: 'Lentes', price: 450, currency: 'MXN', delivery_type: 'both', deleted_at: null, review_note: 'ok', ...product }],
    });
    Object.assign(stripe, { intents: { pi_a: { id: 'pi_a', status: 'succeeded', amount_received: 52250, currency: 'mxn', metadata: { order_id: O } } }, refunds: [], transfers: [], refuse: '', refund: {} });
    told.length = 0; notices.length = 0;
};
const settle = () => new Promise(done => setTimeout(done, 5));
const call = async (handler: any, user: string, body: object = {}, params: object = { id: O }, query: object = {}) => {
    let code = 200;
    const answer = await new Promise<any>((resolve, reject) => {
        const res: any = { json: resolve, status: (c: number) => { code = c; return res; } };
        handler({ user: { id: user }, body, params, query, headers: { authorization: 'Bearer x' }, method: 'POST' }, res, reject);
    });
    await settle();
    return { code, body: answer };
};
beforeEach(() => { postgres.ids = true; setShippingPrices(FIRST_PRICES); });
afterAll(() => { postgres.ids = false; });

describe('what happens when nobody does anything', () => {
    it('an unpaid order is closed, and a card check that is still open cannot charge for it', async () => {
        start([order({ status: 'pending_payment', payment_captured: null, paid_at: null })], { status: 'active' });
        stripe.intents.pi_a.status = 'requires_action';
        expect((await runDeadlines()).ended).toEqual({ unpaid: 1 });
        await settle();
        expect(db.orders[0]).toMatchObject({ status: 'cancelled', closed_reason: 'unpaid', closes_at: null });
        expect(stripe.intents.pi_a.status).toBe('canceled');
        expect(db.products[0].status).toBe('active');
        expect(told).toEqual([{ order: O, event: 'cancelled', extra: { reason: 'unpaid' }, by: null }]);
    });
    it('money that arrived a moment before the order was closed goes back', async () => {
        start([order({ status: 'pending_payment', payment_captured: null, paid_at: null })], { status: 'active' });
        await runDeadlines();
        expect(db.orders[0]).toMatchObject({ status: 'cancelled', refund_id: 're_1' });
        expect(stripe.refunds).toEqual([expect.objectContaining({ payment_intent: 'pi_a' })]);
    });
    it('a parcel that never left: everything back, and the listing waits until the seller can send it', async () => {
        start([order()]);
        expect((await runDeadlines()).ended).toEqual({ not_shipped: 1 });
        await settle();
        expect(db.orders[0]).toMatchObject({ status: 'refunded', escrow_status: 'refunded', closed_reason: 'not_shipped', refund_id: 're_1', closes_at: null });
        expect(stripe.refunds).toEqual([{ payment_intent: 'pi_a', metadata: { order_id: O }, key: `order_refund_${O}_0` }]);
        expect(isPausedBySeller(db.products[0])).toBe(true);
        expect(told).toEqual([{ order: O, event: 'refunded', extra: { reason: 'not_shipped' }, by: null }]);
        expect((await runDeadlines()).ended).toEqual({});
        expect(stripe.refunds).toHaveLength(1);
    });
    it('a parcel nobody complains about: the seller gets the money', async () => {
        start([order({ status: 'shipped' })]);
        expect((await runDeadlines()).ended).toEqual({ release: 1 });
        expect(db.orders[0]).toMatchObject({ status: 'completed_pending_payout', escrow_status: 'pending_release', closes_at: null });
        expect(stripe.refunds).toEqual([]);
    });
    it('a deal in cash that nobody confirmed is closed; one that the seller confirmed is done', async () => {
        const cash = { payment_method: 'cash', order_type: 'meetup', payment_captured: null, stripe_payment_intent_id: null, status: 'meetup_arranged', meetup_time: ago(8) };
        start([order(cash)], { status: 'active' });
        expect((await runDeadlines()).ended).toEqual({ no_meetup: 1 });
        expect(db.orders[0]).toMatchObject({ status: 'cancelled', closed_reason: 'no_meetup' });
        expect(db.products[0].status).toBe('active');
        start([order({ ...cash, seller_confirmed_at: ago(8) })], { status: 'active' });
        expect((await runDeadlines()).ended).toEqual({ release: 1 });
        expect([db.orders[0].status, db.products[0].status]).toEqual(['completed', 'sold']);
    });
    it('paid online, and nobody says whether they met: a person decides, the money stays', async () => {
        start([order({ order_type: 'meetup', status: 'meetup_arranged', meetup_time: ago(8), seller_confirmed_at: ago(8) })]);
        expect((await runDeadlines()).ended).toEqual({ to_support: 1 });
        expect(db.orders[0]).toMatchObject({ status: 'disputed', closes_at: null });
        expect(db.disputes).toEqual([expect.objectContaining({ order_id: O, status: 'open', reason: 'no_confirmation', created_by: null })]);
        expect([stripe.refunds, stripe.transfers]).toEqual([[], []]);
    });
    it('orders from before there was an end are left alone, whatever their age', async () => {
        const old = ['pending_payment', 'paid', 'meetup_arranged', 'shipped'].map((status, i) => order({ id: `old-${i}`, status, closes_at: null, created_at: ago(300), updated_at: ago(300) }));
        start(old.map(o => ({ ...o })));
        expect(await runDeadlines()).toEqual({ ended: {}, reminded: 0, offers: 0, accounts: 0, errors: 0 });
        expect(db.orders).toEqual(old);
    });
    it('one order that fails does not hold up the others', async () => {
        start([order({ status: 'unheard_of' }), order({ id: O2 })]);
        expect((await runDeadlines()).ended).toEqual({ not_shipped: 1 });
    });
    it('reminds once for each step', async () => {
        start([order({ closes_at: ago(-2.5) }), order({ id: O2, closes_at: ago(-4.5) })]);
        expect(await runDeadlines()).toMatchObject({ reminded: 1, ended: {} });
        expect(await runDeadlines()).toMatchObject({ reminded: 0 });
        await settle();
        expect(told).toEqual([{ order: O, event: 'ship_reminder', extra: {}, by: null }]);
    });
    it('asks once more for an account when a sale is done and there is nowhere to send the money', async () => {
        const done = { status: 'completed_pending_payout', completed_at: ago(3), closes_at: null };
        start([order(done), order({ id: O2, seller_id: OTHER, ...done })]);
        db.sellers.push({ user_id: OTHER, bank_clabe: '1' });
        expect((await runDeadlines()).accounts).toBe(1);
        expect((await runDeadlines()).accounts).toBe(0);
        await settle();
        expect(told).toEqual([expect.objectContaining({ order: O, event: 'account_reminder' })]);
    });
    it('offers end after three days and whoever waited hears of it; older ones have no end', async () => {
        start([]);
        const offer = { product_id: P, buyer_id: BUYER, seller_id: SELLER, conversation_id: 'c', offered_price: 300, status: 'pending', expired_at: null };
        db.price_negotiations.push({ id: 'n1', ...offer, expires_at: ago(0.1) }, { id: 'n2', ...offer, status: 'countered', counter_price: 400, expires_at: ago(0.1) }, { id: 'n3', ...offer, expires_at: null }, { id: 'n4', ...offer, expires_at: ago(-1) });
        expect((await runDeadlines()).offers).toBe(2);
        expect(db.price_negotiations.map(n => !!n.expired_at)).toEqual([true, true, false, false]);
        expect(notices.map(n => [n.userId, n.data.event, n.data.price])).toEqual([[BUYER, 'expired', 300], [SELLER, 'expired', 400]]);
        expect((await runDeadlines()).offers).toBe(0);
    });
});

describe('giving money back', () => {
    it('is tried again until it is through, with a new key after each refusal', async () => {
        start([order()]);
        stripe.refuse = 'Insufficient funds in Stripe account';
        expect(await refundOrder(db.orders[0] as any, { actorId: BUYER, because: 'buyer', listing: 'sale' })).toEqual({ ok: true, paidBack: false });
        expect(db.orders[0]).toMatchObject({ status: 'refunded', escrow_status: 'refund_pending', refund_error: 'Insufficient funds in Stripe account' });
        expect(await retryRefunds()).toEqual({ tried: 0, sent: 0 });
        db.orders[0].updated_at = ago(1);
        stripe.refuse = '';
        expect(await retryRefunds()).toEqual({ tried: 1, sent: 1 });
        expect(db.orders[0]).toMatchObject({ escrow_status: 'refunded', refund_id: 're_2', refund_error: null });
        expect(stripe.refunds.map(r => r.key)).toEqual([`order_refund_${O}_0`, `order_refund_${O}_1`]);
    });
    it('waits with the order while Stripe has too little money, and is asked for only once', async () => {
        start([order()]);
        stripe.refund = { status: 'pending', pending_reason: 'insufficient_funds' };
        expect(await refundOrder(db.orders[0] as any, { actorId: BUYER, because: 'buyer', listing: 'sale' })).toEqual({ ok: true, paidBack: false });
        expect(db.orders[0]).toMatchObject({ status: 'refunded', escrow_status: 'refund_pending', refund_id: 're_1', refund_error: 'insufficient_funds' });
        db.orders[0].updated_at = ago(1);
        expect(await retryRefunds()).toEqual({ tried: 1, sent: 0 });
        db.orders[0].updated_at = ago(1);
        stripe.refund = { status: 'succeeded' };
        expect(await retryRefunds()).toEqual({ tried: 1, sent: 1 });
        expect(db.orders[0]).toMatchObject({ escrow_status: 'refunded', refund_id: 're_1', refund_error: null });
        expect(stripe.refunds).toHaveLength(1);
        expect(db.order_timeline.filter(t => t.event_type === 'refund_held')).toHaveLength(1);
        // Being on its way to the bank is not the same as being held back.
        start([order()]);
        stripe.refund = { status: 'pending', pending_reason: 'processing' };
        expect(await refundOrder(db.orders[0] as any, { actorId: BUYER, because: 'buyer', listing: 'sale' })).toEqual({ ok: true, paidBack: true });
    });
    it('the buyer of a closed order hears of the money when it is really on its way', async () => {
        start([order({ status: 'cancelled', payment_captured: null })]);
        stripe.refund = { status: 'pending', pending_reason: 'insufficient_funds' };
        expect(await returnLatePayment(O, 'pi_a', 52250)).toBe(true);
        await settle();
        expect([db.orders[0].refund_error, told.length]).toEqual(['insufficient_funds', 0]);
        db.orders[0].updated_at = ago(1);
        stripe.refund = { status: 'succeeded' };
        expect(await retryRefunds()).toEqual({ tried: 1, sent: 1 });
        await settle();
        expect(told).toEqual([expect.objectContaining({ event: 'refunded', extra: expect.objectContaining({ reason: 'late' }) })]);
        expect(stripe.refunds).toHaveLength(1);
    });
    it('one that the bank sends back later comes on the list again and is tried anew', async () => {
        start([order()]);
        await refundOrder(db.orders[0] as any, { actorId: BUYER, because: 'buyer', listing: 'sale' });
        const nine = new Date(); nine.setUTCHours(9, 30, 0, 0);
        const morning = nine.getTime() + (nine.getTime() < Date.now() ? DAY : 0);
        expect(await recheckRefunds(morning)).toEqual({ checked: 1, bounced: 0 });
        stripe.refund = { status: 'failed', failure_reason: 'expired_or_canceled_card' };
        expect(await recheckRefunds(morning + 3 * 3_600_000)).toEqual({ checked: 0, bounced: 0 });
        expect(await recheckRefunds(morning)).toEqual({ checked: 1, bounced: 1 });
        expect(db.orders[0]).toMatchObject({ escrow_status: 'refund_pending', refund_error: 'The bank did not take it back: expired_or_canceled_card' });
        expect(await recheckRefunds(morning)).toEqual({ checked: 0, bounced: 0 });
        db.orders[0].updated_at = ago(1);
        expect(await retryRefunds()).toEqual({ tried: 1, sent: 0 });
        expect(stripe.refunds.map(r => r.key)).toEqual([`order_refund_${O}_0`, `order_refund_${O}_1`]);
    });
    it('counts as done when Stripe says that it was given back before', async () => {
        start([order()]);
        stripe.refuse = 'Charge has already been refunded';
        expect(await refundOrder(db.orders[0] as any, { actorId: null, because: 'not_shipped', listing: 'pause' })).toEqual({ ok: true, paidBack: true });
        expect(db.orders[0].refund_id).toBe('re_before');
    });
    it('does not happen while the same order is being paid out, for cash, or twice', async () => {
        start([order({ confirmed_at: new Date().toISOString() })]);
        const how = { actorId: BUYER, because: 'buyer' as const, listing: 'sale' as const };
        expect(await refundOrder(db.orders[0] as any, how)).toMatchObject({ ok: false, code: 409 });
        start([order({ payment_method: 'cash', payment_captured: null })]);
        expect(await refundOrder(db.orders[0] as any, how)).toMatchObject({ ok: false, code: 400 });
        start([order()]);
        const before = { ...db.orders[0] } as any;
        const both = await Promise.all([refundOrder(before, how), refundOrder(before, how)]);
        expect(both.filter(r => r.ok)).toHaveLength(1);
        expect(stripe.refunds).toHaveLength(1);
        expect(db.products[0].status).toBe('active');
    });
});

describe('cancelling', () => {
    it('a buyer whose parcel has not left gets everything back at once', async () => {
        start([order({ closes_at: ago(-3) })]);
        expect((await call(cancelOrder, BUYER)).body).toMatchObject({ success: true, way: 'refund', order: { status: 'refunded', closed_reason: 'buyer' } });
        expect(db.products[0].status).toBe('active');
        expect(told).toEqual([{ order: O, event: 'refunded', extra: { reason: 'buyer' }, by: BUYER }]);
        await expect(call(cancelOrder, BUYER)).rejects.toMatchObject({ status: 400 });
    });
    it('a seller who cannot deliver says whether it goes back on sale', async () => {
        start([order({ closes_at: ago(-3) })]);
        await call(cancelOrder, SELLER, { relist: false });
        expect([db.orders[0].closed_reason, db.products[0].status]).toEqual(['seller', 'sold']);
        start([order({ closes_at: ago(-3) })]);
        await call(cancelOrder, SELLER, { relist: true });
        expect(db.products[0].status).toBe('active');
    });
    it('for a deal in person that was paid online the seller is asked first, and has two days', async () => {
        start([order({ order_type: 'meetup', closes_at: ago(-10) })]);
        const { body } = await call(cancelOrder, BUYER);
        expect(body).toMatchObject({ way: 'ask', order: { status: 'paid' } });
        expect(Math.floor((Date.parse(db.orders[0].closes_at) - Date.now()) / DAY)).toBe(2);
        expect(stripe.refunds).toEqual([]);
        await expect(call(cancelOrder, BUYER)).rejects.toMatchObject({ status: 400 });
        await expect(call(answerCancel, BUYER, { handedOver: false })).rejects.toMatchObject({ status: 403 });
        await call(answerCancel, SELLER, { handedOver: false });
        expect(db.orders[0]).toMatchObject({ status: 'refunded', closed_reason: 'buyer' });
        expect(told.map(t => t.event)).toEqual(['cancel_asked', 'refunded']);
    });
    it('when the seller says that it was handed over, support decides', async () => {
        for (const answer of [() => call(answerCancel, SELLER, { handedOver: true }), () => call(confirmOrderByParty, SELLER)]) {
            start([order({ order_type: 'meetup', closes_at: ago(-10) })]);
            await call(cancelOrder, BUYER);
            await answer();
            expect(db.orders[0].status).toBe('disputed');
            expect(db.disputes[0]).toMatchObject({ reason: 'handed_over', created_by: SELLER });
            expect(stripe.refunds).toEqual([]);
        }
    });
    it('without an answer the money goes back by itself', async () => {
        start([order({ order_type: 'meetup', closes_at: ago(-10) })]);
        await call(cancelOrder, BUYER);
        db.orders[0].closes_at = ago(0.01);
        expect((await runDeadlines()).ended).toEqual({ cancel_unanswered: 1 });
        expect([db.orders[0].status, db.products[0].status]).toEqual(['refunded', 'active']);
    });
    it('the buyer can take it back by confirming that they have it', async () => {
        start([order({ order_type: 'meetup', closes_at: ago(-10) })]);
        await call(cancelOrder, BUYER);
        await call(confirmOrderByParty, BUYER);
        expect(db.orders[0]).toMatchObject({ status: 'paid', cancel_asked_at: null, buyer_confirmed_at: expect.any(String) });
        db.orders[0].buyer_confirmed_at = ago(3);
        expect((await autoCompleteOrders()).oneSidedCompleted).toEqual([O]);
        expect(db.orders[0].status).toBe('completed_pending_payout');
    });
    it('what is on its way cannot be cancelled, and an unpaid order is no news for the seller', async () => {
        start([order({ status: 'shipped' })]);
        await expect(call(cancelOrder, BUYER)).rejects.toMatchObject({ status: 400 });
        start([order({ status: 'pending_payment', payment_captured: null, stripe_payment_intent_id: null })], { status: 'active' });
        await call(cancelOrder, BUYER);
        expect([db.orders[0].status, told]).toEqual(['cancelled', []]);
    });
});

describe('buying', () => {
    const home = (street: string) => ({ recipient_name: 'Laura Pérez', phone_number: '5512345678', street_address: street, city: 'Ciudad de México', state: 'CDMX', zip_code: '03100', country: 'MX' });
    const buy = (body: object, who = BUYER) => call(createOrder, who, { productId: P, orderType: 'shipping', paymentMethod: 'online', shippingAddress: home('Uno 1'), ...body });
    it('one order for each person and thing: it goes on, or another takes its place', async () => {
        start([], { status: 'active' });
        const first = (await buy({ expectedTotal: 522.5 })).body;
        expect(first).toMatchObject({ existing: false, requiresPayment: true, conversationId: null, order: { total_amount: 522.5, status: 'pending_payment' } });
        const again = (await buy({ shippingAddress: home('Dos 2') })).body;
        expect(again).toMatchObject({ existing: true, order: { id: first.order.id, shipping_address: { street_address: 'Dos 2' } } });
        const cash = (await buy({ orderType: 'meetup', paymentMethod: 'cash' })).body;
        expect(cash).toMatchObject({ existing: false, requiresPayment: false, conversationId: 'chat-1' });
        expect(db.orders.map(o => [o.status, o.closed_reason ?? null])).toEqual([['cancelled', 'replaced'], ['paid', null]]);
        // Agreed already: that one is opened, whatever is asked for now.
        expect((await buy({})).body).toMatchObject({ existing: true, order: { id: cash.order.id }, requiresPayment: false });
        expect(db.orders).toHaveLength(2);
        expect(told.map(t => t.event)).toEqual(['created']);
        expect((await buy({}, OTHER)).body.existing).toBe(false);
    });
    it('a parcel needs a whole address in Mexico', () => {
        const ok = (shippingAddress?: object) => CreateOrderSchema.safeParse({ productId: P, orderType: 'shipping', paymentMethod: 'online', shippingAddress });
        expect(ok(home('Uno 1')).success).toBe(true);
        expect(ok({ ...home('Uno 1'), country: undefined }).success).toBe(true);
        expect([ok(), ok({}), ok({ ...home('Uno 1'), zip_code: ' ' })].map(r => r.success)).toEqual([false, false, false]);
        expect(ok({ ...home('Uno 1'), country: 'US' }).error?.issues[0].message).toBe('Shipping works within Mexico only');
    });
    it('the parcel costs what its size costs, and a price that changed is said', async () => {
        start([], { status: 'active', parcel: 'l' });
        db.system_settings.push({ setting_key: 'shipping_fee_s', setting_value: '80' }, { setting_key: 'shipping_fee_l', setting_value: '290' });
        await expect(buy({ expectedTotal: 522.5 })).rejects.toMatchObject({ status: 409 });
        expect((await buy({ expectedTotal: 762.5 })).body.order).toMatchObject({ shipping_fee: 290, total_amount: 762.5 });
    });
    it('a card cannot be charged less than ten pesos', async () => {
        start([], { status: 'active', price: 9 });
        await expect(buy({ orderType: 'meetup' })).rejects.toMatchObject({ status: 400 });
        expect((await buy({ orderType: 'meetup', paymentMethod: 'cash' })).body.order.total_amount).toBe(9);
    });
    it('a deal from months ago does not stand in the way', async () => {
        start([order({ payment_method: 'cash', order_type: 'meetup', closes_at: null, created_at: ago(90), updated_at: ago(90) })], { status: 'active' });
        expect((await buy({})).body.existing).toBe(false);
    });
    it('paying goes on with the same payment, and not for something that is gone', async () => {
        start([], { status: 'active' });
        const { order: o } = (await buy({})).body;
        const one = (await call(createPaymentIntent, BUYER, { orderId: o.id })).body, two = (await call(createPaymentIntent, BUYER, { orderId: o.id })).body;
        expect(one).toEqual(two);
        expect(stripe.intents[one.paymentIntentId]).toMatchObject({ amount: 52250, key: `descu-order-intent-${o.id}` });
        stripe.intents[one.paymentIntentId].status = 'canceled';
        const three = (await call(createPaymentIntent, BUYER, { orderId: o.id })).body;
        expect(stripe.intents[three.paymentIntentId].key).toBe(`descu-order-intent-${o.id}-1`);
        db.products[0].status = 'sold';
        await expect(call(createPaymentIntent, BUYER, { orderId: o.id })).rejects.toMatchObject({ status: 409 });
        expect(db.orders[0]).toMatchObject({ status: 'cancelled', closed_reason: 'sold' });
    });
    it('a payment is booked once and tells the seller; the other buyer’s order is closed', async () => {
        start([], { status: 'active' });
        const { order: o } = (await buy({})).body, rival = (await buy({ orderType: 'meetup', paymentMethod: 'cash' }, OTHER)).body.order;
        const { paymentIntentId } = (await call(createPaymentIntent, BUYER, { orderId: o.id })).body;
        Object.assign(stripe.intents[paymentIntentId], { status: 'succeeded', amount_received: 52250 });
        told.length = 0;
        const paid = (await call(confirmPayment, BUYER, { orderId: o.id, paymentIntentId })).body;
        expect(paid).toMatchObject({ success: true, returned: false, order: { status: 'paid', payment_captured: true } });
        expect(Math.floor((Date.parse(paid.order.closes_at) - Date.now()) / DAY)).toBe(5);
        expect((await call(confirmPayment, BUYER, { orderId: o.id, paymentIntentId })).body.alreadyProcessed).toBe(true);
        expect(db.orders.find(x => x.id === rival.id)).toMatchObject({ status: 'cancelled', closed_reason: 'sold' });
        expect(told.map(t => [t.order === o.id, t.event, t.by])).toEqual(expect.arrayContaining([[true, 'paid', BUYER], [false, 'cancelled', null]]));
        expect(told).toHaveLength(2);
    });
    it('a payment for an order that was closed meanwhile is sent back and said', async () => {
        start([order({ status: 'cancelled', payment_captured: null })], { status: 'active' });
        expect((await call(confirmPayment, BUYER, { orderId: O, paymentIntentId: 'pi_a' })).body).toMatchObject({ success: false, returned: true });
        expect(db.orders[0].refund_id).toBe('re_1');
    });
});

describe('sending', () => {
    it('needs a carrier and a number, and starts the buyer’s time', async () => {
        start([order({ closes_at: ago(-3) })]);
        await expect(call(markOrderAsShipped, SELLER, { orderId: O, carrier: 'Estafeta' })).rejects.toMatchObject({ status: 400 });
        await call(markOrderAsShipped, SELLER, { orderId: O, carrier: 'Estafeta', trackingNumber: ' 80554411 ' });
        expect(db.orders[0]).toMatchObject({ status: 'shipped', tracking_number: '80554411', shipped_at: expect.any(String) });
        expect(Math.floor((Date.parse(db.orders[0].closes_at) - Date.now()) / DAY)).toBe(7);
        expect(told).toEqual([{ order: O, event: 'shipped', extra: { carrier: 'Estafeta', trackingNumber: '80554411' }, by: SELLER }]);
    });
    it('"not here yet" adds a week, twice', async () => {
        start([order({ status: 'shipped', closes_at: ago(-2), reminded_at: ago(0) })]);
        const days = () => Math.floor((Date.parse(db.orders[0].closes_at) - Date.now()) / DAY);
        await expect(call(askMoreTime, SELLER)).rejects.toMatchObject({ status: 403 });
        await call(askMoreTime, BUYER);
        expect([days(), db.orders[0].reminded_at]).toEqual([9, null]);
        await call(askMoreTime, BUYER);
        expect(days()).toBe(16);
        await expect(call(askMoreTime, BUYER)).rejects.toMatchObject({ status: 400 });
    });
    it('a dispute stops the clock and takes pictures from our own storage only', async () => {
        start([order({ status: 'shipped', closes_at: ago(-2) })]);
        const photo = 'https://test.supabase.co/storage/v1/object/public/products/x/1.webp';
        await expect(call(createDispute, BUYER, { orderId: O, reason: 'damaged', photos: ['https://evil.example/x.jpg'] })).rejects.toMatchObject({ status: 400 });
        await call(createDispute, BUYER, { orderId: O, reason: 'damaged', photos: [photo] });
        expect(db.orders[0]).toMatchObject({ status: 'disputed', closes_at: null });
        expect(db.disputes[0].photos).toEqual([photo]);
        expect((await runDeadlines()).ended).toEqual({});
    });
});

describe('the seller’s side', () => {
    it('"already sold": the winner goes on, everybody else is told', async () => {
        const cash = { payment_method: 'cash', order_type: 'meetup', payment_captured: null, stripe_payment_intent_id: null, closes_at: ago(-5) };
        start([order(cash), order({ id: O2, buyer_id: OTHER, ...cash })], { status: 'active' });
        const { body } = await call(updateOwnProductStatus, SELLER, { status: 'sold', order_id: O }, { id: P });
        expect(body).toMatchObject({ product: { status: 'sold' }, closedOrders: 1 });
        expect(db.orders.map(o => o.status)).toEqual(['paid', 'cancelled']);
        expect(told).toEqual([{ order: O2, event: 'cancelled', extra: { reason: 'sold' }, by: null }]);
    });
    it('sees who has paid, not who is about to, and whether an account is missing', async () => {
        start([order({ status: 'pending_payment', payment_captured: null }), order({ id: O2 })]);
        const seller = (await call(getUserOrders, SELLER, {}, {}, { role: 'seller' })).body;
        expect(seller.orders.map((o: Row) => o.id)).toEqual([O2]);
        expect(seller.hasAccount).toBe(false);
        db.sellers.push({ user_id: SELLER, bank_clabe: '1' });
        expect((await call(getUserOrders, SELLER, {}, {}, {})).body.hasAccount).toBe(true);
        const buyer = (await call(getUserOrders, BUYER, {}, {}, {})).body;
        expect([buyer.orders.length, buyer.hasAccount]).toEqual([2, null]);
    });
});
