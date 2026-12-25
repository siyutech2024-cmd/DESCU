import { supabase } from '../db/supabase.js';
import { audienceOf, isOrderEvent, isQuiet, sayEvent, type EventFacts } from '../domain/orderEvents.js';
import { computeReleaseAmounts } from '../domain/orders.js';
import { SYSTEM_SENDER } from '../domain/chatMessages.js';
import { createNotifications } from './notificationService.js';

/**
 * What happens to an order is written into the chat of the two people and told to whoever did not do it. The words live in
 * domain/orderEvents.ts; a card carries only the facts, so each reads it in their own language.
 */

/** The chat of these two about this listing, made when it is not there yet. */
export const chatOf = async (order: { product_id: string; buyer_id: string; seller_id: string }): Promise<string | null> => {
    const { data: existing } = await supabase.from('conversations').select('id').eq('product_id', order.product_id)
        .or(`and(user1_id.eq.${order.buyer_id},user2_id.eq.${order.seller_id}),and(user1_id.eq.${order.seller_id},user2_id.eq.${order.buyer_id})`)
        .limit(1).maybeSingle();
    if (existing) return existing.id;
    const { data: created, error } = await supabase.from('conversations')
        .insert({ product_id: order.product_id, user1_id: order.buyer_id, user2_id: order.seller_id }).select('id').single();
    if (error || !created) { console.error('[Order events] no chat:', error?.message); return null; }
    return created.id;
};

const needsAccount = async (sellerId: string): Promise<boolean> => {
    const { data, error } = await supabase.from('sellers').select('bank_clabe, stripe_connect_id').eq('user_id', sellerId).maybeSingle();
    return !error && !data?.bank_clabe && !data?.stripe_connect_id;
};

/** `actorId`: who did it, and so is not told about it; null when it happened by itself. */
export async function notifyOrderStatus(orderId: string, event: string, extra: Record<string, unknown> = {}, actorId: string | null = null): Promise<void> {
    if (!isOrderEvent(event)) { console.warn(`[Order events] unknown event: ${event}`); return; }
    // No embed of the people: orders.buyer_id/seller_id point at auth.users, which PostgREST cannot join to public.users.
    const { data: order, error } = await supabase.from('orders').select('*, product:products(id, title, images)').eq('id', orderId).maybeSingle();
    if (error || !order) { console.error('[Order events] order not found:', error?.message ?? orderId); return; }

    const online = order.payment_method === 'online';
    const facts: EventFacts = {
        orderType: order.order_type, paymentMethod: order.payment_method, currency: order.currency || 'MXN',
        amount: Number(order.total_amount) || null, net: online ? computeReleaseAmounts(order).transferCents / 100 : null,
        until: order.closes_at ?? null, reason: order.closed_reason ?? null,
        ...(online && (event === 'paid' || event === 'completed') ? { noAccount: await needsAccount(order.seller_id) } : {}),
        ...extra,
    };
    const conversationId = await chatOf(order);

    if (conversationId && !isQuiet(event)) {
        const { error: messageError } = await supabase.from('messages').insert({
            conversation_id: conversationId,
            // Written by whoever did it, so it waits for the other one; what happens by itself, or support does, waits for both.
            sender_id: actorId && [order.buyer_id, order.seller_id].includes(actorId) ? actorId : SYSTEM_SENDER,
            text: sayEvent(event, 'buyer', 'es', facts).title,
            message_type: 'order_status',
            content: JSON.stringify({
                ...facts, orderId: order.id, eventType: event, productId: order.product_id, productTitle: order.product?.title ?? '', productImage: order.product?.images?.[0] ?? null,
                buyerId: order.buyer_id, sellerId: order.seller_id, timestamp: new Date().toISOString(),
            }),
            is_read: false,
        });
        if (messageError) console.error('[Order events] card not written:', messageError.message);
        await supabase.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversationId);
    }

    await createNotifications(audienceOf(event, order, actorId).map(({ role, userId, bell, mail }) => ({
        userId, type: 'order_event' as const, bell, push: bell, mail,
        body: order.product?.title ?? '',
        data: { event, role, productTitle: order.product?.title ?? null, facts },
        productId: order.product_id ?? null, conversationId, orderId: order.id,
    })));
}
