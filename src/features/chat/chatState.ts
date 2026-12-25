import type { Conversation, Order } from '@/types';
import { CLOSED_STATUSES, isEnded, requiresAction } from '@/features/orders/orderActions';

/** Why a chat stands among the finished ones. */
export type ChatEnd = 'hidden' | 'done' | 'cancelled' | 'refunded' | 'sold' | 'gone' | 'quiet' | 'empty';
export interface ChatState {
    ended: ChatEnd | null;
    /** Something in it is for this person to answer or do. */
    waits: boolean;
}

const DAY = 86_400_000;
/** Nobody said anything for so long. */
export const QUIET_DAYS = 30;
/** After a cancelled order people may agree on something else; then the chat stays in the list this long. */
const AFTER_CANCEL_DAYS = 7;

/**
 * Whether a chat is still going on. A deal in progress always is; what was sold, taken down, cancelled or forgotten moves to
 * the finished ones by itself, and a new message brings it back.
 */
export const chatState = (chat: Conversation, order: Order | undefined, userId: string, now = Date.now()): ChatState => {
    // Hidden is the reason only when there is no other: showing it again must bring it back to the list.
    if (chat.hidden) return { ended: chatState({ ...chat, hidden: undefined }, order, userId, now).ended ?? 'hidden', waits: false };
    const last = chat.lastMessage, unread = (chat.unreadCount ?? 0) > 0;

    const status = order?.status ?? chat.orderStatus;
    const running = !!status && !(CLOSED_STATUSES as string[]).includes(status) && !(order && isEnded(order));
    if (running) return { ended: null, waits: unread || (!!order && requiresAction(order, userId)) };

    if (!last) return { ended: 'empty', waits: false };
    const quiet = now - last.createdAt;
    if (quiet > QUIET_DAYS * DAY) return { ended: 'quiet', waits: false };
    if (unread) return { ended: null, waits: true };
    if (status === 'completed' || status === 'completed_pending_payout') return { ended: 'done', waits: false };
    const thing = chat.product?.status;
    if (thing === 'sold' || thing === 'gone') return { ended: thing, waits: false };
    // Nothing was written after the order was closed, or not for a week.
    if ((status === 'cancelled' || status === 'refunded') && (last.messageType === 'order_status' || quiet > AFTER_CANCEL_DAYS * DAY)) return { ended: status, waits: false };

    const offer = chat.offer && !chat.offer.over ? chat.offer.status : null;
    const mine = chat.sellerId === userId ? offer === 'pending' : offer === 'countered';
    return { ended: null, waits: mine };
};

/** Chats that wait for this person, plus the orders that do and have no chat among them: the number in the menu. */
export const waitingCount = (chats: Conversation[], orders: Order[], userId: string, now = Date.now()): number => {
    const byId = new Map(orders.map(o => [o.id, o]));
    const waiting = chats.filter(c => chatState(c, byId.get(c.orderId ?? ''), userId, now).waits);
    const covered = new Set(waiting.map(c => c.orderId));
    return waiting.length + orders.filter(o => requiresAction(o, userId) && !covered.has(o.id)).length;
};
