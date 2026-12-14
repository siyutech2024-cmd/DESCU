import type { AppNotification } from './useNotifications';

type T = (key: string, params?: Record<string, string | number>) => string;

/**
 * Localized title for a notification from its type + data; falls back to the stored
 * Spanish title for types this build does not know.
 */
export const notificationTitle = (n: AppNotification, t: T): string => {
    const d = n.data ?? {};
    const key = (() => {
        switch (n.notification_type) {
            case 'price_drop': return 'notif.price_drop';
            case 'search_match': return 'notif.search_match';
            case 'order_event': return d.event && d.role ? `notif.order.${d.event}.${d.role}` : null;
            case 'offer_event': return d.event ? `notif.offer.${d.event}` : null;
            case 'listing_review': return d.result ? `notif.listing.${d.result}` : null;
            case 'promotion_event': return d.event ? `notif.promo.${d.event}` : null;
            case 'verification_result': return d.result ? `notif.verify.${d.result}` : null;
            default: return null;
        }
    })();
    if (!key) return n.title;
    const text = t(key, { price: d.price ?? '',count:d.count??1,currency:d.currency??'' });
    // t() returns the key (or [key] in dev) when missing: use the stored title then.
    return text === key || text === `[${key}]` ? n.title : text;
};

/** Where tapping a notification takes you. */
export const notificationTarget = (n: AppNotification): string | null => {
    if (n.notification_type === 'verification_result') return '/profile?verify=1';
    if (n.related_order_id) return '/orders?id='+n.related_order_id;
    if (n.notification_type === 'order_event') return n.data?.role === 'seller' ? '/orders?role=seller' : '/orders?role=buyer';
    if (n.related_conversation_id) return `/chat/${n.related_conversation_id}`;
    if (n.related_product_id) return `/product/${n.related_product_id}`;
    return null;
};
