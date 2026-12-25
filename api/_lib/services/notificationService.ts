import { supabase } from '../db/supabase.js';

/**
 * In-app notifications (the bell). Rows carry a `notification_type` + structured `data`
 * so the app renders them in the reader's language; `title`/`body` hold a Spanish fallback
 * for older clients. Writing a notification never fails the action that caused it.
 *
 * Push / e-mail delivery plug in here later (one place), once a provider key is configured.
 */
export type NotificationType =
    | 'order_event'          // data: { event, role, productTitle }
    | 'offer_event'          // data: { event: proposed|accepted|rejected|countered, price, productTitle }
    | 'listing_review'       // data: { result: approved|flagged|delisted, productTitle, reason? }
    | 'promotion_event'      // data: { event: active|ending|ended, productTitle, endsAt? }
    | 'verification_result'  // data: { result: approved|rejected, reason? }
    | 'search_match';        // data: { count, ids, requestId? }

export interface NewNotification {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    data?: Record<string, unknown>;
    productId?: string | null;
    conversationId?: string | null;
    orderId?: string | null;
}

export const createNotifications = async (items: NewNotification[]): Promise<void> => {
    if (items.length === 0) return;
    const rows = items.map(n => ({
        user_id: n.userId,
        notification_type: n.type,
        title: n.title.slice(0, 200),
        body: n.body.slice(0, 1000),
        data: n.data ?? {},
        related_product_id: n.productId ?? null,
        related_conversation_id: n.conversationId ?? null,
        related_order_id: n.orderId ?? null,
        is_read: false,
    }));
    const { error } = await supabase.from('notifications').insert(rows);
    if (!error) return;
    // Before the 2026-12-04 migration the table has no data/related_order_id columns: retry without them.
    if (error.code === '42703' || error.code === 'PGRST204') {
        const legacy = rows.map(({ data: _d, related_order_id: _o, ...rest }) => rest);
        const retry = await supabase.from('notifications').insert(legacy);
        if (retry.error) console.error('[Notifications] insert failed:', retry.error.message);
        return;
    }
    console.error('[Notifications] insert failed:', error.message);
};

export const notify = (item: NewNotification) => createNotifications([item]).catch(err => console.error('[Notifications]', err));

/** Spanish fallback copy for order events (the app localizes from type + data). */
const ORDER_COPY: Record<string, { buyer: string; seller: string }> = {
    created: { buyer: 'Pedido realizado', seller: 'Tienes un nuevo pedido' },
    paid: { buyer: 'Pago recibido', seller: 'El comprador pagó: envía o acuerda la cita' },
    escrow_held: { buyer: 'Pago protegido en garantía', seller: 'El comprador pagó: envía o acuerda la cita' },
    shipped: { buyer: 'Tu artículo va en camino', seller: 'Marcaste el pedido como enviado' },
    meetup_arranged: { buyer: 'Cita acordada', seller: 'Cita acordada' },
    buyer_confirmed: { buyer: 'Confirmaste la operación', seller: 'El comprador confirmó: confirma tú también' },
    seller_confirmed: { buyer: 'El vendedor confirmó: confirma tú también', seller: 'Confirmaste la operación' },
    completed: { buyer: 'Pedido completado: califica al vendedor', seller: 'Pedido completado: califica al comprador' },
    cancelled: { buyer: 'Pedido cancelado', seller: 'Pedido cancelado' },
    disputed: { buyer: 'Disputa abierta', seller: 'Disputa abierta en tu pedido' },
    auto_release_reminder: { buyer: 'Confirma la recepción: el pago se libera en 2 días', seller: 'El pago se libera en 2 días' },
};

/** Who should hear about an order event (the actor already knows). */
const ORDER_AUDIENCE: Record<string, ('buyer' | 'seller')[]> = {
    created: ['seller'], paid: ['seller'], escrow_held: ['seller'], shipped: ['buyer'],
    meetup_arranged: ['buyer', 'seller'], buyer_confirmed: ['seller'], seller_confirmed: ['buyer'],
    completed: ['buyer', 'seller'], cancelled: ['buyer', 'seller'], disputed: ['buyer', 'seller'],
    auto_release_reminder: ['buyer'],
};

export const notifyOrderEvent = async (order: {
    id: string; buyer_id: string; seller_id: string; product_id?: string | null; productTitle?: string | null;
}, event: string, conversationId?: string | null): Promise<void> => {
    const copy = ORDER_COPY[event];
    const audience = ORDER_AUDIENCE[event];
    if (!copy || !audience) return;
    await createNotifications(audience.map(role => ({
        userId: role === 'buyer' ? order.buyer_id : order.seller_id,
        type: 'order_event' as const,
        title: copy[role],
        body: order.productTitle ?? '',
        data: { event, role, productTitle: order.productTitle ?? null },
        productId: order.product_id ?? null,
        conversationId: conversationId ?? null,
        orderId: order.id,
    })));
};
