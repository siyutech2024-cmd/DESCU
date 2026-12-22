import type { Order } from '@/types';

/** What one side of an order has to do next. */
export type OrderStep = 'pay' | 'proposal' | 'arrange' | 'ship' | 'receive' | 'meet';

const OPEN: Order['status'][] = ['pending_payment', 'paid', 'escrow_held', 'meetup_arranged'];

/** What `userId` has to do on this order right now; null when it is over or waits for the other side. */
export const nextStep = (order: Order, userId: string): OrderStep | null => {
    const isBuyer = order.buyer_id === userId;
    const isSeller = order.seller_id === userId;
    if (!isBuyer && !isSeller) return null;

    if (isBuyer && order.payment_method === 'online' && order.status === 'pending_payment') return 'pay';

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

export const requiresAction = (order: Order, userId: string): boolean => nextStep(order, userId) !== null;
