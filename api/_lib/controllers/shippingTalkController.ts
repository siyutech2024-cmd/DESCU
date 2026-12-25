import { supabase } from '../db/supabase.js';
import { listingCurrency, onlinePaymentBlockReason } from '../domain/orders.js';
import { asyncHandler, badRequest, conflict, forbidden, notFound, parseBody, parseParams } from '../lib/http.js';
import { isUuid } from '../lib/uuid.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';
import { otherOf, type ConversationRow } from '../services/chatListService.js';
import { isBlockedBetween } from '../services/moderationService.js';
import { createNotifications } from '../services/notificationService.js';
import { ConversationIdParamSchema, ShippingTalkSchema } from '../schemas/chat.js';
import { loadOwnConversation, writeMessage } from './chatController.js';

/**
 * "Can you ship it?" for things that are handed over in person only: the buyer asks with one tap, the seller answers with one,
 * and a yes turns shipping on for the listing, so everybody can pay for it online from then on.
 */
export const ASK_MARK = '"ask":"shipping"';
const content = (answer: 'yes' | 'no' | null) => JSON.stringify({ ask: 'shipping', answer });

interface Question { id: string; conversation_id: string }
/** Questions in these chats that nobody has answered. */
const openQuestions = async (chatIds: string[]): Promise<Question[]> => {
    if (chatIds.length === 0) return [];
    const { data, error } = await supabase.from('messages').select('id, conversation_id, content').in('conversation_id', chatIds)
        .like('content', `%${ASK_MARK}%`).like('content', '%"answer":null%').is('deleted_at', null).limit(100);
    if (error) throw error;
    return (data ?? []) as Question[];
};

/** POST /api/conversations/:conversationId/shipping { action: 'ask' | 'yes' | 'no', text, parcel? } — `text` is what the other person reads. */
export const talkShipping = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { conversationId } = parseParams(ConversationIdParamSchema, req.params);
    const { action, parcel, text } = parseBody(ShippingTalkSchema, req.body);
    const chat = await loadOwnConversation(conversationId, userId);
    const { data: product, error } = await supabase.from('products')
        .select('id, seller_id, title, price, currency, status, deleted_at, delivery_type, no_shipping_at, images').eq('id', chat.product_id).maybeSingle();
    if (error) throw error;
    if (!product) throw notFound('Product not found');
    if (product.status !== 'active' || product.deleted_at) throw badRequest('Product is not available');
    const other = otherOf(chat, userId);
    if (isUuid(other) && await isBlockedBetween(userId, other)) throw forbidden('You cannot message this user');
    const news = { body: product.title ?? '', productId: product.id, data: { productTitle: product.title ?? null, price: Number(product.price), currency: product.currency ?? 'MXN' } };

    if (action === 'ask') {
        if (product.seller_id === userId) throw forbidden('Only the buyer can ask');
        if (product.delivery_type !== 'meetup') throw conflict('Shipping is already possible');
        const blocked = onlinePaymentBlockReason(listingCurrency(product.currency));
        if (blocked) throw badRequest(blocked);
        // Said once to somebody, it holds for everybody.
        if (product.no_shipping_at) return res.json({ success: true, answer: 'no' });
        if ((await openQuestions([chat.id])).length > 0) return res.json({ success: true, answer: null, asked: true });
        const message = await writeMessage(chat, userId, { text, message_type: 'text', content: content(null) }, false);
        await createNotifications([{ ...news, userId: product.seller_id, type: 'offer_event', conversationId: chat.id, data: { ...news.data, event: 'ships_asked', role: 'seller' } }]);
        return res.status(201).json({ success: true, answer: null, message });
    }

    if (product.seller_id !== userId) throw forbidden('Only the seller can answer');
    if (action === 'yes') {
        const { error: turned } = await supabase.from('products')
            .update({ ...(product.delivery_type === 'meetup' ? { delivery_type: 'both' } : {}), ...(parcel ? { parcel } : {}), no_shipping_at: null, updated_at: new Date().toISOString() }).eq('id', product.id);
        if (turned) throw turned;
    } else {
        const { error: said } = await supabase.from('products').update({ no_shipping_at: new Date().toISOString() }).eq('id', product.id);
        if (said) throw said;
    }

    // Everybody who asked about this listing gets the answer, not only the one whose chat is open.
    const { data: chats, error: chatsError } = await supabase.from('conversations').select('id, product_id, user1_id, user2_id, updated_at, deleted_by, deleted_at').eq('product_id', product.id);
    if (chatsError) throw chatsError;
    const asked = await openQuestions((chats ?? []).map(c => c.id));
    const waiting = new Set([chat.id, ...asked.map(q => q.conversation_id)]);
    for (const c of (chats ?? []) as ConversationRow[]) {
        if (!waiting.has(c.id) || (c.user1_id !== userId && c.user2_id !== userId)) continue;
        await writeMessage(c, userId, { text, message_type: 'text', content: content(action) }, false);
        await createNotifications([{ ...news, userId: otherOf(c, userId), type: 'offer_event', conversationId: c.id, data: { ...news.data, event: action === 'yes' ? 'ships_yes' : 'ships_no', role: 'buyer' } }]);
    }
    for (const q of asked) await supabase.from('messages').update({ content: content(action) }).eq('id', q.id);
    res.json({ success: true, answer: action, told: waiting.size });
});
