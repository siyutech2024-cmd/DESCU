import { z } from 'zod';
import { PARCELS } from '../domain/shippingPrices.js';

/** Client-input schemas for /api/products (productController.ts). */

export const PRODUCT_DELIVERY_TYPES = ['meetup', 'shipping', 'both'] as const;
export const PRODUCT_LANGUAGES = ['zh', 'en', 'es'] as const;
export const PRODUCT_MAX_PRICE = 100_000_000;
export const PRODUCT_MAX_IMAGES = 10;

const optionalText = (max: number) => z.string().max(max).nullable().optional();

/**
 * Body of POST /api/products — the columns the listing form sends (src/features/products/productsApi.ts).
 * `seller_id`, `seller_email` and `seller_verified` are also sent but are deliberately NOT accepted:
 * they come from the verified auth user / are admin-granted. Unknown keys are stripped.
 */
export const CreateProductSchema = z.object({
    condition:z.enum(['new','used']).optional(),
    seller_name: optionalText(200),
    // Avatars can be long provider URLs; truncate like before instead of rejecting the listing.
    seller_avatar: z.string().transform(s => s.slice(0, 2000)).nullable().optional(),
    title: z.string().trim().min(1, 'Missing required fields (title, price)').max(200, 'Title or description too long'),
    description: z.string().max(5000, 'Title or description too long').nullable().optional(),
    price: z.coerce.number().finite().positive('Price must be a positive number').max(PRODUCT_MAX_PRICE, 'Price must be a positive number'),
    currency: optionalText(10),
    images: z.array(z.string().max(2000)).max(PRODUCT_MAX_IMAGES, `Images must be an array of at most ${PRODUCT_MAX_IMAGES} URLs`).optional(),
    category: optionalText(100),
    subcategory: optionalText(100),
    source_language: z.enum(PRODUCT_LANGUAGES).nullable().optional(),
    delivery_type: z.enum(PRODUCT_DELIVERY_TYPES).nullable().optional(),
    parcel: z.enum(PARCELS).nullable().optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    location_name: optionalText(300),
    country: optionalText(100),
    city: optionalText(200),
    town: optionalText(200),
    district: optionalText(200),
    location_display_name: optionalText(500),
});
export type CreateProductInput = z.infer<typeof CreateProductSchema>;

export const PRODUCT_SORTS = ['recommended', 'relevance', 'newest', 'nearest', 'price_asc', 'price_desc'] as const;
export type ProductSort = typeof PRODUCT_SORTS[number];

export const PRODUCTS_DEFAULT_LIMIT = 50;
export const PRODUCTS_MAX_LIMIT = 200;

/**
 * Query for GET /api/products. Missing `limit` → 50, unparsable `limit` → 20 (historical behaviour,
 * kept so existing clients page the same way); capped. `status=all` disables the status filter.
 */
export const ListProductsQuerySchema = z.object({
    limit: z.preprocess(
        v => (v === undefined ? PRODUCTS_DEFAULT_LIMIT : Math.min(parseInt(String(v), 10) || 20, PRODUCTS_MAX_LIMIT)),
        z.number().int().min(1),
    ),
    offset: z.preprocess(v => Math.max(parseInt(String(v), 10) || 0, 0), z.number().int()),
    status: z.string().max(50).optional(),
    seller_id: z.guid().optional(),
    category: z.string().max(60).optional(),
    // Search / feed (public feed only; ignored for seller and status listings)
    q: z.string().trim().max(120).optional().transform(v => v || undefined),
    /** Other words for the same thing, separated by "|": one match is enough. */
    any: z.string().max(600).optional().transform(v => (v ? v.split('|').map(w => w.trim()).filter(Boolean).slice(0, 12) : undefined)),
    lat: z.coerce.number().min(-90).max(90).optional().catch(undefined),
    lng: z.coerce.number().min(-180).max(180).optional().catch(undefined),
    radius_km: z.coerce.number().positive().max(20000).optional().catch(undefined),
    sort: z.enum(PRODUCT_SORTS).optional().catch(undefined),
    min_price: z.coerce.number().min(0).optional().catch(undefined),
    max_price: z.coerce.number().min(0).optional().catch(undefined),
    delivery: z.enum(['meetup', 'shipping']).optional().catch(undefined),
    country: z.string().trim().regex(/^[A-Za-z]{2}$/).optional().catch(undefined),
});
export type ListProductsQuery = z.infer<typeof ListProductsQuerySchema>;

/** Body of POST /api/analyze — a (data-URL or raw) base64 JPEG plus the UI language for the generated copy. */
export const AnalyzeImageSchema = z.object({
    otherImages:z.array(z.string().max(2000000)).max(4).default([]),
    currency:z.string().regex(/^[A-Z]{3}$/).default('MXN'),
    note:z.string().max(500).default(''),
    /** What the seller calls it, and whether they said so with these photos in front of them. */
    named: z.string().trim().max(200).default(''),
    sure: z.boolean().default(false),
    image: z.string().min(1, 'Image data is required').max(15_000_000),
    language: z.enum(PRODUCT_LANGUAGES).optional().catch(undefined),
    /** Answer line by line, each part as soon as it is known. */
    stream: z.boolean().optional(),
});
export type AnalyzeImageInput = z.infer<typeof AnalyzeImageSchema>;

export const ProductIdParamSchema = z.object({ id: z.guid() });

/** Seller-side status changes: mark sold, pause, or bring back (through review unless it was only paused). */
export const UpdateOwnProductStatusSchema = z.object({
    status: z.enum(['sold', 'active', 'paused']),
    /** Sold to the buyer of this order: it goes on, every other open order on the listing is closed. */
    order_id: z.guid().nullable().optional(),
});
export type UpdateOwnProductStatusInput = z.infer<typeof UpdateOwnProductStatusSchema>;

/**
 * PATCH /api/products/:id — the seller edits their own listing. Only these fields; changing the
 * title, description, photos or category sends the listing back through review, price/delivery do not.
 */
export const UpdateOwnProductSchema = z.object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(5000).optional(),
    price: z.coerce.number().finite().positive().max(PRODUCT_MAX_PRICE).optional(),
    images: z.array(z.string().max(2000)).min(1).max(PRODUCT_MAX_IMAGES).optional(),
    category: z.string().max(100).optional(),
    subcategory: z.string().max(100).nullable().optional(),
    delivery_type: z.enum(PRODUCT_DELIVERY_TYPES).optional(),
    parcel: z.enum(PARCELS).nullable().optional(),
}).refine(v => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateOwnProductInput = z.infer<typeof UpdateOwnProductSchema>;

/** Fields whose change needs a new review. */
export const REVIEWED_PRODUCT_FIELDS = ['title', 'description', 'images', 'category'] as const;

export const BULK_ACTIONS = ['pause', 'resume', 'delete', 'ship', 'meet'] as const;
export type BulkAction = typeof BULK_ACTIONS[number];
/** Several of one's own listings at once. `ship`: can be sent too; `meet`: in person only. */
export const BulkProductsSchema = z.object({
    ids: z.array(z.guid()).min(1).max(500),
    action: z.enum(BULK_ACTIONS),
    parcel: z.enum(PARCELS).optional(),
});
