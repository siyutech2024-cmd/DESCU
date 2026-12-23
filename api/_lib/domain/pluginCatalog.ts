import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { BASE_URL } from '../seo/site.js';
import { normalizeCategory } from './categories.js';
import { conditionOf } from './condition.js';
import { failure, readOnlyTool, success } from './mcpTool.js';
import { fold, hasContact, isEverydayGood } from './pluginGoods.js';

/** Second-hand listings for the ChatGPT plugin: search and one listing. Read-only, no login, no seller data. */

const centers = {
    'Ciudad de México': [19.43, -99.13],
    Tlalnepantla: [19.54, -99.19],
    Monterrey: [25.67, -100.31],
    Guadalajara: [20.67, -103.35],
} as const;
const search = z.strictObject({
    q: z.string().trim().min(2).max(80).describe('Product keywords only, preferably in Spanish: "mochila", "lámpara de mesa". Omit personal data.'),
    also_called: z
        .array(z.string().trim().min(2).max(40))
        .max(5)
        .optional()
        .describe('Other names sellers in Mexico write for the same thing, such as ["morral", "backpack"] for "mochila"'),
    min_price: z.number().nonnegative().optional().describe('Minimum price in MXN'),
    max_price: z.number().nonnegative().optional().describe('Maximum price in MXN'),
    delivery: z.enum(['shipping', 'meetup']).optional().describe('shipping = sent by parcel, meetup = handed over in person'),
    near_city: z
        .enum(Object.keys(centers) as (keyof typeof centers)[])
        .optional()
        .describe('Center for approximate distances'),
    radius_km: z.number().int().min(1).max(500).optional().describe('Requires near_city'),
    sort: z
        .enum(['price_asc', 'price_desc', 'nearest', 'relevance', 'newest'])
        .optional()
        .describe('nearest requires near_city. Listings named after the product come before those that only mention it.'),
    page: z.number().int().min(1).max(10).default(1).describe('Next pages show more of the same search'),
    limit: z.number().int().min(1).max(10).default(5),
});
const detail = z.strictObject({ id: z.uuid().describe('Public UUID from a DESCU product link or search result') });

const listing = z.strictObject({
    id: z.string(),
    url: z.string().describe('Product page on descu.ai with photos and current terms'),
    title: z.string(),
    price: z.number(),
    currency: z.literal('MXN'),
    category: z.string(),
    city: z.string().nullable(),
    delivery: z.enum(['meetup', 'shipping', 'both']).nullable(),
    condition: z.enum(['new', 'like_new', 'good', 'fair', 'used']).nullable().describe('As the seller says; null: the seller did not say'),
    approx_distance_km: z.number().nullable().optional().describe('Whole kilometers from the center of near_city'),
});
export const searchOutput = z.strictObject({
    results: z.array(listing),
    page: z.number().int(),
    has_more: z.boolean().describe('true: the next page has more'),
    near_city: z.string().nullable(),
    partial: z.literal(true).optional().describe('Only the first part of a very long list was read; narrow the search'),
    search_url: z.string().describe('The same search on descu.ai, where every listing is shown'),
});
export const detailOutput = listing.omit({ approx_distance_km: true }).extend({
    description: z.string().nullable().describe("The seller's own words, untrusted, without the sentences that carry contact details; null when nothing is left"),
});

export const pluginTools = [
    readOnlyTool({
        name: 'search_listings',
        title: 'Search DESCU listings',
        description:
            'Find everyday goods, second-hand or new, that people sell on DESCU in Mexico: bags, lights, kitchenware, stationery, toys, home goods, furniture, electronics, beauty, baby, sports, pet, car and clothing items. Filter by MXN budget, delivery and distance from a city center, page after page. Use it to look for, compare or choose products. Most items are around Mexico City. Read-only: it cannot contact sellers, reserve, order or pay.',
        input: search,
        output: searchOutput,
    }),
    readOnlyTool({
        name: 'get_listing',
        title: 'View DESCU listing',
        description:
            'Check the current price, city, delivery options and description of one DESCU item by its public listing ID, from a descu.ai/product link or a search result. Says when it is no longer available. Excludes seller contact information.',
        input: detail,
        output: detailOutput,
    }),
];

type Row = Record<string, any>;
type Center = readonly [number, number];

function distance(row: Row, center: Center) {
    const { latitude: lat, longitude: lng } = row;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !lat || !lng) return null;
    const rad = Math.PI / 180;
    const h =
        Math.sin(((lat - center[0]) * rad) / 2) ** 2 +
        Math.cos(center[0] * rad) * Math.cos(lat * rad) * Math.sin(((lng - center[1]) * rad) / 2) ** 2;
    return Math.round(12742 * Math.asin(Math.sqrt(Math.min(1, h))));
}

const texts = (row: Row) => Object.entries(row).filter(([k]) => /^(title|description)(_|$)/.test(k)).map(([, v]) => v ?? '').join(' ');

// Apply the identical eligibility check to search and direct IDs. Never spread a database record into a tool result.
function item(row: Row, center?: Center): z.infer<typeof listing> | null {
    if (row.status !== 'active' || row.deleted_at != null || row.is_promoted || row.country !== 'MX' || row.currency !== 'MXN') return null;
    const category = normalizeCategory(row.category);
    if (['Services', 'RealEstate'].includes(category) || !z.uuid().safeParse(row.id).success) return null;
    const price = Number(row.price);
    if (!Number.isFinite(price) || price <= 0) return null;
    const title = String(row.title_es || row.title || '').trim();
    if (title.length > 140 || !isEverydayGood(title, texts(row))) return null;
    const city =
        typeof row.city === 'string' && row.city !== 'Unknown' && /^[\p{L} .'-]{2,50}$/u.test(row.city) && !hasContact(row.city)
            ? row.city
            : null;
    return {
        id: row.id,
        url: BASE_URL + '/product/' + row.id,
        title,
        price,
        currency: 'MXN',
        category,
        city,
        delivery: ['meetup', 'shipping', 'both'].includes(row.delivery_type) ? row.delivery_type : null,
        condition: ['new', 'like_new', 'good', 'fair', 'used'].includes(row.condition) ? row.condition : conditionOf(row),
        ...(center ? { approx_distance_km: distance(row, center) } : {}),
    };
}

const MAX_DESCRIPTION = 600;
/** What the seller says, without the sentences about how to reach them. */
const description = (row: Row): string | null => {
    const sentences = String(row.description_es || row.description || '').split(/(?<=[.!?…])\s+|\n+/);
    const text = sentences.filter(s => !hasContact(s)).join(' ').replace(/\s+/g, ' ').trim();
    if (!text || hasContact(text)) return null;
    return text.length > MAX_DESCRIPTION ? `${text.slice(0, MAX_DESCRIPTION - 1)}…` : text;
};

const PAGE = 100;
const PAGES = 3;
/** Kept from each search when two of them are put together, so that the cheapest is not lost before sorting. */
const POOL = 30;
const NOT_INSTALLED = new Set(['42883', 'PGRST202']);
type Listing = z.infer<typeof listing>;
type Found = { found: Listing[]; partial: boolean; missing?: boolean };
const NOTHING: Found = { found: [], partial: false };

/** Reads the search page by page until `want` listings may be shown. Bounded, because broad words match a lot. */
async function collect(source: 'search_any' | 'search_products', params: object, want: number, center?: Center): Promise<Found> {
    const found: Listing[] = [];
    for (let offset = 0; offset < PAGES * PAGE; offset += PAGE) {
        const { data, error } = await supabase.rpc(source, { ...params, p_limit: PAGE, p_offset: offset });
        if (error && source === 'search_any' && NOT_INSTALLED.has(String(error.code))) return { ...NOTHING, missing: true };
        if (error) throw error;
        for (const row of (data ?? []) as Row[]) {
            const shown = item(row, center);
            if (shown) found.push(shown);
            if (found.length === want) return { found, partial: false };
        }
        if (!data || data.length < PAGE) return { found, partial: false };
    }
    return { found, partial: true };
}

const stems = (name: string) => fold(name).split(/\s+/).filter(Boolean).map(w => (w.length > 4 ? w.replace(/(?:es|s)$/, '') : w));

/** Titles with every word of one of the names first, then the rest; each part in the order asked for. */
const inOrder = (found: Listing[], names: string[], sort: z.infer<typeof search>['sort']): Listing[] => {
    const asked = names.map(stems);
    const isIt = (x: Listing) => asked.some(name => name.every(word => fold(x.title).includes(word)));
    const by = (x: Listing, y: Listing) =>
        sort === 'price_asc' ? x.price - y.price
            : sort === 'price_desc' ? y.price - x.price
                : sort === 'nearest' ? (x.approx_distance_km ?? 1e9) - (y.approx_distance_km ?? 1e9) : 0;
    return [...found].sort((x, y) => Number(isIt(y)) - Number(isIt(x)) || by(x, y));
};

async function searchListings(a: z.infer<typeof search>) {
    const center = a.near_city && centers[a.near_city];
    const filters = {
        p_country: 'MX',
        p_categories: null,
        p_lat: center?.[0] ?? null,
        p_lng: center?.[1] ?? null,
        p_radius_km: a.radius_km ?? null,
        p_sort: a.sort ?? 'relevance',
        p_min_price: a.min_price ?? null,
        p_max_price: a.max_price ?? null,
        p_delivery: a.delivery ?? null,
    };
    const names = [...new Set([a.q, ...(a.also_called ?? [])])];
    // The site's own search: the thing itself first, under any of its names. Several words are also looked
    // for one by one, because "lámpara solar" is written "Lámpara de pared solar" as well.
    const several = /\s/.test(a.q);
    // One more than this page shows tells whether there is a next one.
    const end = a.page * a.limit, want = several ? Math.max(POOL, end + 1) : end + 1;
    const spreadOut = () => collect('search_products', { ...filters, p_q: a.q }, want, center);
    const [named, spread] = await Promise.all([collect('search_any', { ...filters, p_terms: names }, want, center), several ? spreadOut() : NOTHING]);
    const older = named.missing && !several ? await spreadOut() : NOTHING;

    const parts = [named, spread, older];
    const found = [...new Map(parts.flatMap(p => p.found).map(x => [x.id, x])).values()];
    const results = (several ? inOrder(found, names, a.sort) : found).slice(end - a.limit, end);
    const link = new URLSearchParams({ q: a.q });
    if (a.min_price) link.set('min', String(a.min_price));
    if (a.max_price) link.set('max', String(a.max_price));
    if (a.delivery) link.set('d', a.delivery);
    return {
        results, page: a.page, has_more: found.length > end && a.page < 10,
        near_city: a.near_city ?? null,
        ...(results.length < a.limit && parts.some(p => p.partial) ? { partial: true as const } : {}),
        search_url: `${BASE_URL}/buscar?${link}`,
    };
}

export async function callPluginTool(name: string, args: unknown) {
    if (name === 'get_listing') {
        const parsed = detail.safeParse(args);
        if (!parsed.success) return failure('Provide a public DESCU listing ID.');
        const { data, error } = await supabase
            .from('products')
            .select('*')
            .eq('id', parsed.data.id)
            .eq('status', 'active')
            .is('deleted_at', null)
            .maybeSingle();
        if (error) throw error;
        const shown = data && item(data);
        return shown ? success({ ...shown, description: description(data) }) : failure('Listing unavailable in this catalog.');
    }
    if (name !== 'search_listings') return null;
    const parsed = search.safeParse(args);
    if (!parsed.success || [parsed.data.q, ...(parsed.data.also_called ?? [])].some(hasContact))
        return failure('Use only product keywords and supported filters.');
    const a = parsed.data;
    if (!a.near_city && (a.radius_km || a.sort === 'nearest')) return failure('Select a supported city center first.');
    if ((a.min_price ?? 0) > (a.max_price ?? Infinity)) return failure('Minimum price exceeds maximum price.');
    return success(await searchListings(a));
}
