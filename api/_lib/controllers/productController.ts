import type { Request } from 'express';
import { supabase } from '../db/supabase.js';
import { t } from '../utils/i18n.js';
import { HttpError, asyncHandler, conflict, forbidden, notFound, parseBody, parseParams, parseQuery, unauthorized } from '../lib/http.js';
import { resolveViewer, type AuthenticatedRequest } from '../middleware/userAuth.js';
import { CreateProductSchema, ListProductsQuerySchema, ProductIdParamSchema, REVIEWED_PRODUCT_FIELDS, UpdateOwnProductSchema, UpdateOwnProductStatusSchema, type ListProductsQuery, type ProductSort } from '../schemas/products.js';
import { categoryVariants, normalizeCategory } from '../domain/categories.js';
import { isForgotten } from '../domain/deadlines.js';
import { currencyForCountry } from '../domain/markets.js';
import { isPausedBySeller, noteBeforePause, pausedNote } from '../domain/sellerPause.js';
import { reviewSoon } from '../services/auditService.js';
import { endOffer } from '../services/negotiationService.js';
import { closeCompetingOrders } from '../services/orderTransitionService.js';

/** users.verified_at is set by an approved identity review (column absent before the 2026-12-04 migration → false). */
const isUserVerified = async (userId: string): Promise<boolean> => {
    const { data, error } = await supabase.from('users').select('verified_at').eq('id', userId).maybeSingle();
    return !error && !!data?.verified_at;
};

export const createProduct = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const user = req.user; // Set by requireAuth
    if (!user) throw unauthorized();

    const body = parseBody(CreateProductSchema, req.body);

    const productData = {
        seller_id: user.id, // Enforce authenticated user ID
        seller_name: body.seller_name?.trim() || user.email?.split('@')[0] || 'Unknown',
        // Email comes from the verified auth user, never from the request body
        seller_email: user.email || '',
        seller_avatar: typeof body.seller_avatar === 'string' ? body.seller_avatar : null,
        // Verification is an admin-granted attribute (identity review); clients cannot self-award it
        seller_verified: await isUserVerified(user.id),
        condition: body.condition ?? null,
        title: body.title,
        description: body.description || '',
        price: body.price,
        // Priced in the market's currency where the item is (a client cannot list Mexican items in yen).
        currency: currencyForCountry(body.country || 'MX'),
        images: body.images || [],
        category: normalizeCategory(body.category),
        subcategory: body.subcategory || null,
        source_language: body.source_language || 'es',
        delivery_type: body.delivery_type || 'both',
        ...(body.parcel ? { parcel: body.parcel } : {}),
        latitude: body.latitude || 0,
        longitude: body.longitude || 0,
        location_name: body.location_name || '',
        country: body.country || 'MX',
        city: body.city || 'Unknown',
        town: body.town || null,
        district: body.district || null,
        location_display_name: body.location_display_name || null,
        status: 'pending_review',
        views_count: 0,
        reported_count: 0,
        is_promoted: false,
    };

    console.log('[Product] Creating product with status:', productData.status);

    // Server-side insert: seller_id, status, is_promoted and seller_verified are set above from
    // the verified user, never from the body (clients have no direct write access to products).
    const { data, error } = await supabase
        .from('products')
        .insert([productData])
        .select()
        .single();
    if (error) throw error;

    // Search engines hear of it when it is approved: until then its page does not exist for them.
    if (data?.id) reviewSoon(data.id);

    res.status(201).json(data);
});

/**
 * The seller's email and the internal review note never leave the API. What a seller needs from
 * the note, that they paused the listing themselves, is sent as `paused`.
 */
export const publicProduct = <T extends { seller_email?: unknown; review_note?: unknown; status?: unknown; latitude?: unknown; longitude?: unknown }>(row: T) => {
    const { seller_email: _email, review_note: _note, ...rest } = row;
    // To about a kilometre, as new listings are stored: enough for a distance, too little to find a home.
    for (const side of ['latitude', 'longitude'] as const) if (typeof rest[side] === 'number') (rest as Record<string, unknown>)[side] = Math.round((rest[side] as number) * 100) / 100;
    return isPausedBySeller(row as { status?: string; review_note?: string }) ? { ...rest, paused: true } : rest;
};

/** Listing statuses anyone may see. Everything else (pending_review, inactive, rejected…) is owner/admin only. */
export const PUBLIC_PRODUCT_STATUSES = ['active', 'sold'] as const;
const isPublicStatus = (status: unknown) => (PUBLIC_PRODUCT_STATUSES as readonly unknown[]).includes(status);

/**
 * Which statuses the list may return.
 *  - no `status`: the public feed → active only
 *  - the seller's own listings (`seller_id` = caller) or an admin: whatever was asked ('all' = no filter)
 *  - anyone else: the requested status(es) intersected with the public ones
 *    (so `status=all` → active + sold, `status=pending_review` → nothing)
 */
export const allowedListStatuses = (
    requested: string | undefined,
    canSeePrivate: boolean,
): string[] | null => {
    if (!requested) return ['active'];
    if (canSeePrivate) return requested === 'all' ? null : [requested];
    if (requested === 'all') return [...PUBLIC_PRODUCT_STATUSES];
    return isPublicStatus(requested) ? [requested] : [];
};

export const getProducts = asyncHandler<Request>(async (req, res) => {
    const query = parseQuery(ListProductsQuerySchema, req.query);
    const { limit, offset, status, seller_id, category } = query;

    // The public feed (no seller, no explicit status) goes through the search function:
    // full-text search, filters, distance and sorting happen in the database, over every listing.
    if (!seller_id && (!status || status === 'active')) {
        const searched = await searchProducts(query);
        if (searched) return res.json(searched.map(publicProduct));
        // Only an unfiltered request can safely fall back to the legacy listing.
        if (query.q || query.max_price != null || query.min_price != null || query.delivery || query.radius_km || query.sort || query.country || query.lat != null) {
            throw new HttpError(503,'Search unavailable');
        }
    }

    const viewer = status && status !== 'active' ? await resolveViewer(req) : null;
    const canSeePrivate = !!viewer && (viewer.isAdmin || (!!seller_id && seller_id === viewer.id));
    const statuses = allowedListStatuses(status, canSeePrivate);
    if (statuses && statuses.length === 0) return res.json([]);

    let listing = supabase
        .from('products')
        .select('*')
        .is('deleted_at', null);

    if (seller_id) listing = listing.eq('seller_id', seller_id);
    // Category: stored spellings vary (Electronics / electronics / real_estate …), match all of them.
    if (category && category !== 'all') listing = listing.in('category', categoryVariants(category));
    if (statuses) listing = listing.in('status', statuses);

    // Supabase range is inclusive [start, end]
    const { data, error } = await listing
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);
    if (error) throw error;

    // 翻译已通过预翻译字段实现，前端根据语言读取对应字段
    res.json((data || []).map(publicProduct));
});

const MISSING_FUNCTION = new Set(['42883', 'PGRST202']);

/** Default sort: nearest when we know where the viewer is, newest otherwise; relevance when searching. */
export const resolveSort = (q: ListProductsQuery): ProductSort =>
    q.sort ?? (q.q ? 'relevance' : (q.lat !== undefined && q.lng !== undefined ? 'nearest' : 'newest'));

/** Any of several words, in any language, the thing itself first; null when the function is not installed. */
const searchAnyWord = async (q: ListProductsQuery): Promise<Record<string, unknown>[] | null> => {
    const sort = resolveSort(q);
    const { data, error } = await supabase.rpc('search_any', {
        p_terms: [...new Set([...(q.q ? [q.q] : []), ...(q.any ?? [])])],
        p_categories: q.category && q.category !== 'all' ? categoryVariants(q.category) : null,
        p_country: q.country ? q.country.toUpperCase() : null,
        p_lat: q.lat ?? null,
        p_lng: q.lng ?? null,
        p_radius_km: q.lat !== undefined && q.lng !== undefined ? q.radius_km ?? null : null,
        p_min_price: q.min_price ?? null,
        p_max_price: q.max_price ?? null,
        p_delivery: q.delivery ?? null,
        p_sort: sort,
        p_limit: Math.min(q.limit, 100),
        p_offset: q.offset,
    });
    if (error) {
        if (!MISSING_FUNCTION.has(String(error.code))) throw error;
        console.warn('[Products] search_any is not installed; searching with the single word');
        return null;
    }
    return (data ?? []) as Record<string, unknown>[];
};

/** The feed as it opens: new, near, complete and well received together; null when the function is not installed. */
const recommended = async (q: ListProductsQuery): Promise<Record<string, unknown>[] | null> => {
    const { data, error } = await supabase.rpc('products_recommended', {
        p_categories: q.category && q.category !== 'all' ? categoryVariants(q.category) : null, p_country: q.country ? q.country.toUpperCase() : null, p_lat: q.lat ?? null, p_lng: q.lng ?? null,
        p_radius_km: q.lat !== undefined && q.lng !== undefined ? q.radius_km ?? null : null, p_min_price: q.min_price ?? null, p_max_price: q.max_price ?? null, p_delivery: q.delivery ?? null,
        p_limit: Math.min(q.limit, 100), p_offset: q.offset,
    });
    if (!error) return (data ?? []) as Record<string, unknown>[];
    if (!MISSING_FUNCTION.has(String(error.code))) throw error;
    return null;
};

/** Calls public.search_products; returns null when the function is not installed. */
const searchProducts = async (asked: ListProductsQuery): Promise<Record<string, unknown>[] | null> => {
    if (asked.sort === 'recommended' && !asked.q && !asked.any?.length) {
        const feed = await recommended(asked);
        if (feed) return feed;
    }
    const q = asked.sort === 'recommended' ? { ...asked, sort: undefined } : asked;
    if (q.any?.length) {
        const smart = await searchAnyWord(q);
        if (smart) return smart;
    }
    const { data, error } = await supabase.rpc('search_products', {
        p_q: q.q ?? null,
        p_categories: q.category && q.category !== 'all' ? categoryVariants(q.category) : null,
        p_country: q.country ? q.country.toUpperCase() : null,
        p_lat: q.lat ?? null,
        p_lng: q.lng ?? null,
        p_radius_km: q.lat !== undefined && q.lng !== undefined ? q.radius_km ?? null : null,
        p_min_price: q.min_price ?? null,
        p_max_price: q.max_price ?? null,
        p_delivery: q.delivery ?? null,
        p_sort: resolveSort(q),
        p_limit: Math.min(q.limit, 100),
        p_offset: q.offset,
    });
    if (error) {
        if (MISSING_FUNCTION.has(String(error.code))) {
            console.warn('[Products] search_products is not installed; using the plain feed');
            return null;
        }
        throw error;
    }
    return (data ?? []) as Record<string, unknown>[];
};

// Get single product — non-public listings (in review, rejected, deleted) only for their seller or an admin.
export const getProductById = asyncHandler<Request>(async (req, res) => {
    const { id } = parseParams(ProductIdParamSchema, req.params);
    const { data: product, error } = await supabase
        .from('products')
        .select('*')
        .eq('id', id)
        .maybeSingle();
    if (error) throw error;
    if (!product) throw notFound(t(req, 'PRODUCT_NOT_FOUND'));

    if (product.deleted_at || !isPublicStatus(product.status)) {
        const viewer = await resolveViewer(req);
        const allowed = !!viewer && (viewer.isAdmin || viewer.id === product.seller_id);
        if (!allowed) throw notFound(t(req, 'PRODUCT_NOT_FOUND'));
    }

    // 翻译已通过预翻译字段实现，前端根据语言读取对应字段
    res.json(publicProduct(product));
});

/**
 * PATCH /api/products/:id/status — the seller marks their own listing sold, pauses it, or brings it back.
 * A sold or taken-down item goes back to `pending_review` (same path as a new listing), never straight
 * to active. A listing the seller paused was already approved and did not change, so it simply returns.
 */
export const updateOwnProductStatus = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { id } = parseParams(ProductIdParamSchema, req.params);
    const { status, order_id } = parseBody(UpdateOwnProductStatusSchema, req.body);

    const { data: product, error } = await supabase
        .from('products')
        .select('id, seller_id, status, deleted_at, review_note')
        .eq('id', id)
        .maybeSingle();
    if (error) throw error;
    if (!product || product.deleted_at) throw notFound(t(req, 'PRODUCT_NOT_FOUND'));
    if (product.seller_id !== userId) throw forbidden('Only the seller can change this listing');

    const resuming = status === 'active' && isPausedBySeller(product);
    const nextStatus = status === 'sold' ? 'sold' : status === 'paused' ? 'inactive' : resuming ? 'active' : 'pending_review';
    if (status === 'active') {
        // A 'sold' listing may be sold *because* a paid order is in flight — it cannot be relisted under a buyer.
        if ((await heldListings([id])).has(id)) throw conflict('This item has an order in progress and cannot be relisted yet');
    }
    // Conditional on the current status so a stale button cannot flip an admin decision.
    const allowedFrom = status === 'sold' ? ['active', 'pending_review', ...(isPausedBySeller(product) ? ['inactive'] : [])]
        : status === 'paused' ? ['active']
        : ['sold', 'inactive'];
    if (!allowedFrom.includes(product.status)) {
        throw conflict(`Listing is ${product.status}; cannot set it to ${nextStatus}`);
    }
    const note = status === 'paused' ? { review_note: pausedNote(product.review_note) }
        : isPausedBySeller(product) ? { review_note: noteBeforePause(product.review_note) }
        : {};
    let update = supabase
        .from('products')
        .update({ status: nextStatus, ...note, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('seller_id', userId)
        .eq('status', product.status);
    // Coming back without review depends on the marker still being there when the row is written.
    if (resuming) update = update.eq('review_note', product.review_note);
    const { data: updated, error: updateError } = await update.select('id, status').maybeSingle();
    if (updateError) throw updateError;
    if (!updated) throw conflict('The listing changed meanwhile, reload it');
    if (nextStatus === 'pending_review') reviewSoon(id);
    // Everybody else who was about to buy it is told, and nothing of theirs stays open.
    const closed = nextStatus === 'sold' ? await closeCompetingOrders(id, order_id ?? null, 'sold') : [];
    if (nextStatus === 'sold') await endOffersOn(id);
    res.json({ success: true, product: updated, closedOrders: closed.length });
});

/** Offers nobody will answer any more; who made them hears of the sale. Offers from before there was an end stay as they are. */
const endOffersOn = async (productId: string): Promise<void> => {
    const { data } = await supabase.from('price_negotiations').select('id, conversation_id, status')
        .eq('product_id', productId).in('status', ['pending', 'countered']).not('expires_at', 'is', null).is('expired_at', null).limit(100);
    for (const offer of data ?? []) await endOffer(offer);
};

/** States in which an order holds the item. One that waits for a card holds nothing, and one nobody has moved for a month neither. */
const HOLDING = ['paid', 'escrow_held', 'meetup_arranged', 'shipped', 'delivered', 'disputed'];
/** Which of these listings have an order in progress: their terms cannot change and they cannot be deleted. */
export const heldListings = async (ids: string[]): Promise<Set<string>> => {
    const held = new Set<string>();
    for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await supabase.from('orders').select('product_id, status, closes_at, created_at, updated_at, meetup_time')
            .in('product_id', ids.slice(i, i + 200)).in('status', HOLDING).limit(1000);
        if (error) throw error;
        for (const o of data ?? []) if (!isForgotten(o)) held.add(o.product_id);
    }
    return held;
};

const loadOwnListing = async (req: AuthenticatedRequest) => {
    const { id } = parseParams(ProductIdParamSchema, req.params);
    const { data: product, error } = await supabase
        .from('products').select('id, seller_id, status, deleted_at, title, description, images, category, price')
        .eq('id', id).maybeSingle();
    if (error) throw error;
    if (!product || product.deleted_at) throw notFound(t(req, 'PRODUCT_NOT_FOUND'));
    if (product.seller_id !== req.user!.id) throw forbidden('Only the seller can change this listing');
    return product;
};

const hasOpenOrder = async (productId: string): Promise<boolean> => (await heldListings([productId])).has(productId);

/** True when `next` changes a field that the review looked at. */
export const needsNewReview = (current: Record<string, unknown>, next: Record<string, unknown>): boolean =>
    REVIEWED_PRODUCT_FIELDS.some(f => f in next && JSON.stringify(next[f]) !== JSON.stringify(current[f]));

/** PATCH /api/products/:id — seller edits their listing. */
export const updateOwnProduct = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const product = await loadOwnListing(req);
    const changes = parseBody(UpdateOwnProductSchema, req.body);
    if (product.status === 'sold') throw conflict('A sold listing cannot be edited');
    if (await hasOpenOrder(product.id)) throw conflict('This item has an order in progress and cannot be edited');

    const patch: Record<string, unknown> = { ...changes, updated_at: new Date().toISOString() };
    if (changes.category) patch.category = normalizeCategory(changes.category);
    // Whoever turns shipping on takes back "in person only".
    if (changes.delivery_type && changes.delivery_type !== 'meetup') patch.no_shipping_at = null;
    const review = needsNewReview(product, patch);
    if (review) {
        // Text and photos changed: back to review; the stored translations no longer match.
        Object.assign(patch, {
            status: 'pending_review', review_note: null,
            title_es: null, title_en: null, title_zh: null, description_es: null, description_en: null, description_zh: null,
        });
    }
    const { data, error } = await supabase.from('products').update(patch)
        .eq('id', product.id).eq('seller_id', req.user!.id).select().single();
    if (error) throw error;
    if (review) reviewSoon(product.id);
    res.json({ success: true, product: publicProduct(data), needsReview: review });
});

/** DELETE /api/products/:id — seller removes their listing (soft delete; history and orders keep it). */
export const deleteOwnProduct = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const product = await loadOwnListing(req);
    if (await hasOpenOrder(product.id)) throw conflict('This item has an order in progress and cannot be deleted');
    const { error } = await supabase.from('products')
        .update({ deleted_at: new Date().toISOString(), status: 'inactive', is_promoted: false })
        .eq('id', product.id).eq('seller_id', req.user!.id);
    if (error) throw error;
    res.json({ success: true });
});
