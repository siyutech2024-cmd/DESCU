import type { Conversation, Order } from '@/types';
import { nextStep, type OrderStep } from '@/features/orders/orderActions';
import { nicePrice } from '../../../api/_lib/domain/usedPrice';
import type { MyListing } from './useMyListings';

/** The one thing worth saying about a listing right now, and the step it leads to. */
export type SaleNote =
    | { kind: 'order'; to: string; step: OrderStep }
    | { kind: 'offer'; to: string; name: string }
    | { kind: 'messages'; to: string; count: number }
    | { kind: 'review' }
    | { kind: 'rejected' }
    | { kind: 'stale'; months: number; price: number }
    | { kind: 'assistant'; floor: number | null }
    | null;

const DAY = 86_400_000;
export const STALE_DAYS = 30;

export const needsAnswer = (note: SaleNote) => note?.kind === 'order' || note?.kind === 'offer' || note?.kind === 'messages';

export const saleNote = (p: MyListing, ctx: {
    userId: string;
    orders: Order[];
    conversations: Conversation[];
    assistant?: { enabled: boolean; floorPrice: number | null; negotiate: boolean };
    now?: number;
}): SaleNote => {
    for (const o of ctx.orders) {
        const step = o.product_id === p.id && o.seller_id === ctx.userId ? nextStep(o, ctx.userId) : null;
        if (step) return { kind: 'order', to: `/orders?id=${o.id}`, step };
    }

    const waiting = ctx.conversations.filter(c => c.productId === p.id && (c.unreadCount ?? 0) > 0 && c.lastMessage?.senderId !== ctx.userId);
    const offer = waiting.find(c => c.lastMessage?.messageType === 'price_negotiation');
    if (offer) return { kind: 'offer', to: `/chat/${offer.id}`, name: offer.otherUser.name };
    if (waiting.length > 0) return { kind: 'messages', to: waiting.length === 1 ? `/chat/${waiting[0].id}` : '/chat', count: waiting.reduce((n, c) => n + (c.unreadCount ?? 0), 0) };

    if (p.paused || p.status === 'sold') return null;
    if (p.status === 'pending_review') return { kind: 'review' };
    if (p.status !== 'active') return { kind: 'rejected' };

    const days = ((ctx.now ?? Date.now()) - p.createdAt) / DAY;
    const lower = nicePrice(Number(p.price) * 0.9, p.currency);
    if (days >= STALE_DAYS && lower < Number(p.price)) return { kind: 'stale', months: Math.max(1, Math.round(days / 30)), price: lower };
    if (ctx.assistant?.enabled) return { kind: 'assistant', floor: ctx.assistant.negotiate ? ctx.assistant.floorPrice : null };
    return null;
};
