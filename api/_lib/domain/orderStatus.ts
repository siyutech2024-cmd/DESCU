/**
 * The order state machine.
 *
 * Every write of `orders.status` goes through `transitionOrder()` in
 * services/orderTransitionService.ts, which enforces the graph below with a
 * conditional UPDATE (… WHERE status IN (<from>)). This file only knows the graph;
 * it has no I/O so routes, services and tests can all share it.
 *
 *   pending_payment ──payment──▶ paid | escrow_held
 *        │  └──expiry / either cancels──▶ cancelled
 *        └──(meetup details saved while still unpaid: stays pending_payment)
 *
 *   paid | escrow_held ──▶ meetup_arranged | shipped | completed(_pending_payout) | disputed
 *   paid (cash) ────────▶ cancelled                    (either party, before it is done)
 *   paid (online) ──────▶ refunded                     (cancelled before it was handed over: services/refundService.ts)
 *   meetup_arranged ────▶ meetup_arranged (re-arranged) | completed(_pending_payout) | disputed | cancelled (cash) | refunded (online)
 *   shipped ────────────▶ completed(_pending_payout) | disputed
 *   delivered (legacy) ─▶ completed(_pending_payout) | disputed      nothing writes it any more
 *   disputed ───────────▶ refunded | completed(_pending_payout)      admin ruling
 *   completed_pending_payout ─▶ completed                            manual SPEI recorded
 *   completed / cancelled / refunded                                 terminal
 */

export const ORDER_STATUSES = [
    'pending_payment',
    'paid',
    'escrow_held',
    'meetup_arranged',
    'shipped',
    'delivered',
    'completed_pending_payout',
    'completed',
    'cancelled',
    'disputed',
    'refunded',
] as const;

export type OrderStatus = typeof ORDER_STATUSES[number];

export const isOrderStatus = (v: unknown): v is OrderStatus =>
    typeof v === 'string' && (ORDER_STATUSES as readonly string[]).includes(v);

/** Statuses where the order is waiting for the buyer's money. */
export const AWAITING_PAYMENT_STATUSES: readonly OrderStatus[] = ['pending_payment', 'meetup_arranged'];

/** Paid (or cash) and not yet closed: goods/money are in flight. */
export const IN_FLIGHT_STATUSES: readonly OrderStatus[] = ['paid', 'escrow_held', 'meetup_arranged', 'shipped', 'delivered'];

/** Nothing can happen to these orders any more. */
export const TERMINAL_STATUSES: readonly OrderStatus[] = ['completed', 'cancelled', 'refunded'];

/** The two ways an order finishes successfully. */
export const COMPLETION_STATUSES: readonly OrderStatus[] = ['completed', 'completed_pending_payout'];

const has = (list: readonly OrderStatus[], status: unknown): boolean => (list as readonly string[]).includes(status as string);
export const isAwaitingPayment = (status: unknown): boolean => has(AWAITING_PAYMENT_STATUSES, status);
export const isInFlight = (status: unknown): boolean => has(IN_FLIGHT_STATUSES, status);
export const isTerminal = (status: unknown): boolean => has(TERMINAL_STATUSES, status);
export const isCompletion = (status: unknown): boolean => has(COMPLETION_STATUSES, status);

const COMPLETE_OR_DISPUTE: readonly OrderStatus[] = [...COMPLETION_STATUSES, 'disputed'];

export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
    pending_payment: ['paid', 'escrow_held', 'cancelled'],
    paid: ['meetup_arranged', 'shipped', ...COMPLETE_OR_DISPUTE, 'cancelled', 'refunded'],
    escrow_held: ['meetup_arranged', 'shipped', ...COMPLETE_OR_DISPUTE, 'refunded'],
    // `paid`/`escrow_held` here cover legacy meetup orders arranged before they were paid.
    meetup_arranged: ['meetup_arranged', 'paid', 'escrow_held', ...COMPLETE_OR_DISPUTE, 'cancelled', 'refunded'],
    shipped: COMPLETE_OR_DISPUTE,
    delivered: COMPLETE_OR_DISPUTE,
    disputed: ['refunded', ...COMPLETION_STATUSES],
    completed_pending_payout: ['completed'],
    completed: [],
    cancelled: [],
    refunded: [],
};

export const canTransition = (from: OrderStatus, to: OrderStatus): boolean =>
    ORDER_TRANSITIONS[from]?.includes(to) ?? false;

/** Status a freshly created order starts in. Cash is settled in person, so it is "paid" at once. */
export const initialOrderStatus = (paymentMethod: 'online' | 'cash'): OrderStatus =>
    paymentMethod === 'cash' ? 'paid' : 'pending_payment';

/** How long an unpaid online order stays open. Cards are the only way to pay online, so there is nothing slow to wait for. */
export const ORDER_PAYMENT_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Orders from before `closes_at` were promised two days more than that. */
export const ORDER_EXPIRY_GRACE_MS = 48 * 60 * 60 * 1000;

export interface CancellableOrder {
    status: string;
    order_type?: string | null;
    payment_method?: string | null;
    payment_captured?: boolean | null;
    escrow_status?: string | null;
    buyer_id: string;
    seller_id: string;
    buyer_confirmed_at?: string | null;
    seller_confirmed_at?: string | null;
    cancel_asked_at?: string | null;
}

/**
 * What cancelling does right now for this person:
 *   close   nothing was paid here
 *   refund  the buyer gets everything back at once
 *   ask     a buyer who paid online for a deal in person: the seller says first whether it was handed over
 *           (otherwise somebody could take the thing home and then the money back)
 */
export type CancelWay = 'close' | 'refund' | 'ask';
export const cancelWay = (order: CancellableOrder, actorId: string): { way: CancelWay } | { blocked: string } => {
    const isBuyer = order.buyer_id === actorId;
    if (!isBuyer && order.seller_id !== actorId) return { blocked: 'Not authorized for this order' };
    if (isTerminal(order.status)) return { blocked: `Order cannot be cancelled in status "${order.status}"` };
    if (order.status === 'pending_payment') return order.payment_captured === true ? { blocked: 'The payment is being recorded; reload and try again' } : { way: 'close' };
    if (order.status === 'shipped' || order.status === 'delivered') return { blocked: 'It is already on its way; open a dispute instead' };
    if (!isOrderStatus(order.status) || !canTransition(order.status, order.payment_method === 'online' ? 'refunded' : 'cancelled') || order.status === 'disputed') {
        return { blocked: `Order cannot be cancelled in status "${order.status}"` };
    }
    if (order.buyer_confirmed_at || order.seller_confirmed_at) return { blocked: 'One of you already confirmed the handover; open a dispute instead' };
    if (order.payment_method !== 'online') return { way: 'close' };
    if (order.order_type === 'shipping' || !isBuyer) return { way: 'refund' };
    return order.cancel_asked_at ? { blocked: 'The seller was already asked' } : { way: 'ask' };
};
