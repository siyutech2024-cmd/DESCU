import type { Conversation, ConversationLastMessage, Order } from '@/types';
import type { AppNotification } from '@/features/notifications';
import { notificationTarget } from '@/features/notifications/notificationTarget';
import { nextStep, requiresAction, type OrderStep } from '@/features/orders/orderActions';

/**
 * "While you were away": the few things that need the person, most urgent first. Each one leads to
 * the page where it is settled. Nothing is invented: every entry is an order, a chat or a notice.
 */
export type AgentTask =
    | { kind: 'order'; id: string; to: string; product: string; image?: string; step: OrderStep }
    | { kind: 'offer' | 'answer'; id: string; to: string; product: string; image?: string; name: string }
    | { kind: 'message'; id: string; to: string; product: string; image?: string; name: string; count: number }
    /** Something happened to an order, or support wrote: nobody typed it. */
    | { kind: 'news'; id: string; to: string; product: string; image?: string; message: ConversationLastMessage; role: 'buyer' | 'seller' }
    /** `fix`: a listing of this person that the review sent back. */
    | { kind: 'match' | 'price_drop' | 'fix'; id: string; to: string; product: string; image?: string; count: number };

const MAX_TASKS = 3;

export const agentTasks = ({ userId, orders, conversations, notifications }: {
    userId: string;
    orders: Order[];
    conversations: Conversation[];
    notifications: AppNotification[];
}): AgentTask[] => {
    const tasks: AgentTask[] = [];

    for (const o of orders) {
        const step = requiresAction(o, userId) ? nextStep(o, userId) : null;
        if (step) tasks.push({ kind: 'order', id: `o-${o.id}`, to: `/orders?id=${o.id}`, product: o.product?.title ?? '', image: o.product?.images?.[0], step });
    }

    const covered = new Set<string | undefined>(orders.filter(o => requiresAction(o, userId)).map(o => o.id));
    const waiting = conversations
        // What happened to an order stands in the order above.
        .filter(c => !c.hidden && (c.unreadCount ?? 0) > 0 && c.lastMessage && c.lastMessage.senderId !== userId && !(c.lastMessage.messageType === 'order_status' && covered.has(c.orderId)))
        .sort((a, b) => b.lastMessageTime - a.lastMessageTime);
    const base = (c: Conversation) => ({ to: `/chat/${c.id}`, product: c.productTitle, image: c.productImage || undefined, name: c.otherUser.name });
    for (const c of waiting) {
        const type = c.lastMessage!.messageType;
        if (type === 'price_negotiation') tasks.push({ kind: 'offer', id: `c-${c.id}`, ...base(c) });
        else if (type === 'price_negotiation_response') tasks.push({ kind: 'answer', id: `c-${c.id}`, ...base(c) });
    }
    for (const c of waiting) {
        const last = c.lastMessage!, { name: _name, ...rest } = base(c);
        if (last.messageType === 'order_status' || last.messageType === 'system') tasks.push({ kind: 'news', id: `c-${c.id}`, ...rest, message: last, role: c.sellerId === userId ? 'seller' : 'buyer' });
        else if (!last.messageType.startsWith('price_negotiation')) tasks.push({ kind: 'message', id: `c-${c.id}`, ...base(c), count: c.unreadCount ?? 1 });
    }

    for (const n of notifications.filter(n => !n.is_read && n.related_product_id)) {
        if (n.notification_type === 'listing_review' && n.data?.result !== 'approved' && !n.data?.gone) {
            tasks.push({ kind: 'fix', id: `n-${n.id}`, to: notificationTarget(n), product: n.data?.productTitle || n.body, count: Number(n.data?.count) || 1 });
            continue;
        }
        if (n.notification_type !== 'search_match' && n.notification_type !== 'price_drop') continue;
        tasks.push({
            kind: n.notification_type === 'search_match' ? 'match' : 'price_drop',
            id: `n-${n.id}`, to: notificationTarget(n), product: n.body, count: Number(n.data?.count) || 1,
        });
    }
    return tasks.slice(0, MAX_TASKS);
};
