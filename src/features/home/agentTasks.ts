import type { Conversation, Order } from '@/types';
import type { AppNotification } from '@/features/notifications';
import { nextStep, type OrderStep } from '@/features/orders/orderActions';

/**
 * "While you were away": the few things that need the person, most urgent first. Each one leads to
 * the page where it is settled. Nothing is invented: every entry is an order, a chat or a notice.
 */
export type AgentTask =
    | { kind: 'order'; id: string; to: string; product: string; image?: string; step: OrderStep }
    | { kind: 'offer' | 'answer'; id: string; to: string; product: string; image?: string; name: string }
    | { kind: 'message'; id: string; to: string; product: string; image?: string; name: string; count: number }
    | { kind: 'match' | 'price_drop'; id: string; to: string; product: string; image?: string; count: number };

const MAX_TASKS = 3;

export const agentTasks = ({ userId, orders, conversations, notifications }: {
    userId: string;
    orders: Order[];
    conversations: Conversation[];
    notifications: AppNotification[];
}): AgentTask[] => {
    const tasks: AgentTask[] = [];

    for (const o of orders) {
        const step = nextStep(o, userId);
        if (step) tasks.push({ kind: 'order', id: `o-${o.id}`, to: `/orders?id=${o.id}`, product: o.product?.title ?? '', image: o.product?.images?.[0], step });
    }

    const waiting = conversations
        .filter(c => (c.unreadCount ?? 0) > 0 && c.lastMessage && c.lastMessage.senderId !== userId)
        .sort((a, b) => b.lastMessageTime - a.lastMessageTime);
    const base = (c: Conversation) => ({ to: `/chat/${c.id}`, product: c.productTitle, image: c.productImage || undefined, name: c.otherUser.name });
    for (const c of waiting) {
        const type = c.lastMessage!.messageType;
        if (type === 'price_negotiation') tasks.push({ kind: 'offer', id: `c-${c.id}`, ...base(c) });
        else if (type === 'price_negotiation_response') tasks.push({ kind: 'answer', id: `c-${c.id}`, ...base(c) });
    }
    for (const c of waiting) {
        if (!c.lastMessage!.messageType.startsWith('price_negotiation')) tasks.push({ kind: 'message', id: `c-${c.id}`, ...base(c), count: c.unreadCount ?? 1 });
    }

    for (const n of notifications.filter(n => !n.is_read && n.related_product_id)) {
        if (n.notification_type !== 'search_match' && n.notification_type !== 'price_drop') continue;
        tasks.push({
            kind: n.notification_type === 'search_match' ? 'match' : 'price_drop',
            id: `n-${n.id}`, to: `/product/${n.related_product_id}`, product: n.body, count: Number(n.data?.count) || 1,
        });
    }
    return tasks.slice(0, MAX_TASKS);
};
