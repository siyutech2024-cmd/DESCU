import { supabase } from '../db/supabase.js';
import { getStripe } from '../lib/stripe.js';
import {
    AWAITING_PAYMENT_STATUSES,
    ORDER_EXPIRY_GRACE_MS,
    canTransition,
    cancelWay,
    isOrderStatus,
    type CancellableOrder,
    type OrderStatus,
} from '../domain/orderStatus.js';
import type { CloseReason } from '../domain/orderEvents.js';
import { isPaymentSettled } from '../domain/orders.js';
import { later } from '../lib/later.js';

/**
 * The only code that writes `orders.status`.
 *
 * `transitionOrder` performs one conditional UPDATE:
 *     UPDATE orders SET status = <to>, …patch WHERE id = ? AND status IN (<from>) [AND …where]
 * so two racing callers (double click, webhook + user, two admins) can never both win,
 * and an illegal edge in the state graph is rejected before touching the database.
 */

type Builder = any; // PostgREST filter builder — typed loosely so callers can add .or()/.eq() filters

export interface TimelineEntry {
    event_type: string;
    description: string;
    created_by?: string | null;
    metadata?: Record<string, unknown>;
}

export interface TransitionInput {
    orderId: string;
    /** Status(es) the row must currently be in. */
    from: OrderStatus | readonly OrderStatus[];
    to: OrderStatus;
    /** Extra columns to set in the same UPDATE. `status`/`updated_at` are owned by the service. */
    patch?: Record<string, unknown>;
    /** Additional conditions on the UPDATE (e.g. a lock column or "not yet captured"). */
    where?: (q: Builder) => Builder;
    /** Written after a successful transition. */
    timeline?: TimelineEntry;
    /** Columns to return; defaults to the whole row. */
    select?: string;
}

export type TransitionResult =
    | { ok: true; order: Record<string, any> }
    | { ok: false; code: 400 | 409; error: string };

export const transitionOrder = async (input: TransitionInput): Promise<TransitionResult> => {
    const froms = (Array.isArray(input.from) ? input.from : [input.from]) as OrderStatus[];
    const illegal = froms.filter(f => !canTransition(f, input.to));
    if (froms.length === 0 || illegal.length > 0) {
        return { ok: false, code: 400, error: `Order cannot go from "${(illegal.length ? illegal : froms).join('/')}" to "${input.to}"` };
    }

    const now = new Date().toISOString();
    let query: Builder = supabase
        .from('orders')
        .update({ ...(input.patch ?? {}), status: input.to, updated_at: now })
        .eq('id', input.orderId)
        .in('status', froms);
    if (input.where) query = input.where(query);

    const { data, error } = await query.select(input.select ?? '*');
    if (error) throw error;
    if (!data || data.length === 0) {
        return { ok: false, code: 409, error: 'Order changed state; please reload and try again' };
    }

    if (input.timeline) {
        await supabase.from('order_timeline').insert({
            order_id: input.orderId,
            event_type: input.timeline.event_type,
            description: input.timeline.description,
            created_by: input.timeline.created_by ?? null,
            metadata: input.timeline.metadata ?? {},
        });
    }
    return { ok: true, order: data[0] };
};

/** An order that ends without anything having been paid: columns that go with it. */
const closed = (reason: CloseReason) => ({ closes_at: null, reminded_at: null, cancel_asked_at: null, closed_reason: reason });

export interface CancelInput {
    order: CancellableOrder & { id: string; product_id?: string | null; stripe_payment_intent_id?: string | null };
    actorId: string;
    reason?: string | null;
    /** What the order says about it; who did it, when left out. */
    because?: CloseReason;
}
export type CancelResult = TransitionResult | { ok: false; code: 403 | 400; error: string };

/**
 * Closes an order nothing was paid for. Rules in domain/orderStatus.ts (`cancelWay`); orders paid online go through
 * services/refundService.ts. The listing is not touched: an order without money never took it off sale.
 */
export const cancelOrder = async ({ order, actorId, reason, because }: CancelInput): Promise<CancelResult> => {
    const how = cancelWay(order, actorId);
    if ('blocked' in how) return { ok: false, code: how.blocked.startsWith('Not authorized') ? 403 : 400, error: how.blocked };
    if (how.way !== 'close') return { ok: false, code: 400, error: 'This order was paid online' };
    const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 500) : null;
    const isBuyer = order.buyer_id === actorId;
    const outcome = await transitionOrder({
        orderId: order.id,
        from: order.status as OrderStatus,
        to: 'cancelled',
        patch: closed(because ?? (isBuyer ? 'buyer' : 'seller')),
        // Never cancel underneath a payment that just landed.
        where: q => q.or('payment_captured.is.null,payment_captured.eq.false'),
        timeline: {
            event_type: 'cancelled',
            description: `${isBuyer ? 'Buyer' : 'Seller'} cancelled the order${cleanReason ? `: ${cleanReason}` : ''}`,
            created_by: actorId,
            metadata: { reason: cleanReason, by: isBuyer ? 'buyer' : 'seller' },
        },
    });
    if (outcome.ok) await cancelPaymentIntent(order.id, order.stripe_payment_intent_id ?? outcome.order?.stripe_payment_intent_id);
    return outcome;
};

/**
 * Voids the PaymentIntent of a closed order so a card check that finishes late cannot charge anything for it. When the card
 * was charged a moment earlier, the money goes back at once; one that is still processing is looked at again every hour
 * (services/paymentReconcileService.ts), besides Stripe telling us.
 */
const cancelPaymentIntent = async (orderId: string, paymentIntentId: string | null | undefined) => {
    if (!paymentIntentId || !paymentIntentId.startsWith('pi_')) return;
    try {
        await getStripe().paymentIntents.cancel(paymentIntentId, { cancellation_reason: 'abandoned' });
    } catch (err: any) {
        console.warn('[cancelOrder] could not cancel PaymentIntent', paymentIntentId, err?.message ?? err);
        const intent = await getStripe().paymentIntents.retrieve(paymentIntentId).catch(() => null);
        if (intent?.status === 'succeeded') await (await import('./refundService.js')).returnLatePayment(orderId, paymentIntentId, intent.amount_received);
    }
};

/** Closes an order without money because time ran out, the thing went to somebody else, or a new order takes its place. */
export const closeOrder = async (
    order: { id: string; status: string; stripe_payment_intent_id?: string | null },
    because: CloseReason, timeline: Omit<TimelineEntry, 'event_type'>,
): Promise<boolean> => {
    if (!isOrderStatus(order.status) || !canTransition(order.status, 'cancelled')) return false;
    const outcome = await transitionOrder({
        orderId: order.id, from: order.status, to: 'cancelled', patch: closed(because),
        where: q => q.or('payment_captured.is.null,payment_captured.eq.false'),
        timeline: { event_type: 'cancelled', ...timeline },
        select: 'id',
    });
    if (outcome.ok) await cancelPaymentIntent(order.id, order.stripe_payment_intent_id);
    return outcome.ok;
};

export interface ExpireResult {
    scanned: number;
    cancelled: number;
    orderIds: string[];
}

/**
 * Card orders from before `closes_at` that were never paid: closed two days after `expires_at`, as they were promised.
 * Newer ones are closed by services/deadlineService.ts.
 */
export const expireUnpaidOrders = async (limit = 100): Promise<ExpireResult> => {
    const cutoff = new Date(Date.now() - ORDER_EXPIRY_GRACE_MS).toISOString();
    const { data: stale, error } = await supabase
        .from('orders')
        .select('id, status, payment_method, payment_captured, expires_at, stripe_payment_intent_id')
        .eq('status', 'pending_payment')
        .eq('payment_method', 'online')
        .is('closes_at', null)
        .or('payment_captured.is.null,payment_captured.eq.false')
        .lt('expires_at', cutoff)
        .order('expires_at', { ascending: true })
        .limit(limit);
    if (error) throw error;

    const orderIds: string[] = [];
    for (const order of stale ?? []) {
        if (await closeOrder(order, 'unpaid', { description: 'Order expired: payment was not received in time', metadata: { reason: 'payment_expired', expires_at: order.expires_at } })) orderIds.push(order.id);
    }
    return { scanned: stale?.length ?? 0, cancelled: orderIds.length, orderIds };
};

/** Tells both people about an order event after the answer was sent; `actorId` did it, null when it happened by itself. */
export const tellOrderEvent = (orderId: string, event: string, extra: Record<string, unknown> = {}, actorId: string | null = null): void =>
    later(`Order ${orderId} ${event}`, async () => (await import('./orderNotificationService.js')).notifyOrderStatus(orderId, event, extra, actorId));

/** Holds money that came in online, in whatever state the order is. */
const holdsMoney = (o: { status: string; payment_method?: string | null; payment_captured?: boolean | null; escrow_status?: string | null }): boolean =>
    o.payment_method === 'online' && o.status !== 'pending_payment' && isPaymentSettled({ ...o, payment_captured: o.payment_captured ?? true });

/**
 * One item, one buyer. Once an order for a listing is paid online or completed, or its seller says it is sold, every other
 * open order on it that holds no money is closed and its buyer told. Returns the ids of the closed orders.
 */
export const closeCompetingOrders = async (productId: string, winnerOrderId: string | null, reason: 'sold' | 'paid' = 'sold'): Promise<string[]> => {
    let query = supabase
        .from('orders')
        .select('id, status, payment_method, payment_captured, escrow_status, stripe_payment_intent_id, buyer_confirmed_at')
        .eq('product_id', productId)
        .in('status', ['pending_payment', 'paid', 'meetup_arranged']);
    if (winnerOrderId) query = query.neq('id', winnerOrderId);
    const { data: rivals, error } = await query;
    if (error) throw error;

    const cancelled: string[] = [];
    for (const rival of rivals ?? []) {
        // Never touch money: only unpaid online orders and cash intents are closed. (Legacy paid
        // online rows carry payment_captured = null and must be left alone.) A buyer who said
        // "I have it" is not told that somebody else has it.
        if (rival.payment_captured || rival.buyer_confirmed_at || holdsMoney(rival)) continue;
        const done = await closeOrder(rival, 'sold', {
            description: reason === 'paid' ? 'Cancelled: another buyer paid for this item' : 'Cancelled: the item was sold to another buyer',
            metadata: { reason: 'product_sold_elsewhere', winner_order_id: winnerOrderId },
        });
        if (!done) continue;
        cancelled.push(rival.id);
        tellOrderEvent(rival.id, 'cancelled', { reason: 'sold' });
    }
    return cancelled;
};

/** Shared by the webhook and confirm-payment: an order may be paid only while it is waiting for money. */
export const AWAITING_PAYMENT = AWAITING_PAYMENT_STATUSES;
