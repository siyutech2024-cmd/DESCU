import type Stripe from 'stripe';
import { supabase } from '../db/supabase.js';
import { AWAITING_PAYMENT_STATUSES, isAwaitingPayment, isPaymentSettled, toCents } from '../domain/orders.js';
import { closesAt } from '../domain/deadlines.js';
import { closeCompetingOrders, tellOrderEvent, transitionOrder } from './orderTransitionService.js';
import { refundOrder, returnLatePayment } from './refundService.js';
import { activatePromotion } from './promotionService.js';

/**
 * Single implementation behind both Stripe webhook endpoints
 * (/api/payment/webhook and /api/stripe/v2/webhook).
 *
 * Guarantees:
 *  - idempotent per Stripe event id (stripe_events table; a retry is a no-op)
 *  - an order only moves to escrow_held/paid from an *awaiting payment* state,
 *    so a late or replayed event can never regress a completed order
 *  - money is only marked as captured when Stripe says the session/intent is paid
 *    and the amount covers the order total (OXXO/SPEI complete asynchronously)
 *  - money for an order that is closed already, or for a thing somebody else paid for a moment
 *    earlier, goes straight back to the buyer
 */

const AWAITING_PAYMENT = AWAITING_PAYMENT_STATUSES;

export type WebhookOutcome = 'processed' | 'duplicate' | 'ignored';

/** Returns false when this event id was already processed. */
const claimEvent = async (event: Stripe.Event): Promise<boolean> => {
    // Snapshot events carry `created` as a unix timestamp; v2 thin events carry an ISO string.
    const created = typeof event.created === 'number' ? new Date(event.created * 1000) : new Date(event.created as unknown as string);
    const { error } = await supabase
        .from('stripe_events')
        .insert({ event_id: event.id, event_type: event.type, created_at: (Number.isNaN(created.getTime()) ? new Date() : created).toISOString() });
    if (!error) return true;
    if (error.code === '23505') return false; // unique_violation → already processed
    // Table missing or other DB failure: log loudly but do not drop the event.
    console.error('[Stripe webhook] stripe_events insert failed; processing without dedupe:', error.message);
    return true;
};

/**
 * Book a payment Stripe says it captured. Shared by the webhook and by the reconciliation
 * job (services/paymentReconcileService), so both apply exactly the same guards.
 */
export const markOrderPaid = async (params: {
    orderId: string;
    paymentIntentId: string | null;
    amountReceivedCents: number | null;
    isEscrow: boolean;
    platformFeeCents: number | null;
    source: string;
}) => {
    const { orderId, paymentIntentId, amountReceivedCents, isEscrow, platformFeeCents, source } = params;

    const { data: order, error } = await supabase
        .from('orders')
        .select('id, status, total_amount, payment_captured, product_id, order_type, payment_method, meetup_time, stripe_payment_intent_id')
        .eq('id', orderId)
        .maybeSingle();
    if (error) throw error;
    if (!order) {
        console.warn(`[Stripe webhook] ${source}: order ${orderId} not found`);
        return;
    }
    if (order.payment_captured || !isAwaitingPayment(order.status)) {
        console.log(`[Stripe webhook] ${source}: order ${orderId} already ${order.status}; skipping`);
        // The order was closed while the card was still being checked. The same goes for a second payment of one order.
        const known = order.payment_captured && (!paymentIntentId || order.stripe_payment_intent_id === paymentIntentId);
        if (!known && amountReceivedCents && paymentIntentId) await returnLatePayment(orderId, paymentIntentId, amountReceivedCents, !!order.payment_captured && order.status !== 'cancelled');
        return;
    }
    if (amountReceivedCents !== null && amountReceivedCents < toCents(Number(order.total_amount))) {
        console.error(`[Stripe webhook] ${source}: amount ${amountReceivedCents} < order total for ${orderId}`);
        await supabase.from('order_timeline').insert({
            order_id: orderId,
            event_type: 'payment_amount_mismatch',
            description: `Stripe reported ${amountReceivedCents} cents, order total is ${toCents(Number(order.total_amount))}`,
            metadata: { payment_intent: paymentIntentId, source },
        });
        return;
    }

    const to = isEscrow ? 'escrow_held' as const : 'paid' as const;
    const patch: Record<string, unknown> = {
        payment_captured: true,
        escrow_status: isEscrow ? 'held' : 'none',
        paid_at: new Date().toISOString(),
        closes_at: closesAt({ ...order, status: to }),
        reminded_at: null,
    };
    if (paymentIntentId) patch.stripe_payment_intent_id = paymentIntentId;
    if (platformFeeCents !== null) patch.platform_fee = platformFeeCents / 100;

    // Conditional update: only the row that is still awaiting payment is touched.
    const book = (columns: Record<string, unknown>) => transitionOrder({
        orderId,
        from: AWAITING_PAYMENT,
        to,
        patch: columns,
        where: q => q.or('payment_captured.is.null,payment_captured.eq.false'),
        timeline: {
            event_type: isEscrow ? 'escrow_payment_received' : 'payment_completed',
            description: isEscrow ? '付款成功，资金已进入担保账户，等待买家确认收货后释放' : 'Payment completed via Stripe',
            metadata: { payment_intent: paymentIntentId, escrow: isEscrow, source },
        },
        select: 'id',
    });
    const outcome = await book(patch).catch(err => {
        // An order from before `closes_at`, next to a newer one for the same thing (index orders_one_open_each): it stays as old orders are.
        if (err?.code !== '23505') throw err;
        const { closes_at: _none, ...rest } = patch;
        return book(rest);
    });
    if (!outcome.ok) return; // lost the race to a concurrent event — fine

    // Off sale. Only one payment can do that: when it is sold already to somebody else who paid, this one comes back.
    if (order.product_id) {
        const { data: taken } = await supabase.from('products').update({ status: 'sold' }).eq('id', order.product_id).eq('status', 'active').select('id');
        if (!taken?.length && await paidByAnother(order.product_id, orderId)) {
            const { data: whole } = await supabase.from('orders').select('*').eq('id', orderId).maybeSingle();
            if (whole) await refundOrder(whole, { actorId: null, because: 'sold', listing: 'keep' });
            return;
        }
        // Other buyers' unpaid / cash orders on this item lose the race.
        await closeCompetingOrders(order.product_id, orderId, 'paid').catch(err => console.error('[Stripe webhook] closeCompetingOrders failed:', err));
    }

    tellOrderEvent(orderId, to, {}, await buyerOf(orderId));
};

/** Whether another order on this listing holds money, or went through. */
const paidByAnother = async (productId: string, orderId: string): Promise<boolean> => {
    const { data } = await supabase.from('orders').select('id, status, payment_method, payment_captured, escrow_status').eq('product_id', productId).neq('id', orderId)
        .in('status', ['paid', 'escrow_held', 'meetup_arranged', 'shipped', 'delivered', 'disputed', 'completed', 'completed_pending_payout']);
    return (data ?? []).some(o => o.status.startsWith('completed') || (o.payment_method === 'online' && isPaymentSettled(o)));
};
const buyerOf = async (orderId: string): Promise<string | null> =>
    (await supabase.from('orders').select('buyer_id').eq('id', orderId).maybeSingle()).data?.buyer_id ?? null;

const handleCheckoutSession = async (session: Stripe.Checkout.Session, source: string) => {
    const orderId = session.metadata?.order_id;
    if (!orderId) return;
    // For delayed methods (OXXO/SPEI) `completed` fires with payment_status 'unpaid';
    // the money arrives with checkout.session.async_payment_succeeded.
    if (session.payment_status !== 'paid') {
        console.log(`[Stripe webhook] ${source}: session ${session.id} not paid yet (${session.payment_status})`);
        return;
    }
    const platformFee = session.metadata?.platform_fee ? Number(session.metadata.platform_fee) : null;
    await markOrderPaid({
        orderId,
        paymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null,
        amountReceivedCents: session.amount_total ?? null,
        isEscrow: session.metadata?.escrow === 'true',
        platformFeeCents: Number.isFinite(platformFee) ? platformFee : null,
        source,
    });
};

const handleAsyncPaymentFailed = async (session: Stripe.Checkout.Session) => {
    const orderId = session.metadata?.order_id;
    if (!orderId) return;
    await supabase.from('order_timeline').insert({
        order_id: orderId,
        event_type: 'payment_failed',
        description: 'Async payment (OXXO/SPEI) failed or expired',
        metadata: { session_id: session.id },
    });
    await supabase.from('orders').update({ escrow_status: 'payment_failed', updated_at: new Date().toISOString() })
        .eq('id', orderId).in('status', AWAITING_PAYMENT);
};

const handlePaymentIntentSucceeded = async (pi: Stripe.PaymentIntent, source: string) => {
    // Paid promotion ("Destacar"): see controllers/promotionController.
    if (pi.metadata?.type === 'promotion' && pi.metadata.promotion_id) {
        const { data: promo } = await supabase.from('promotions').select('amount, currency').eq('id', pi.metadata.promotion_id).maybeSingle();
        if (promo && pi.amount_received >= toCents(Number(promo.amount))
            && pi.currency.toLowerCase() === String(promo.currency).toLowerCase()) {
            await activatePromotion(pi.metadata.promotion_id, pi.id);
        } else {
            console.warn(`[Stripe webhook] ${source}: promotion PI ${pi.id} does not match its promotion`);
        }
        return;
    }
    // PaymentElement flow: the PI carries order_id (see /api/stripe/create-payment-intent).
    const orderId = pi.metadata?.order_id;
    if (!orderId) return;
    await markOrderPaid({
        orderId,
        paymentIntentId: pi.id,
        amountReceivedCents: pi.amount_received,
        isEscrow: pi.metadata?.escrow === 'true',
        platformFeeCents: null,
        source,
    });
};

const handleAccountUpdated = async (account: Stripe.Account) => {
    await supabase
        .from('sellers')
        .update({
            onboarding_complete: !!account.details_submitted,
            stripe_account_status: account.payouts_enabled ? 'active' : account.details_submitted ? 'pending_verification' : 'pending',
        })
        .eq('stripe_connect_id', account.id);
};

/** Undo a claim so Stripe's retry of a failed delivery is processed instead of skipped. */
const unclaimEvent = async (event: Stripe.Event) => {
    const { error } = await supabase.from('stripe_events').delete().eq('event_id', event.id);
    if (error && error.code !== '42P01') console.error('[Stripe webhook] could not unclaim event', event.id, error.message);
};

export const processStripeEvent = async (event: Stripe.Event, source: string): Promise<WebhookOutcome> => {
    if (!(await claimEvent(event))) return 'duplicate';
    try {
        return await dispatchEvent(event, source);
    } catch (error) {
        // The handler failed after the claim: release the claim, then let the endpoint
        // return 500 so Stripe retries and the retry is actually processed.
        await unclaimEvent(event);
        throw error;
    }
};

const dispatchEvent = async (event: Stripe.Event, source: string): Promise<WebhookOutcome> => {
    switch (event.type) {
        case 'account.updated':
            await handleAccountUpdated(event.data.object as Stripe.Account);
            return 'processed';
        case 'checkout.session.completed':
        case 'checkout.session.async_payment_succeeded':
            await handleCheckoutSession(event.data.object as Stripe.Checkout.Session, source);
            return 'processed';
        case 'checkout.session.async_payment_failed':
            await handleAsyncPaymentFailed(event.data.object as Stripe.Checkout.Session);
            return 'processed';
        case 'payment_intent.succeeded':
            await handlePaymentIntentSucceeded(event.data.object as Stripe.PaymentIntent, source);
            return 'processed';
        default:
            return 'ignored';
    }
};
