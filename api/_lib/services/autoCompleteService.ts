import { supabase } from '../db/supabase.js';
import { ONE_SIDED_MS } from '../domain/deadlines.js';
import { confirmBlockReason } from '../domain/orders.js';
import { releaseEscrow } from './escrowReleaseService.js';
import { tellOrderEvent } from './orderTransitionService.js';

/**
 * Orders that would otherwise never finish:
 *  - shipped before orders had `closes_at` (services/deadlineService.ts looks after the others), and the
 *    buyer neither confirmed nor disputed within AUTO_RELEASE_AFTER_SHIPPED_MS
 *    → completed through the normal escrow release (seller gets paid)
 *  - one party confirmed (meetup / cash) and the other stayed silent for AUTO_COMPLETE_AFTER_ONE_CONFIRM_MS
 *    → completed the same way
 * Disputed orders are never touched (their status is 'disputed'). Every completion goes through
 * releaseEscrow, so locking, idempotency and payout rules are exactly those of a manual confirm.
 */
export const AUTO_RELEASE_AFTER_SHIPPED_MS = 7 * 24 * 60 * 60 * 1000;
export const AUTO_COMPLETE_AFTER_ONE_CONFIRM_MS = ONE_SIDED_MS;
/** The buyer gets a reminder this long before the automatic release. */
export const AUTO_RELEASE_REMINDER_MS = 2 * 24 * 60 * 60 * 1000;

export interface AutoCompleteResult {
    shippedReleased: string[];
    oneSidedCompleted: string[];
    reminded: string[];
    skipped: { id: string; reason: string }[];
}

const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();

/** When the order was marked shipped (timeline), falling back to updated_at. */
const shippedAt = async (orderId: string, fallback: string | null): Promise<number> => {
    const { data } = await supabase.from('order_timeline')
        .select('created_at').eq('order_id', orderId).eq('event_type', 'shipped')
        .order('created_at', { ascending: false }).limit(1);
    const at = data?.[0]?.created_at ?? fallback;
    return at ? Date.parse(at) : Date.now();
};

export const autoCompleteOrders = async (limit = 50): Promise<AutoCompleteResult> => {
    const result: AutoCompleteResult = { shippedReleased: [], oneSidedCompleted: [], reminded: [], skipped: [] };

    // 1. Shipped orders past the confirmation window (or close to it → remind the buyer once).
    const { data: shipped, error: shippedError } = await supabase.from('orders')
        .select('*').eq('status', 'shipped').is('closes_at', null)
        .lt('updated_at', iso(AUTO_RELEASE_AFTER_SHIPPED_MS - AUTO_RELEASE_REMINDER_MS))
        .order('updated_at', { ascending: true }).limit(limit);
    if (shippedError) throw shippedError;

    for (const order of shipped ?? []) {
        const age = Date.now() - await shippedAt(order.id, order.updated_at);
        if (age < AUTO_RELEASE_AFTER_SHIPPED_MS) {
            if (age >= AUTO_RELEASE_AFTER_SHIPPED_MS - AUTO_RELEASE_REMINDER_MS && await remindOnce(order.id)) {
                result.reminded.push(order.id);
            }
            continue;
        }
        const blocked = confirmBlockReason(order);
        if (blocked) { result.skipped.push({ id: order.id, reason: blocked }); continue; }
        const outcome = await releaseEscrow(order, {
            actorId: null,
            source: 'auto_release_shipped',
            description: 'El comprador no confirmó ni abrió una disputa en 7 días: pedido completado automáticamente',
        });
        if (outcome.ok) result.shippedReleased.push(order.id);
        else result.skipped.push({ id: order.id, reason: outcome.error });
    }

    // 2. One side confirmed, the other silent.
    const cutoff = iso(AUTO_COMPLETE_AFTER_ONE_CONFIRM_MS);
    const { data: oneSided, error: oneSidedError } = await supabase.from('orders')
        .select('*')
        .in('status', ['paid', 'escrow_held', 'meetup_arranged', 'shipped', 'delivered'])
        .or(`and(buyer_confirmed_at.not.is.null,seller_confirmed_at.is.null,buyer_confirmed_at.lt.${cutoff}),and(seller_confirmed_at.not.is.null,buyer_confirmed_at.is.null,seller_confirmed_at.lt.${cutoff})`)
        .limit(limit);
    if (oneSidedError) throw oneSidedError;

    for (const order of oneSided ?? []) {
        if (result.shippedReleased.includes(order.id)) continue;
        // An online order confirmed only by the seller must not release the buyer's money.
        if (order.payment_method === 'online' && !order.buyer_confirmed_at) {
            result.skipped.push({ id: order.id, reason: 'online order confirmed by seller only' });
            continue;
        }
        const blocked = confirmBlockReason(order);
        if (blocked) { result.skipped.push({ id: order.id, reason: blocked }); continue; }
        const outcome = await releaseEscrow(order, {
            actorId: null,
            source: 'auto_complete_one_sided',
            description: 'Una de las partes confirmó y la otra no respondió en 48 horas: pedido completado automáticamente',
        });
        if (outcome.ok) result.oneSidedCompleted.push(order.id);
        else result.skipped.push({ id: order.id, reason: outcome.error });
    }

    return result;
};

/** Posts the "auto-release soon" reminder into the order's timeline/chat once. */
const remindOnce = async (orderId: string): Promise<boolean> => {
    const { data } = await supabase.from('order_timeline')
        .select('id').eq('order_id', orderId).eq('event_type', 'auto_release_reminder').limit(1);
    if (data && data.length > 0) return false;
    await supabase.from('order_timeline').insert({
        order_id: orderId,
        event_type: 'auto_release_reminder',
        description: 'Confirma la recepción o abre una disputa: en 2 días el pago se liberará al vendedor automáticamente',
    });
    tellOrderEvent(orderId, 'auto_release_reminder');
    return true;
};
