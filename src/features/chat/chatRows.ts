import type { Conversation, Order } from '@/types';
import { chatState, type ChatEnd } from './chatState';

/**
 * The list as people think of it: what I sell is one row for each thing, with everybody who asks about it; what I want to buy
 * is one row for each seller, with everything I asked them about.
 */
export interface RowChat { chat: Conversation; order?: Order; waits: boolean; ended: ChatEnd | null }
export interface ChatRow {
    id: string;
    sell: boolean;
    /** Those that wait first, then newest first. */
    chats: RowChat[];
    at: number;
    unread: number;
    waits: number;
}
export type Side = 'all' | 'sell' | 'buy';

const newest = (a: RowChat, b: RowChat) => Number(b.waits) - Number(a.waits) || b.chat.lastMessageTime - a.chat.lastMessageTime;

/** What is over is put together the same way, in a list of its own. */
export const chatRows = (chats: Conversation[], orders: Order[], userId: string, now = Date.now()): { live: ChatRow[]; ended: ChatRow[] } => {
    const byId = new Map(orders.map(o => [o.id, o]));
    const rows = new Map<string, ChatRow>(), over = new Map<string, ChatRow>();
    for (const chat of chats) {
        const order = byId.get(chat.orderId ?? ''), state = chatState(chat, order, userId, now), one: RowChat = { chat, order, ...state };
        // Somebody opened a chat with me and wrote nothing: there is nothing to see.
        if (state.ended === 'empty' && chat.buyerId !== userId) continue;
        const sell = chat.sellerId === userId, id = sell ? `s:${chat.productId}` : `b:${chat.otherUser.id}`, list = state.ended ? over : rows;
        const row = list.get(id) ?? { id, sell, chats: [], at: 0, unread: 0, waits: 0 };
        row.chats.push(one);
        row.at = Math.max(row.at, chat.lastMessageTime);
        if (!state.ended) row.unread += chat.unreadCount ?? 0;
        row.waits += Number(state.waits);
        list.set(id, row);
    }
    const live = [...rows.values()], ended = [...over.values()], isHidden = (one: RowChat) => one.ended === 'hidden';
    for (const row of live) row.chats.sort(newest);
    live.sort((a, b) => Number(b.waits > 0) - Number(a.waits > 0) || b.at - a.at);
    // What was hidden by hand comes first: that is what one looks for here.
    for (const row of ended) row.chats.sort((a, b) => Number(isHidden(b)) - Number(isHidden(a)) || newest(a, b));
    ended.sort((a, b) => Number(b.chats.some(isHidden)) - Number(a.chats.some(isHidden)) || b.at - a.at);
    return { live, ended };
};

/** The highest offer that is still open among the people who ask about one thing. */
export const bestOffer = (row: ChatRow): number | null => {
    const open = row.chats.map(c => c.chat.offer).filter(o => o && !o.over && (o.status === 'pending' || o.status === 'accepted')).map(o => o!.price);
    return open.length > 0 ? Math.max(...open) : null;
};
