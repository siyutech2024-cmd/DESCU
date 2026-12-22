import { supabase } from '../db/supabase.js';
import { matchComparables, usedPriceFrom, type Comparable, type PriceRange, type UsedPrice } from '../domain/usedPrice.js';

/**
 * Reads what DESCU knows about second-hand prices: completed orders (the price really paid),
 * listings marked as sold, and listings still on sale.
 */

const POOL_LIMIT = 1000;
const FINISHED_ORDERS = ['completed', 'completed_pending_payout'];

interface ProductRow {
    id: string; seller_id: string | null; title: string | null;
    title_es: string | null; title_en: string | null; title_zh: string | null;
    price: number | string; currency: string | null; status: string;
}

export interface FindOptions {
    currency: string;
    /** The listing being priced: never compared with itself. */
    excludeProductId?: string;
    /** This seller's items on sale are not evidence for their own price. */
    excludeSellerId?: string;
}

const loadPool = async ({ currency, excludeProductId, excludeSellerId }: FindOptions): Promise<Comparable[]> => {
    const [listings, orders] = await Promise.all([
        supabase.from('products')
            .select('id, seller_id, title, title_es, title_en, title_zh, price, currency, status')
            .in('status', ['active', 'sold'])
            .is('deleted_at', null)
            .order('created_at', { ascending: false })
            .limit(POOL_LIMIT),
        supabase.from('orders')
            .select('product_id, product_amount, currency, status')
            .in('status', FINISHED_ORDERS)
            .limit(POOL_LIMIT),
    ]);
    if (listings.error) throw listings.error;
    // Prices really paid refine the listing price; without them the listing price is still useful.
    if (orders.error) console.warn('[Price] orders unavailable:', orders.error.message);
    const paid = new Map((orders.data ?? [])
        .filter(o => Number(o.product_amount) > 0 && (o.currency || 'MXN').toUpperCase() === currency)
        .map(o => [o.product_id as string, Number(o.product_amount)]));

    return ((listings.data ?? []) as ProductRow[])
        .filter(p => p.id !== excludeProductId)
        .filter(p => !(excludeSellerId && p.seller_id === excludeSellerId && p.status === 'active'))
        .map(p => ({
            titles: [p.title, p.title_es, p.title_en, p.title_zh].filter((v): v is string => !!v),
            price: paid.get(p.id) ?? Number(p.price),
            currency: (p.currency || 'MXN').toUpperCase(),
            kind: p.status === 'sold' || paid.has(p.id) ? 'sold' as const : 'listed' as const,
            sellerId: p.seller_id,
        }));
};

/** Never throws: pricing is advice, and a database hiccup must not stop a listing. */
export const suggestUsedPrice = async (
    titles: (string | null | undefined)[],
    estimate: Partial<PriceRange> | null,
    options: FindOptions,
): Promise<UsedPrice | null> => {
    const currency = options.currency.toUpperCase();
    let matches: Comparable[] = [];
    try {
        matches = matchComparables(titles.filter((v): v is string => !!v), await loadPool({ ...options, currency }), currency);
    } catch (error) {
        console.error('[Price] comparables failed:', error);
    }
    return usedPriceFrom(matches, estimate, currency);
};
