import { supabase } from '../db/supabase.js';
import { reasonOf } from '../domain/reviewReasons.js';
import { createNotifications, type NewNotification } from './notificationService.js';

/** Tells sellers what support or the review decided about their listings. */
export interface ListingBefore { id: string; title: string | null; seller_id: string | null; status: string | null }
export type ListingNews = 'approved' | 'flagged' | 'delisted';

export const listingsBefore = async (ids: string[]): Promise<ListingBefore[]> =>
    ((await supabase.from('products').select('id, title, seller_id, status').in('id', ids)).data ?? []).map(({ id, title, seller_id, status }) => ({ id, title, seller_id, status }));

/** null when the change is no news: the seller's own doing, or nothing a buyer would notice. */
export const newsOf = (before: string | null, after: string): ListingNews | null => {
    if (before === after) return null;
    if (after === 'active') return before && ['pending_review', 'rejected', 'inactive'].includes(before) ? 'approved' : null;
    if (!['inactive', 'rejected', 'deleted'].includes(after)) return null;
    return before === 'pending_review' ? 'flagged' : before === 'active' ? 'delisted' : null;
};

/** More than this many of one seller at once are told in one sentence. */
const ONE_BY_ONE = 3;

export const tellListings = async (before: ListingBefore[], after: string, how: { note?: string | null; by?: string | null } = {}): Promise<void> => {
    const reason = reasonOf(how.note);
    const told = before.flatMap(p => {
        const result = newsOf(p.status, after);
        // Whoever decides about their own listing knows.
        return result && p.seller_id && p.seller_id !== how.by ? [{ ...p, seller_id: p.seller_id, result }] : [];
    });
    const groups = new Map<string, typeof told>();
    for (const p of told) groups.set(`${p.seller_id} ${p.result}`, [...(groups.get(`${p.seller_id} ${p.result}`) ?? []), p]);
    const items = [...groups.values()].flatMap((list): NewNotification[] => {
        const data = { result: list[0].result, reason, ...(after === 'deleted' ? { gone: true } : {}) };
        return list.length > ONE_BY_ONE
            ? [{ userId: list[0].seller_id, type: 'listing_review', body: '', data: { ...data, count: list.length } }]
            : list.map(p => ({ userId: p.seller_id, type: 'listing_review', body: p.title ?? '', productId: p.id, data: { ...data, productTitle: p.title } }));
    });
    if (items.length > 0) await createNotifications(items);
};
