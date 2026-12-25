import { supabase } from '../db/supabase.js';
import { getStripe } from '../lib/stripe.js';
import { toCents } from '../domain/orders.js';
import { markOrderPaid } from './stripeWebhookService.js';
import { returnLatePayment } from './refundService.js';
import { activatePromotion } from './promotionService.js';

/**
 * Safety net for payments: asks Stripe directly instead of waiting to be told.
 *
 * A card payment is normally booked twice over — by the app right after Stripe confirms
 * it, and by the webhook. If the buyer closes the app at the wrong moment and the webhook
 * is missing or misconfigured, the money would be captured while the order still reads
 * "waiting for payment" and is later cancelled as unpaid. This job closes that gap:
 * every run it re-checks PaymentIntents of orders and promotions that are still pending
 * and books the ones Stripe reports as succeeded (same guards as the webhook; idempotent).
 * It also looks at orders closed in the last days: a payment that went through after that goes back.
 *
 * Runs from the hourly crons, always BEFORE unpaid orders are expired.
 */
export interface ReconcileResult {
    ordersChecked: number;
    ordersBooked: number;
    promotionsChecked: number;
    promotionsActivated: number;
    lateReturned: number;
    errors: number;
}

const LOOKBACK_MS = 7 * 24 * 3600_000;

export const reconcilePendingPayments = async (limit = 40): Promise<ReconcileResult> => {
    const result: ReconcileResult = { ordersChecked: 0, ordersBooked: 0, promotionsChecked: 0, promotionsActivated: 0, lateReturned: 0, errors: 0 };
    if (!process.env.STRIPE_SECRET_KEY) return result;
    const since = new Date(Date.now() - LOOKBACK_MS).toISOString();

    const { data: orders, error: ordersError } = await supabase.from('orders')
        .select('id, status, total_amount, currency, stripe_payment_intent_id')
        .eq('status', 'pending_payment').eq('payment_method', 'online')
        .not('stripe_payment_intent_id', 'is', null)
        .or('payment_captured.is.null,payment_captured.eq.false')
        .gte('created_at', since)
        .order('created_at', { ascending: true }).limit(limit);
    if (ordersError) { console.error('[Reconcile] orders query failed:', ordersError.message); result.errors++; }

    for (const order of orders ?? []) {
        const piId = String(order.stripe_payment_intent_id ?? '');
        if (!piId.startsWith('pi_')) continue;
        result.ordersChecked++;
        try {
            const pi = await getStripe().paymentIntents.retrieve(piId);
            if (pi.status !== 'succeeded' || pi.metadata?.order_id !== order.id) continue;
            if (pi.currency.toLowerCase() !== String(order.currency || 'mxn').toLowerCase()) continue;
            if (pi.amount_received < toCents(Number(order.total_amount))) continue;
            await markOrderPaid({
                orderId: order.id, paymentIntentId: pi.id, amountReceivedCents: pi.amount_received,
                isEscrow: pi.metadata?.escrow === 'true', platformFeeCents: null, source: 'reconcile',
            });
            const { data: after } = await supabase.from('orders').select('payment_captured').eq('id', order.id).maybeSingle();
            if (after?.payment_captured) result.ordersBooked++;
        } catch (err: any) {
            result.errors++;
            console.error('[Reconcile] order', order.id, err?.message ?? err);
        }
    }

    const { data: closed } = await supabase.from('orders').select('id, stripe_payment_intent_id')
        .eq('status', 'cancelled').eq('payment_method', 'online').not('stripe_payment_intent_id', 'is', null).is('refund_id', null)
        .gte('updated_at', new Date(Date.now() - 3 * 24 * 3600_000).toISOString()).limit(limit);
    for (const order of closed ?? []) {
        const piId = String(order.stripe_payment_intent_id ?? '');
        if (!piId.startsWith('pi_')) continue;
        try {
            const pi = await getStripe().paymentIntents.retrieve(piId);
            if (pi.status === 'succeeded' && pi.metadata?.order_id === order.id && await returnLatePayment(order.id, piId, pi.amount_received)) result.lateReturned++;
        } catch (err: any) {
            result.errors++;
            console.error('[Reconcile] closed order', order.id, err?.message ?? err);
        }
    }

    const { data: promos, error: promoError } = await supabase.from('promotions')
        .select('id, amount, currency, stripe_payment_intent_id')
        .eq('status', 'pending').not('stripe_payment_intent_id', 'is', null)
        .gte('created_at', since).order('created_at', { ascending: true }).limit(limit);
    // 42P01: the promotions table does not exist before the 2026-12-04 migration.
    if (promoError && promoError.code !== '42P01') { console.error('[Reconcile] promotions query failed:', promoError.message); result.errors++; }

    for (const promo of promos ?? []) {
        result.promotionsChecked++;
        try {
            const pi = await getStripe().paymentIntents.retrieve(String(promo.stripe_payment_intent_id));
            const paid = pi.status === 'succeeded'
                && pi.metadata?.promotion_id === promo.id
                && pi.amount_received >= toCents(Number(promo.amount))
                && pi.currency.toLowerCase() === String(promo.currency).toLowerCase();
            if (!paid) continue;
            if ((await activatePromotion(promo.id, pi.id)) === 'activated') result.promotionsActivated++;
        } catch (err: any) {
            result.errors++;
            console.error('[Reconcile] promotion', promo.id, err?.message ?? err);
        }
    }
    return result;
};
