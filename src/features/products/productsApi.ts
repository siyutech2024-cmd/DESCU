import { api } from '@/lib/api/client';
import type { Language } from '@/types';
import type { ApiProduct } from './productMapper';

export const PRODUCTS_PAGE_SIZE = 20;

export interface ListProductsParams {
    language: Language;
    page: number;
    limit?: number;
    sellerId?: string;
    /** Canonical category id, or 'all'. */
    category?: string;
    /** Free-text search, done on the server over every listing. */
    q?: string;
    /** Other words for the same thing; one match is enough. */
    any?: string[];
    /** Viewer position: the server sorts by distance when known. */
    near?: { latitude: number; longitude: number } | null;
    min_price?: number;
    max_price?:number;
    radius_km?:number;
    delivery?:'meetup'|'shipping';
    country?:string;
    sort?: 'recommended' | 'relevance' | 'newest' | 'nearest' | 'price_asc' | 'price_desc';
}

export const listProducts = ({ language, page, limit = PRODUCTS_PAGE_SIZE, sellerId, category, q, any, near, sort, min_price, max_price,radius_km,delivery,country }: ListProductsParams, signal?: AbortSignal) =>
    api.get<ApiProduct[]>('/api/products', {
        params: {
            lang: language,
            limit,
            offset: (page - 1) * limit,
            seller_id: sellerId,
            category: category && category !== 'all' ? category : undefined,
            q: q?.trim() || undefined,
            any: any?.length ? any.join('|') : undefined,
            // Rounded to ~1 km: enough for sorting, and keeps the cache key stable while the GPS settles.
            lat: near ? Math.round(near.latitude * 100) / 100 : undefined,
            lng: near ? Math.round(near.longitude * 100) / 100 : undefined,
            sort, min_price, max_price,radius_km,delivery,country,
        },
        signal,
    });

export const getProduct = (id: string, language: Language, signal?: AbortSignal) =>
    api.get<ApiProduct>(`/api/products/${id}`, { params: { lang: language }, signal });

/** Payload accepted by POST /api/products. */
export interface CreateProductPayload {
    seller_id: string;
    condition?:'new'|'used';
    seller_name: string;
    seller_email: string;
    seller_avatar: string;
    seller_verified: boolean;
    title: string;
    description: string;
    price: number;
    currency: string;
    images: string[];
    category: string;
    subcategory: string | null;
    source_language: Language;
    delivery_type: string;
    parcel: 's' | 'm' | 'l' | null;
    latitude: number;
    longitude: number;
    location_name: string;
    country: string;
    city: string;
    town: string | null;
    district: string | null;
    location_display_name: string;
}

export const createProduct = (payload: CreateProductPayload) =>
    api.post<ApiProduct>('/api/products', payload, { auth: 'required' });
