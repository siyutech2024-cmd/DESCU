import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import type { AgentListing } from '../domain/agentListing.js';
import { categoryVariants } from '../domain/categories.js';
import { conditionOf } from '../domain/condition.js';
import { BASE_URL } from '../seo/site.js';

/** Live listings in few words: for assistants (routes/agents.ts) and for the pages written in the back office. No personal data beyond the seller's public name. */
export const SearchArgs = z.object({
    q: z.string().trim().max(120).optional(),
    category: z.string().trim().max(40).optional(),
    city: z.string().trim().max(80).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radius_km: z.coerce.number().positive().max(500).optional(),
    min_price: z.coerce.number().nonnegative().optional(),
    max_price: z.coerce.number().positive().optional(),
    sort: z.enum(['relevance', 'newest', 'nearest', 'price_asc', 'price_desc']).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type SearchArgs = z.infer<typeof SearchArgs>;

export const toAgentListing = (p: Record<string, any>): AgentListing => ({
    id: p.id,
    url: `${BASE_URL}/product/${p.id}`,
    title: p.title_es || p.title,
    price: Number(p.price),
    currency: p.currency || 'MXN',
    category: p.category ?? null,
    city: p.city && p.city !== 'Unknown' ? p.city : p.location_name || null,
    image: Array.isArray(p.images) ? p.images[0] ?? null : null,
    condition: conditionOf(p),
    delivery: p.delivery_type ?? null,
    seller: p.seller_name ?? null,
    seller_verified: !!p.seller_verified,
    promoted: !!p.is_promoted,
    ...(p.distance_km !== undefined ? { distance_km: p.distance_km === null ? null : Math.round(Number(p.distance_km) * 10) / 10 } : {}),
    posted_at: p.created_at ?? null,
});

export const searchListings = async (args: SearchArgs): Promise<AgentListing[]> => {
    const near = args.lat !== undefined && args.lng !== undefined;
    const { data, error } = await supabase.rpc('search_products', {
        p_q: [args.q, args.city].filter(Boolean).join(' ') || null,
        p_categories: args.category && args.category !== 'all' ? categoryVariants(args.category) : null,
        p_country: null,
        p_lat: near ? args.lat : null,
        p_lng: near ? args.lng : null,
        p_radius_km: near ? args.radius_km ?? null : null,
        p_min_price: args.min_price ?? null,
        p_max_price: args.max_price ?? null,
        p_delivery: null,
        p_sort: args.sort ?? (args.q ? 'relevance' : near ? 'nearest' : 'newest'),
        p_limit: args.limit,
        p_offset: 0,
    });
    if (error) throw error;
    return (data ?? []).map(toAgentListing);
};

export const getListing = async (id: string): Promise<AgentListing | null> => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const { data } = await supabase.from('products').select('*').eq('id', id).eq('status', 'active').is('deleted_at', null).maybeSingle();
    return data ? { ...toAgentListing(data), description: (data.description_es || data.description || '').slice(0, 2000) } as AgentListing : null;
};
