import { supabase } from '../db/supabase.js';
import { notifyOrderEvent } from './notificationService.js';

/**
 * 订单状态变化时发送聊天通知
 * 确保买卖双方都能在聊天中看到交易进程
 */

// 订单状态消息模板
/** Chat-list preview text (the card itself is localized by the app from `eventType`). Spanish: primary market. */
const ORDER_STATUS_MESSAGES: { [key: string]: { buyer: string; seller: string } } = {
    created: { buyer: 'Pedido realizado', seller: 'Nuevo pedido' },
    paid: { buyer: 'Pago recibido', seller: 'El comprador pagó' },
    escrow_held: { buyer: 'Pago en garantía', seller: 'El comprador pagó (en garantía)' },
    shipped: { buyer: 'Artículo enviado', seller: 'Artículo enviado' },
    meetup_arranged: { buyer: 'Cita acordada', seller: 'Cita acordada' },
    meetup_confirmed: { buyer: 'Cita confirmada', seller: 'Cita confirmada' },
    buyer_confirmed: { buyer: 'Confirmaste la operación', seller: 'El comprador confirmó' },
    seller_confirmed: { buyer: 'El vendedor confirmó', seller: 'Confirmaste la operación' },
    completed: { buyer: 'Pedido completado', seller: 'Pedido completado' },
    cancelled: { buyer: 'Pedido cancelado', seller: 'Pedido cancelado' },
    disputed: { buyer: 'Disputa abierta', seller: 'Disputa abierta' },
    auto_release_reminder: { buyer: 'Confirma la recepción', seller: 'Liberación automática en 2 días' },
};

/**
 * 发送订单状态通知到聊天
 */
export async function notifyOrderStatus(orderId: string, status: string, extraData?: any) {
    try {
        console.log(`[OrderNotification] Sending notification for order ${orderId}, status: ${status}`);

        // 获取订单详情
        // No users embed: orders.buyer_id/seller_id point at auth.users, which PostgREST cannot join to public.users.
        const { data: order, error: orderError } = await supabase
            .from('orders')
            .select('*, product:products(id, title, images)')
            .eq('id', orderId)
            .maybeSingle();

        if (orderError || !order) {
            console.error('[OrderNotification] Order not found:', orderError);
            return;
        }

        // 获取或创建对话
        let conversationId: string;

        // conversations rows are keyed by user1_id/user2_id (either seat may be the buyer)
        const { data: existingConv } = await supabase
            .from('conversations')
            .select('id')
            .eq('product_id', order.product_id)
            .or(`and(user1_id.eq.${order.buyer_id},user2_id.eq.${order.seller_id}),and(user1_id.eq.${order.seller_id},user2_id.eq.${order.buyer_id})`)
            .limit(1)
            .maybeSingle();

        if (existingConv) {
            conversationId = existingConv.id;
        } else {
            // 创建新对话（买家为 user1，卖家为 user2）
            const { data: newConv, error: convError } = await supabase
                .from('conversations')
                .insert({
                    product_id: order.product_id,
                    user1_id: order.buyer_id,
                    user2_id: order.seller_id
                })
                .select('id')
                .single();

            if (convError || !newConv) {
                console.error('[OrderNotification] Failed to create conversation:', convError);
                return;
            }
            conversationId = newConv.id;
        }

        // 获取状态消息（仅用于聊天列表预览文本；卡片本身由前端按 eventType 本地化）
        const messages = ORDER_STATUS_MESSAGES[status];
        if (!messages) {
            console.warn(`[OrderNotification] No message template for status: ${status}`);
            return;
        }

        // 创建订单状态卡片消息内容 —— 字段与前端 OrderStatusMessage 一致，不含任何语言文案
        const cardContent = {
            type: 'order_status',
            orderId: order.id,
            eventType: status,
            status,
            productId: order.product_id,
            productTitle: order.product?.title || '',
            productImage: order.product?.images?.[0] ?? null,
            amount: order.total_amount,
            totalAmount: order.total_amount,
            currency: order.currency || 'MXN',
            orderType: order.order_type,
            paymentMethod: order.payment_method,
            buyerId: order.buyer_id,
            sellerId: order.seller_id,
            timestamp: new Date().toISOString(),
            ...extraData
        };

        // 发送系统消息到聊天
        const { error: msgError } = await supabase.from('messages').insert({
            conversation_id: conversationId,
            sender_id: order.buyer_id, // 使用买家ID作为发送者（系统消息）
            text: `📋 ${messages.buyer}`,
            message_type: 'order_status',
            content: JSON.stringify(cardContent),
            is_read: false
        });

        await supabase.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversationId);

        // The bell: the party who did not act hears about it even when the chat is closed.
        await notifyOrderEvent({ ...order, productTitle: order.product?.title ?? null }, status, conversationId);

        if (msgError) {
            console.error('[OrderNotification] Failed to send message:', msgError);
            return;
        }

        console.log(`[OrderNotification] Successfully sent notification for order ${orderId}`);
    } catch (error) {
        console.error('[OrderNotification] Error:', error);
    }
}

/**
 * 发送议价通知
 */
export async function notifyNegotiation(conversationId: string, type: 'proposed' | 'accepted' | 'rejected' | 'countered', data: any) {
    try {
        const messages = {
            proposed: `💰 买家出价 $${data.proposedPrice}，等待您的回复`,
            accepted: `✅ 卖家接受了您的出价 $${data.finalPrice}！`,
            rejected: `❌ 卖家拒绝了您的出价`,
            countered: `🔄 卖家还价 $${data.counterPrice}`
        };

        const { error } = await supabase.from('messages').insert({
            conversation_id: conversationId,
            sender_id: data.senderId,
            text: messages[type],
            message_type: 'price_negotiation',
            content: JSON.stringify(data),
            is_read: false
        });

        if (error) {
            console.error('[NegotiationNotification] Failed:', error);
        }
    } catch (error) {
        console.error('[NegotiationNotification] Error:', error);
    }
}
