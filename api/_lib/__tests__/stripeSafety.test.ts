process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';
process.env.STRIPE_SECRET_KEY = 'sk_test_51AAAAAAAAAAAAAAAAxxxxxxxx';

import { db, resetDb } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));
jest.mock('../services/orderNotificationService', () => ({ notifyOrderStatus: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../services/notificationService', () => ({ notify: jest.fn(), createNotifications: jest.fn().mockResolvedValue(undefined), notifyOrderEvent: jest.fn() }));

const intents: Record<string, any> = {};
jest.mock('../lib/stripe', () => ({
    ...jest.requireActual('../lib/stripe'),
    getStripe: () => ({ paymentIntents: { retrieve: async (id: string) => { if (!intents[id]) throw new Error('No such payment_intent'); return intents[id]; } } }),
}));

import { confirmPayment } from '../controllers/stripeController';
import { reconcilePendingPayments } from '../services/paymentReconcileService';
import { stripeWebhookSecrets } from '../lib/stripe';
import { stripeAccountFromKey, stripeKeyMode } from '../domain/stripePublic';
import { listingCurrency, onlinePaymentBlockReason } from '../domain/orders';
import { summarizeChecks } from '../controllers/adminStripeController';

const now = () => new Date().toISOString();

describe('payment reconciliation (safety net when the webhook never arrives)', () => {
    beforeEach(() => {
        for (const k of Object.keys(intents)) delete intents[k];
        resetDb({
            orders: [
                { id: 'o-paid', status: 'pending_payment', payment_method: 'online', total_amount: 100, currency: 'MXN', payment_captured: null, stripe_payment_intent_id: 'pi_paid', product_id: 'p1', created_at: now() },
                { id: 'o-open', status: 'pending_payment', payment_method: 'online', total_amount: 100, currency: 'MXN', payment_captured: null, stripe_payment_intent_id: 'pi_open', product_id: 'p2', created_at: now() },
                { id: 'o-short', status: 'pending_payment', payment_method: 'online', total_amount: 100, currency: 'MXN', payment_captured: null, stripe_payment_intent_id: 'pi_short', product_id: 'p3', created_at: now() },
                { id: 'o-other', status: 'pending_payment', payment_method: 'online', total_amount: 100, currency: 'MXN', payment_captured: null, stripe_payment_intent_id: 'pi_other', product_id: 'p4', created_at: now() },
            ],
            products: [{ id: 'p1', status: 'active', title: 'A', promoted_until: null }, { id: 'p2', status: 'active' }, { id: 'p3', status: 'active' }, { id: 'p4', status: 'active' }],
            promotions: [
                { id: 'promo-1', product_id: 'p1', seller_id: 's1', hours: 24, amount: 19, currency: 'MXN', status: 'pending', stripe_payment_intent_id: 'pi_promo', created_at: now() },
            ],
            order_timeline: [], stripe_events: [],
        });
        intents.pi_paid = { id: 'pi_paid', status: 'succeeded', amount_received: 10000, currency: 'mxn', metadata: { order_id: 'o-paid' } };
        intents.pi_open = { id: 'pi_open', status: 'requires_payment_method', amount_received: 0, currency: 'mxn', metadata: { order_id: 'o-open' } };
        intents.pi_short = { id: 'pi_short', status: 'succeeded', amount_received: 5000, currency: 'mxn', metadata: { order_id: 'o-short' } };
        intents.pi_other = { id: 'pi_other', status: 'succeeded', amount_received: 10000, currency: 'mxn', metadata: { order_id: 'someone-else' } };
        intents.pi_promo = { id: 'pi_promo', status: 'succeeded', amount_received: 1900, currency: 'mxn', metadata: { promotion_id: 'promo-1' } };
    });

    it('books an order Stripe reports as paid and leaves unpaid, underpaid and foreign intents alone', async () => {
        const r = await reconcilePendingPayments();
        const status = (id: string) => db.orders.find(o => o.id === id)!.status;
        expect(status('o-paid')).toBe('paid');
        expect(db.orders.find(o => o.id === 'o-paid')!.payment_captured).toBe(true);
        expect(db.products.find(p => p.id === 'p1')!.status).toBe('sold');
        expect(status('o-open')).toBe('pending_payment');
        expect(status('o-short')).toBe('pending_payment');   // amount below the order total
        expect(status('o-other')).toBe('pending_payment');   // intent belongs to another order
        expect(r.ordersChecked).toBe(4);
        expect(r.ordersBooked).toBe(1);
        expect(r.errors).toBe(0);
        // Re-running must not pile up timeline noise for the orders it skips.
        await reconcilePendingPayments();
        expect(db.order_timeline.filter(t => t.event_type === 'payment_amount_mismatch')).toHaveLength(0);
    });

    it('activates a paid promotion once, however often it runs', async () => {
        const first = await reconcilePendingPayments();
        const second = await reconcilePendingPayments();
        expect(first.promotionsActivated).toBe(1);
        expect(second.promotionsActivated).toBe(0);
        expect(db.promotions[0].status).toBe('active');
        expect(db.products.find(p => p.id === 'p1')!.is_promoted).toBe(true);
    });
});

describe('Stripe configuration helpers', () => {
    it('reads the account out of a key and never mistakes other strings for one', () => {
        expect(stripeAccountFromKey('pk_live_51Sq0FTQ21K2ZcCkTeSAIFszEx')).toBe('acct_1Sq0FTQ21K2ZcCkT');
        expect(stripeAccountFromKey('sk_test_51AAAAAAAAAAAAAAAxxxx')).toBe('acct_1AAAAAAAAAAAAAAA');
        expect(stripeAccountFromKey('whsec_abc')).toBeNull();
        expect(stripeAccountFromKey(undefined)).toBeNull();
        expect(stripeKeyMode('pk_live_x')).toBe('live');
        expect(stripeKeyMode('rk_test_x')).toBe('test');
    });

    it('accepts several webhook signing secrets in one variable', () => {
        const saved = [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_WEBHOOK_SECRET_2];
        process.env.STRIPE_WEBHOOK_SECRET = ' whsec_a, whsec_b ';
        process.env.STRIPE_WEBHOOK_SECRET_2 = 'whsec_c';
        expect(stripeWebhookSecrets()).toEqual(['whsec_a', 'whsec_b', 'whsec_c']);
        [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_WEBHOOK_SECRET_2] = saved as string[];
        if (saved[0] === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
        if (saved[1] === undefined) delete process.env.STRIPE_WEBHOOK_SECRET_2;
    });

    it('only peso listings can be paid online', () => {
        expect(onlinePaymentBlockReason('MXN')).toBeNull();
        expect(onlinePaymentBlockReason('mxn')).toBeNull();
        expect(onlinePaymentBlockReason(null)).toBeNull();          // legacy rows are pesos
        expect(onlinePaymentBlockReason('USD')).toMatch(/not available/);
        expect(onlinePaymentBlockReason('CNY')).toMatch(/not available/);
        expect(listingCurrency(' usd ')).toBe('USD');
    });

    it('flags keys from two different Stripe accounts and a missing payment webhook', () => {
        const base = { secretKeySet: true, chargesEnabled: true, payoutsEnabled: true, secretMode: 'live', publishableMode: 'live', webhookSecrets: 1 };
        const good = summarizeChecks({ ...base, accountId: 'acct_A', publishableAccount: 'acct_A', paymentWebhook: true });
        expect(good.every(c => c.ok)).toBe(true);
        const split = summarizeChecks({ ...base, accountId: 'acct_B', publishableAccount: 'acct_A', paymentWebhook: false });
        expect(split.find(c => c.id === 'same_account')!.ok).toBe(false);
        expect(split.find(c => c.id === 'payment_webhook')!.ok).toBe(false);
    });
});

describe('Stripe settings pasted into the wrong place', () => {
    const { stripeConfigProblems, stripeValueKind } = require('../domain/stripePublic');
    const { summarizeChecks } = require('../controllers/adminStripeController');

    it('tells the kinds of Stripe value apart by prefix', () => {
        expect(stripeValueKind('sk_live_51Sq0abc')).toBe('api_key');
        expect(stripeValueKind('rk_live_51Sq0abc')).toBe('api_key');
        expect(stripeValueKind(' whsec_abc ')).toBe('webhook_secret');
        expect(stripeValueKind('pk_live_abc')).toBe('publishable_key');
        expect(stripeValueKind('')).toBe('missing');
        expect(stripeValueKind(undefined)).toBe('missing');
        expect(stripeValueKind('hello')).toBe('other');
    });

    it('reports nothing when both settings hold the right kind of value', () => {
        expect(stripeConfigProblems('sk_live_x', ['whsec_a'])).toEqual([]);
        expect(stripeConfigProblems('rk_live_x', ['whsec_a', 'whsec_b'])).toEqual([]);
    });

    it('catches the webhook secret pasted into the API key setting', () => {
        expect(stripeConfigProblems('whsec_abc', ['whsec_old'])).toEqual(['secret_key_is_webhook_secret']);
        expect(stripeConfigProblems('pk_live_abc', ['whsec_old'])).toEqual(['secret_key_is_publishable_key']);
        expect(stripeConfigProblems('', [])).toEqual(['secret_key_missing', 'webhook_secret_missing']);
        expect(stripeConfigProblems('sk_live_x', ['sk_live_x'])).toEqual(['webhook_secret_is_api_key']);
        expect(stripeConfigProblems('sk_live_x', ['abc'])).toEqual(['webhook_secret_unrecognized']);
    });

    it('refuses to call Stripe with a webhook secret as the API key, and says why', () => {
        const saved = process.env.STRIPE_SECRET_KEY;
        process.env.STRIPE_SECRET_KEY = 'whsec_abc123';
        jest.isolateModules(() => {
            // This file mocks getStripe for the reconciliation tests; here we want the real one.
            const { getStripe, currentStripeProblems } = jest.requireActual('../lib/stripe');
            expect(() => getStripe()).toThrow(/webhook signing secret/);
            expect(currentStripeProblems()).toContain('secret_key_is_webhook_secret');
        });
        process.env.STRIPE_SECRET_KEY = saved;
    });

    it('does not count an API key in the webhook setting as a configured signing secret', () => {
        const base = { secretKeySet: true, accountId: 'acct_1', chargesEnabled: true, payoutsEnabled: true, publishableAccount: 'acct_1', secretMode: 'live', publishableMode: 'live', webhookSecrets: 1, paymentWebhook: true };
        const check = (problems: string[]) => summarizeChecks({ ...base, problems }).find((c: { id: string }) => c.id === 'webhook_secret').ok;
        expect(check([])).toBe(true);
        expect(check(['webhook_secret_is_api_key'])).toBe(false);
    });
});

describe('checkout confirmation and webhook share one payment transition',()=>{
    const id='00000000-0000-4000-8000-000000000006';
    const confirm=()=>new Promise((resolve,reject)=>confirmPayment({user:{id:'buyer'},body:{orderId:id,paymentIntentId:'pi_demo'}} as any,{json:resolve} as any,reject));
    beforeEach(()=>{
        resetDb({orders:[{id,buyer_id:'buyer',product_id:'item',payment_method:'online',status:'pending_payment',total_amount:125,currency:'MXN',stripe_payment_intent_id:'pi_demo'}],products:[{id:'item',status:'active'}]});
        intents.pi_demo={id:'pi_demo',currency:'mxn',status:'succeeded',amount_received:12500,metadata:{order_id:id}};
    });
    it('marks the product sold and returns the same confirmation on repeat',async()=>{
        await expect(confirm()).resolves.toMatchObject({success:true,order:{payment_captured:true}});
        await expect(confirm()).resolves.toMatchObject({alreadyProcessed:true});
        expect(db.products[0].status).toBe('sold');
        expect(db.order_timeline).toHaveLength(1);
    });
    it('does not confirm an underpayment',async()=>{
        intents.pi_demo.amount_received=12000;
        await expect(confirm()).rejects.toMatchObject({status:400});
        expect(db.products[0].status).toBe('active');
    });
});
