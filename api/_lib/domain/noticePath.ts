/** Where a notice leads. Apart from its words (noticeWords.ts), so the app can follow one without loading all of them. */
export interface NoticeTarget { type: string; data?: Record<string, any> | null; orderId?: string | null; conversationId?: string | null; productId?: string | null; /** What the notice is about; for a search, the words. */ about?: string | null }
export const noticePath = ({ type, data, orderId, conversationId, productId, about }: NoticeTarget): string => {
    if (type === 'verification_result') return '/profile?verify=1';
    if (type === 'order_event') return orderId ? `/orders?id=${orderId}` : `/orders?role=${data?.role === 'seller' ? 'seller' : 'buyer'}`;
    if (type === 'listing_review' && (data?.count || data?.result !== 'approved')) return productId && !data?.gone ? `/ventas?id=${productId}` : '/ventas';
    if (type === 'offer_event' && data?.event === 'ships_yes' && productId) return `/product/${productId}?checkout=1`;
    // Several at once: all of them, not only the first.
    if (type === 'search_match' && Number(data?.count) > 1 && about?.trim()) return `/buscar?q=${encodeURIComponent(about.trim().slice(0, 120))}&sort=newest`;
    if (conversationId) return `/chat/${conversationId}`;
    if (orderId) return `/orders?id=${orderId}`;
    return productId ? `/product/${productId}` : '/notifications';
};
