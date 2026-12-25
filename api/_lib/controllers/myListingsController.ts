import { supabase } from '../db/supabase.js';
import { listingCurrency, onlinePaymentBlockReason } from '../domain/orders.js';
import { reasonOf } from '../domain/reviewReasons.js';
import { isPausedBySeller, noteBeforePause, pausedNote } from '../domain/sellerPause.js';
import { asyncHandler, parseBody } from '../lib/http.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';
import { BulkProductsSchema } from '../schemas/products.js';
import { loadShippingPrices } from '../services/shippingPriceService.js';
import { heldListings } from './productController.js';

/** A seller's own listings, all of them, and what can be done to many at once. */

const PAGE = 1000, MOST = 5000;
const COLUMNS = 'id, title, title_es, title_en, title_zh, price, currency, images, status, review_note, is_promoted, views_count, delivery_type, parcel, category, city, created_at';

/** GET /api/products/mine — light rows, so that a shop with a thousand listings has them all at once. */
export const listMine = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const rows: Record<string, any>[] = [];
    for (let from = 0; from < MOST; from += PAGE) {
        const { data, error } = await supabase.from('products').select(COLUMNS).eq('seller_id', req.user!.id).is('deleted_at', null)
            .order('created_at', { ascending: false }).order('id').range(from, from + PAGE - 1);
        if (error) throw error;
        rows.push(...(data ?? []));
        if ((data?.length ?? 0) < PAGE) break;
    }
    res.json({
        listings: rows.map(({ review_note, images, ...p }) => {
            const reason = p.status !== 'active' && p.status !== 'sold' ? reasonOf(review_note) : null;
            return { ...p, images: (images ?? []).slice(0, 1), ...(isPausedBySeller({ status: p.status, review_note }) ? { paused: true } : {}), ...(reason ? { reason } : {}) };
        }),
    });
});

type Mine = { id: string; status: string; review_note: string | null; currency: string | null; delivery_type: string | null };
type Why = 'order' | 'status' | 'currency';

/** POST /api/products/bulk { ids, action, parcel? } — what cannot be done to a listing is said, and the others are done. */
export const bulkMine = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id, now = new Date().toISOString();
    const { ids, action, parcel } = parseBody(BulkProductsSchema, req.body);
    const mine: Mine[] = [];
    for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await supabase.from('products').select('id, status, review_note, currency, delivery_type').eq('seller_id', userId).is('deleted_at', null).in('id', ids.slice(i, i + 200));
        if (error) throw error;
        mine.push(...((data ?? []) as Mine[]));
    }
    const skipped: { id: string; why: Why }[] = [];
    const fit = (p: Mine, ok: boolean, why: Why) => { if (!ok) skipped.push({ id: p.id, why }); return ok; };
    const done: string[] = [];
    /** One statement for each group of rows that get the same values; `from` guards against a change in between. */
    const write = async (list: Mine[], change: Record<string, unknown>, from?: string) => {
        for (let i = 0; i < list.length; i += 200) {
            let query = supabase.from('products').update({ ...change, updated_at: now }).in('id', list.slice(i, i + 200).map(p => p.id)).eq('seller_id', userId);
            if (from) query = query.eq('status', from);
            const { data, error } = await query.select('id');
            if (error) throw error;
            done.push(...(data ?? []).map(r => r.id));
        }
    };
    /** Pausing keeps the note each listing had, so rows with the same note go together. */
    const byNote = (list: Mine[]) => [...list.reduce((m, p) => m.set(p.review_note, [...(m.get(p.review_note) ?? []), p]), new Map<string | null, Mine[]>())];

    if (action === 'pause') {
        for (const [note, list] of byNote(mine.filter(p => fit(p, p.status === 'active', 'status')))) await write(list, { status: 'inactive', review_note: pausedNote(note) }, 'active');
    } else if (action === 'resume') {
        const held = await heldListings(mine.map(p => p.id));
        for (const [note, list] of byNote(mine.filter(p => fit(p, isPausedBySeller(p), 'status') && fit(p, !held.has(p.id), 'order')))) await write(list, { status: 'active', review_note: noteBeforePause(note!) }, 'inactive');
    } else if (action === 'delete') {
        const held = await heldListings(mine.map(p => p.id));
        await write(mine.filter(p => fit(p, !held.has(p.id), 'order')), { deleted_at: now, status: 'inactive', is_promoted: false });
    } else {
        const ship = action === 'ship';
        const list = mine.filter(p => fit(p, p.status !== 'sold', 'status') && fit(p, !ship || !onlinePaymentBlockReason(listingCurrency(p.currency)), 'currency'));
        // Those that are only sent stay that way.
        const change = ship ? { no_shipping_at: null, ...(parcel ? { parcel } : {}) } : {};
        await write(list.filter(p => ship && p.delivery_type === 'shipping'), change);
        await write(list.filter(p => !(ship && p.delivery_type === 'shipping')), { ...change, delivery_type: ship ? 'both' : 'meetup' });
    }
    res.json({ success: true, done, skipped });
});

/** GET /api/shipping-prices — what a parcel costs, by size (set in the admin panel). */
export const getShippingPrices = asyncHandler(async (_req, res) => {
    const prices = await loadShippingPrices();
    res.set('Cache-Control', 'public, max-age=60, s-maxage=60');
    res.json({ prices });
});
