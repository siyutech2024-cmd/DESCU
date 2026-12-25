import { supabase } from '../db/supabase.js';
import { noticePath } from '../domain/noticePath.js';
import { isMailed, sayNotice, type NoticeType } from '../domain/noticeWords.js';
import type { EventLang } from '../domain/orderEvents.js';
import { later } from '../lib/later.js';
import { picturePath } from '../domain/pictureNames.js';
import { deliver, type Delivery, type Saying } from './noticeDelivery.js';

/**
 * Notices. Each is a row behind the bell (`notification_type` + facts in `data`, said in the reader's language by
 * domain/noticeWords.ts) and goes to the person's browsers, phone and e-mail (services/noticeDelivery.ts).
 * Writing or sending one never fails the action that caused it.
 */
export type NotificationType = NoticeType;

export interface NewNotification {
    userId: string;
    type: NotificationType;
    /** Spanish, for what this version has no words for; otherwise worked out. */
    title?: string;
    body: string;
    data?: Record<string, unknown>;
    productId?: string | null;
    conversationId?: string | null;
    orderId?: string | null;
    /** false: no row behind the bell (a receipt that only goes by e-mail). */
    bell?: boolean;
    push?: boolean;
    /** Left out: as the kind of notice says. */
    mail?: boolean;
}

const LANGS: EventLang[] = ['es', 'en', 'zh'];
/** How a notice travels: its words, where it leads and what it shows. */
export const deliveryOf = (n: NewNotification): Delivery | null => {
    const words = LANGS.map(l => sayNotice(n.type, n.data, l));
    if (words.some(w => !w)) return null;
    const path = noticePath({ type: n.type, data: n.data, orderId: n.orderId, conversationId: n.conversationId, productId: n.productId, about: n.body });
    return {
        userId: n.userId, kind: `${n.type}_${n.data?.event ?? n.data?.result ?? ''}`.replace(/_$/, ''), path,
        say: Object.fromEntries(LANGS.map((l, i) => [l, words[i]])) as unknown as Saying,
        product: n.type === 'verification_result' ? null : (n.data?.question as string | undefined) ?? (n.data?.productTitle as string | null | undefined) ?? n.body,
        image: n.productId ? `https://descu.ai${picturePath(n.productId, null, 'small')}` : null,
        tag: n.orderId ? `order:${n.orderId}` : n.conversationId ? `chat:${n.conversationId}` : undefined,
        push: n.push !== false && n.type !== 'promotion_event',
        mail: n.mail ?? isMailed(n.type, n.data),
        minor: n.type === 'search_match' || n.type === 'price_drop',
    };
};

export const createNotifications = async (items: NewNotification[]): Promise<void> => {
    const rows = items.filter(n => n.bell !== false).map(n => ({
        user_id: n.userId,
        notification_type: n.type,
        title: (n.title ?? sayNotice(n.type, n.data, 'es')?.title ?? 'DESCU').slice(0, 200),
        body: n.body.slice(0, 1000),
        data: n.data ?? {},
        related_product_id: n.productId ?? null,
        related_conversation_id: n.conversationId ?? null,
        related_order_id: n.orderId ?? null,
        is_read: false,
    }));
    if (rows.length > 0) {
        const { error } = await supabase.from('notifications').insert(rows);
        if (error) console.error('[Notifications] insert failed:', error.message);
    }
    const out = items.map(deliveryOf).filter((d): d is Delivery => d !== null);
    if (out.length > 0) later('Notices', () => deliver(out));
};

export const notify = (item: NewNotification): void => later('Notice', () => createNotifications([item]));

/** For what the database itself found (saved searches, lower prices): the rows are there already, only the telling is missing. */
export const deliverRows = async (since: string, types: NotificationType[]): Promise<number> => {
    const { data, error } = await supabase.from('notifications')
        .select('user_id, notification_type, body, data, related_product_id').in('notification_type', types).gte('created_at', since).limit(500);
    if (error) throw error;
    const list = (data ?? []).map(r => deliveryOf({ userId: r.user_id, type: r.notification_type, body: r.body ?? '', data: r.data ?? {}, productId: r.related_product_id })).filter((d): d is Delivery => d !== null);
    await deliver(list);
    return list.length;
};
