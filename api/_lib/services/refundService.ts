import type Stripe from 'stripe';
import { supabase } from '../db/supabase.js';
import { getStripe } from '../lib/stripe.js';
import { isOrderStatus, type OrderStatus } from '../domain/orderStatus.js';
import { isPaymentSettled } from '../domain/orders.js';
import { isPausedBySeller, pausedNote } from '../domain/sellerPause.js';
import type { CloseReason } from '../domain/orderEvents.js';
import { tellOrderEvent, transitionOrder } from './orderTransitionService.js';

/**
 * Giving the buyer everything back: price, shipping and fee. Stripe keeps what it charged for the payment; DESCU carries that.
 *
 * The order says "refunded" first, in one step that only one caller can win, and the money follows. If Stripe does not answer
 * or refuses, the order stays marked `refund_pending` with the reason in `refund_error`: it is tried again every hour and stands
 * in the admin panel until it is through.
 */
const LOCK_TTL_MS = 10 * 60 * 1000;
export const REFUND_PENDING = 'refund_pending';

export interface RefundableOrder {
    id: string;
    status: string;
    seller_id: string;
    product_id?: string | null;
    payment_method?: string | null;
    payment_captured?: boolean | null;
    escrow_status?: string | null;
    transferred_to_seller?: boolean | null;
    stripe_payment_intent_id?: string | null;
    payment_intent_id?: string | null;
    refund_id?: string | null;
}
/** What becomes of the listing: back on sale, paused until the seller can deliver, or left alone because it is gone. */
export type AfterRefund = 'sale' | 'pause' | 'keep';
export type RefundOutcome = { ok: true; paidBack: boolean } | { ok: false; code: 400 | 409; error: string };

const intentOf = (o: RefundableOrder): string | null => [o.stripe_payment_intent_id, o.payment_intent_id].find(x => x?.startsWith('pi_')) ?? null;

/** Written in `refund_error` while Stripe holds a refund back because the account has too little in it. The admin panel knows it. */
export const HELD = 'insufficient_funds';
const isDead = (r: Stripe.Refund) => r.status === 'failed' || r.status === 'canceled';
interface Asked { id: string; held: boolean }
const read = (r: Stripe.Refund): Asked => {
    if (isDead(r)) throw new Error(`The bank did not take it back: ${r.failure_reason ?? r.status}`);
    return { id: r.id, held: r.status === 'pending' && r.pending_reason === 'insufficient_funds' };
};
/**
 * Asks Stripe for the refund, or how the one it already has (`before`) is getting on. The key is the same for every attempt until
 * one is refused, because Stripe repeats its first answer to a key for a day, also when that was a refusal.
 */
const askStripe = async (paymentIntentId: string, about: Record<string, string>, key: string, before?: string | null): Promise<Asked> => {
    if (before?.startsWith('re_')) {
        const known = await getStripe().refunds.retrieve(before);
        if (!isDead(known)) return read(known);
    }
    try {
        return read(await getStripe().refunds.create({ payment_intent: paymentIntentId, metadata: about }, { idempotencyKey: key }));
    } catch (err) {
        if ((err as Stripe.errors.StripeError).code !== 'charge_already_refunded') throw err;
        const { data } = await getStripe().refunds.list({ payment_intent: paymentIntentId, limit: 10 }), alive = data.find(r => !isDead(r));
        return alive ? read(alive) : { id: 'refunded_before', held: false };
    }
};
const failuresOf = async (orderId: string): Promise<number> => {
    const { count } = await supabase.from('order_timeline').select('id', { count: 'exact', head: true }).eq('order_id', orderId).eq('event_type', 'refund_failed');
    return count ?? 0;
};

/** Sends the money of an order that already says "refunded". True when it is on its way. */
export const sendRefund = async (order: RefundableOrder): Promise<boolean> => {
    const intent = intentOf(order), now = new Date().toISOString();
    try {
        if (order.transferred_to_seller) throw new Error('The money was already sent to the seller');
        if (!intent) throw new Error('The order has no payment to refund');
        const refund = await askStripe(intent, { order_id: order.id }, `order_refund_${order.id}_${await failuresOf(order.id)}`, order.refund_id);
        if (refund.held) {
            // Stripe sends it by itself once there is enough; until then the order stays on the list and is looked at every hour.
            await supabase.from('orders').update({ refund_id: refund.id, refund_error: HELD, updated_at: now }).eq('id', order.id);
            if (order.refund_id !== refund.id) await supabase.from('order_timeline').insert({ order_id: order.id, event_type: 'refund_held', description: `Refund ${refund.id} waits: the Stripe balance is too low`, metadata: { refund_id: refund.id, payment_intent: intent } });
            return false;
        }
        await supabase.from('orders').update({ escrow_status: 'refunded', refund_id: refund.id, refunded_at: now, refund_error: null, updated_at: now }).eq('id', order.id);
        await supabase.from('order_timeline').insert({ order_id: order.id, event_type: 'refund_sent', description: `Refund ${refund.id}`, metadata: { refund_id: refund.id, payment_intent: intent } });
        return true;
    } catch (err) {
        const why = String((err as Error)?.message ?? err).slice(0, 500);
        console.error('[Refund] order', order.id, why);
        await supabase.from('orders').update({ refund_error: why, updated_at: now }).eq('id', order.id);
        await supabase.from('order_timeline').insert({ order_id: order.id, event_type: 'refund_failed', description: `Refund failed: ${why}`, metadata: { payment_intent: intent } });
        return false;
    }
};

const settleListing = async (productId: string, what: AfterRefund): Promise<void> => {
    if (what === 'keep') return;
    const { data: product } = await supabase.from('products').select('id, status, review_note').eq('id', productId).maybeSingle();
    // Only a payment took it off sale; whatever its seller or support did meanwhile stays.
    if (!product || product.status !== 'sold' || isPausedBySeller(product)) return;
    const { data: others } = await supabase.from('orders').select('id').eq('product_id', productId)
        .in('status', ['escrow_held', 'shipped', 'delivered', 'completed', 'completed_pending_payout', 'disputed']).limit(1);
    if (others && others.length > 0) return;
    const change = what === 'pause' ? { status: 'inactive', review_note: pausedNote(product.review_note) } : { status: 'active' };
    await supabase.from('products').update({ ...change, updated_at: new Date().toISOString() }).eq('id', productId).eq('status', 'sold');
};

/** Ends a paid order that was not handed over and gives the money back. */
export const refundOrder = async (order: RefundableOrder, how: {
    /** null when it happens by itself. */
    actorId: string | null;
    because: CloseReason;
    listing: AfterRefund;
    note?: string | null;
}): Promise<RefundOutcome> => {
    if (order.payment_method !== 'online' || !isPaymentSettled(order)) return { ok: false, code: 400, error: 'Nothing was paid online for this order' };
    if (!isOrderStatus(order.status)) return { ok: false, code: 400, error: `Unknown order status "${order.status}"` };
    const outcome = await transitionOrder({
        orderId: order.id, from: order.status as OrderStatus, to: 'refunded',
        patch: { escrow_status: REFUND_PENDING, closes_at: null, reminded_at: null, cancel_asked_at: null, closed_reason: how.because },
        // Not while the same order is being paid out (escrowReleaseService holds `confirmed_at` meanwhile).
        where: q => q.or(`confirmed_at.is.null,confirmed_at.lt.${new Date(Date.now() - LOCK_TTL_MS).toISOString()}`),
        timeline: { event_type: 'refunded', description: `Refunded: ${how.because}${how.note ? ` (${how.note})` : ''}`, created_by: how.actorId, metadata: { reason: how.because, note: how.note ?? null } },
    });
    if (!outcome.ok) return outcome;
    const paidBack = await sendRefund({ ...order, ...outcome.order } as RefundableOrder);
    if (order.product_id) await settleListing(order.product_id, how.listing);
    tellOrderEvent(order.id, 'refunded', { reason: how.because }, how.actorId);
    return { ok: true, paidBack };
};

/**
 * Money that arrived for an order that was already closed (a card check finished in another window, say) goes straight back.
 * Safe to call again for the same payment. `running`: the order is paid and goes on, and this is a second payment for it;
 * then nothing about the order itself changes.
 */
export const returnLatePayment = async (orderId: string, paymentIntentId: string, amountCents: number, running = false): Promise<boolean> => {
    const { data: before } = await supabase.from('order_timeline').select('metadata').eq('order_id', orderId).eq('event_type', 'late_payment_returned');
    if ((before ?? []).some(b => b.metadata?.payment_intent === paymentIntentId)) return true;
    try {
        const refund = await askStripe(paymentIntentId, { order_id: orderId, late: 'true' }, `late_refund_${paymentIntentId}_${await failuresOf(orderId)}`);
        if (refund.held) {
            await supabase.from('orders').update({ refund_error: HELD, ...(running ? {} : { refund_id: refund.id, stripe_payment_intent_id: paymentIntentId, escrow_status: REFUND_PENDING }) }).eq('id', orderId);
            return true;
        }
        // The page and Stripe's message can both bring it here at once: whoever writes it down tells the buyer.
        const { data: first } = running ? { data: [orderId] }
            : await supabase.from('orders').update({ refund_id: refund.id, refunded_at: new Date().toISOString(), refund_error: null }).eq('id', orderId).is('refund_id', null).select('id');
        if (first?.length) {
            await supabase.from('order_timeline').insert({ order_id: orderId, event_type: 'late_payment_returned', description: `Stripe captured ${amountCents} cents for a closed order; refund ${refund.id}`, metadata: { payment_intent: paymentIntentId, refund_id: refund.id } });
            if (!running) tellOrderEvent(orderId, 'refunded', { reason: 'late', amount: amountCents / 100 });
        }
        return true;
    } catch (err) {
        const why = String((err as Error)?.message ?? err).slice(0, 500);
        console.error('[Refund] late payment', orderId, why);
        // Kept with the order, so the hourly job and support find it.
        await supabase.from('orders').update({ refund_error: why, ...(running ? {} : { stripe_payment_intent_id: paymentIntentId, escrow_status: REFUND_PENDING }) }).eq('id', orderId);
        await supabase.from('order_timeline').insert({ order_id: orderId, event_type: 'refund_failed', description: `Late payment not returned: ${why}`, metadata: { payment_intent: paymentIntentId, late: true } });
        return false;
    }
};

const REFUND_COLUMNS = 'id, status, seller_id, product_id, payment_method, payment_captured, escrow_status, transferred_to_seller, stripe_payment_intent_id, payment_intent_id, refund_id, updated_at';

/** Every hour: refunds that did not go through, or were cut off halfway. */
export const retryRefunds = async (limit = 20): Promise<{ tried: number; sent: number }> => {
    const { data, error } = await supabase.from('orders').select(REFUND_COLUMNS)
        .eq('escrow_status', REFUND_PENDING).lt('updated_at', new Date(Date.now() - LOCK_TTL_MS).toISOString())
        .order('updated_at', { ascending: true }).limit(limit);
    if (error) throw error;
    let sent = 0;
    for (const order of data ?? []) if (await sendAgain(order as RefundableOrder)) sent++;
    return { tried: data?.length ?? 0, sent };
};
/** Nobody has told the buyer yet about a payment that came for a closed order and could not be returned at first. */
const sendAgain = async (order: RefundableOrder): Promise<boolean> => {
    const sent = await sendRefund(order);
    if (sent && order.status === 'cancelled') tellOrderEvent(order.id, 'refunded', { reason: 'late' });
    return sent;
};

/**
 * Once a day: refunds of the last month that Stripe took and the buyer's bank sent back later (a card that no longer exists, say).
 * They go on the list of those that need somebody.
 */
export const recheckRefunds = async (now = Date.now(), limit = 60): Promise<{ checked: number; bounced: number }> => {
    if (new Date(now).getUTCHours() !== 9) return { checked: 0, bounced: 0 };
    const { data, error } = await supabase.from('orders').select('id, refund_id')
        .eq('escrow_status', 'refunded').is('refund_error', null).not('refund_id', 'is', null).gte('refunded_at', new Date(now - 30 * 86_400_000).toISOString())
        .order('refunded_at', { ascending: false }).limit(limit);
    if (error) throw error;
    let bounced = 0;
    for (const order of (data ?? []).filter(o => String(o.refund_id).startsWith('re_'))) {
        try {
            const refund = await getStripe().refunds.retrieve(order.refund_id);
            if (!isDead(refund)) continue;
            bounced++;
            const why = `The bank did not take it back: ${refund.failure_reason ?? refund.status}`;
            await supabase.from('orders').update({ escrow_status: REFUND_PENDING, refund_error: why, updated_at: new Date(now).toISOString() }).eq('id', order.id);
            await supabase.from('order_timeline').insert({ order_id: order.id, event_type: 'refund_failed', description: `Refund ${refund.id} came back: ${why}`, metadata: { refund_id: refund.id } });
        } catch (err) {
            console.error('[Refund] look again', order.id, (err as Error)?.message ?? err);
        }
    }
    return { checked: data?.length ?? 0, bounced };
};

/** From the admin panel: try this one now. */
export const retryRefund = async (orderId: string): Promise<{ ok: boolean; found: boolean }> => {
    const { data } = await supabase.from('orders').select(REFUND_COLUMNS).eq('id', orderId).eq('escrow_status', REFUND_PENDING).maybeSingle();
    return data ? { ok: await sendAgain(data as RefundableOrder), found: true } : { ok: false, found: false };
};
