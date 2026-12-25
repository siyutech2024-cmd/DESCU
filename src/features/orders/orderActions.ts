import type { Order } from '@/types';
import { isForgotten } from '../../../api/_lib/domain/deadlines';

/** What one side of an order has to do next. `cancel`: say whether it was handed over, because the buyer wants out. */
export type OrderStep = 'pay' | 'proposal' | 'arrange' | 'ship' | 'receive' | 'meet' | 'cancel';

const OPEN: Order['status'][] = ['pending_payment', 'paid', 'escrow_held', 'meetup_arranged'];

/** What `userId` has to do on this order right now; null when it is over or waits for the other side. */
export const nextStep = (order: Order, userId: string): OrderStep | null => {
    const isBuyer = order.buyer_id === userId;
    const isSeller = order.seller_id === userId;
    // A deal that nobody has moved for a month can still be finished, but it no longer asks for anything.
    if ((!isBuyer && !isSeller) || isForgotten(order)) return null;
    // Until it is paid it is only the buyer's business.
    if (order.payment_method === 'online' && order.status === 'pending_payment') return isBuyer ? 'pay' : null;
    if (order.cancel_asked_at && OPEN.includes(order.status)) return isSeller ? 'cancel' : null;

    const p = order.meetup_proposal;
    if (p && !order.buyer_confirmed_at && !order.seller_confirmed_at && Date.parse(p.time) > Date.now() && OPEN.includes(order.status)) {
        return p.by !== userId ? 'proposal' : null;
    }
    if (isBuyer && (order.status === 'shipped' || order.status === 'delivered')) return 'receive';
    if (order.order_type === 'meetup' && order.status === 'meetup_arranged') {
        return (isBuyer ? order.buyer_confirmed_at : order.seller_confirmed_at) ? null : 'meet';
    }
    if (order.order_type === 'meetup' && (order.status === 'paid' || order.status === 'escrow_held') && !order.meetup_location) return 'arrange';
    if (isSeller && order.order_type === 'shipping' && (order.status === 'paid' || order.status === 'escrow_held')) return 'ship';
    return null;
};

/** An agreed meetup that has not happened yet: nothing to do until then. */
export const isAhead = (order: Order): boolean => !!order.meetup_time && Date.parse(order.meetup_time) > Date.now();
export const requiresAction = (order: Order, userId: string): boolean => {
    const step = nextStep(order, userId);
    return step !== null && !(step === 'meet' && isAhead(order));
};

export const CLOSED_STATUSES: Order['status'][] = ['completed', 'completed_pending_payout', 'cancelled', 'refunded'];
/** Over, or so old and quiet that it stands among what is over. */
export const isEnded = (order: Order): boolean => CLOSED_STATUSES.includes(order.status) || isForgotten(order);
/** What waits for this person first, then what is still going on, then what is over; newest first in each. */
export const waitingFirst = (orders: Order[], userId: string): Order[] => {
    const rank = (o: Order) => (requiresAction(o, userId) ? 0 : isEnded(o) ? 2 : 1);
    return [...orders].sort((a, b) => rank(a) - rank(b));
};
