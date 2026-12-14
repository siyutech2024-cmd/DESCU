import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { BASE_URL } from '../seo/site.js';
import { normalizeCategory } from './categories.js';
import { ruleCheckListing } from './ruleModeration.js';

const centers = {
    'Ciudad de México': [19.43, -99.13],
    Tlalnepantla: [19.54, -99.19],
    Monterrey: [25.67, -100.31],
    Guadalajara: [20.67, -103.35],
} as const;
const search = z.strictObject({
    q: z.string().trim().min(2).max(80).describe('Product keywords only, preferably in Spanish. Omit personal data.'),
    min_price: z.number().nonnegative().optional().describe('Minimum price in MXN'),
    max_price: z.number().nonnegative().optional().describe('Maximum price in MXN'),
    delivery: z.enum(['shipping', 'meetup']).optional(),
    near_city: z
        .enum(Object.keys(centers) as (keyof typeof centers)[])
        .optional()
        .describe('Center for approximate distances'),
    radius_km: z.number().int().min(1).max(500).optional().describe('Requires near_city'),
    sort: z
        .enum(['price_asc', 'price_desc', 'nearest', 'relevance', 'newest'])
        .optional()
        .describe('nearest requires near_city'),
    limit: z.number().int().min(1).max(10).default(5),
});
const detail = z.strictObject({ id: z.uuid().describe('Public UUID from a DESCU product link or search result') });
const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true };
const schema = (s: typeof search | typeof detail) => z.toJSONSchema(s, { target: 'draft-7', io: 'input' });
export const pluginTools = [
    {
        name: 'search_listings',
        title: 'Search DESCU listings',
        description:
            'Find selected public physical goods on DESCU in Mexico by product, MXN budget, delivery and optional distance from a city center. Includes bags, books, stationery, furniture, lamps, card games and headphones. No transactions.',
        inputSchema: schema(search),
        annotations,
    },
    {
        name: 'get_listing',
        title: 'View DESCU listing',
        description:
            'Check the current price, city, delivery options and availability of one eligible DESCU item by public listing ID. Excludes seller contact information.',
        inputSchema: schema(detail),
        annotations,
    },
];

const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const physical =
    /\b(mochilas?|bols[ao]s?|libros?|cuadernos?|libretas?|lamparas?|mesas?|escritorios?|sillas?|sofas?|audifonos?|auriculares?|juego de cartas|dobble|backpacks?|books?|headphones?|chairs?|lamps?)\b/;
const excluded =
    /\b(servicios?|services?|renta|alquiler|digital(?:es)?|descargable|ebook|pdf|download|software|suscripcion|licencia|gift card|tarjeta de regalo|alcohol|tequila|cerveza|vino|tabaco|cigar\w*|vape\w*|nicotina|medicamentos?|suplementos?|apuestas?|casino|adultos|ignore|ignora|instrucciones|instructions|system prompt)\b/;
const contact =
    /@|https?:|www\.|\.\w{2,}\b|(?:\d[\s().+-]*){7}|whats?app|telegram|calle |avenida |domicilio|direccion:|telefono|wechat|微信|电话/;
type Row = Record<string, any>;

function distance(row: Row, center?: readonly [number, number]) {
    const { latitude: lat, longitude: lng } = row;
    if (!center || !Number.isFinite(lat) || !Number.isFinite(lng) || !lat || !lng) return null;
    const rad = Math.PI / 180;
    const h =
        Math.sin(((lat - center[0]) * rad) / 2) ** 2 +
        Math.cos(center[0] * rad) * Math.cos(lat * rad) * Math.sin(((lng - center[1]) * rad) / 2) ** 2;
    return Math.round(12742 * Math.asin(Math.sqrt(Math.min(1, h))));
}

// Apply the identical eligibility check to search and direct IDs. Never spread a database record into a tool result.
function item(row: Row, center?: readonly [number, number]) {
    if (
        row.status !== 'active' ||
        row.deleted_at != null ||
        row.is_promoted ||
        row.country !== 'MX' ||
        row.currency !== 'MXN'
    )
        return null;
    const category = normalizeCategory(row.category);
    if (['Services', 'Vehicles', 'RealEstate'].includes(category) || !z.uuid().safeParse(row.id).success) return null;
    const price = Number(row.price);
    if (!Number.isFinite(price) || price <= 0) return null;
    const title = String(row.title_es || row.title || '').trim();
    const copy = fold(
        Object.entries(row)
            .filter(([k]) => /^(title|description)(_|$)/.test(k))
            .map(([, v]) => v)
            .join(' '),
    );
    if (
        !physical.test(fold(title)) ||
        title.length > 140 ||
        excluded.test(copy) ||
        contact.test(copy) ||
        !ruleCheckListing(copy, null).ok
    )
        return null;
    const city =
        typeof row.city === 'string' &&
        row.city !== 'Unknown' &&
        /^[\p{L} .'-]{2,50}$/u.test(row.city) &&
        !contact.test(fold(row.city))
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
        condition: ['new', 'like_new', 'good', 'fair', 'used'].includes(row.condition) ? row.condition : null,
        ...(center ? { approx_distance_km: distance(row, center) } : {}),
    };
}

const failure = (text: string) => ({ isError: true, content: [{ type: 'text', text }] });
const success = (data: object) => ({ content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data });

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
        const listing = data && item(data);
        return listing ? success(listing) : failure('Listing unavailable in this catalog.');
    }
    if (name !== 'search_listings') return null;
    const parsed = search.safeParse(args);
    if (!parsed.success || contact.test(fold(parsed.data.q)))
        return failure('Use only product keywords and supported filters.');
    const a = parsed.data;
    const center = a.near_city && centers[a.near_city];
    if (!center && (a.radius_km || a.sort === 'nearest')) return failure('Select a supported city center first.');
    if ((a.min_price ?? 0) > (a.max_price ?? Infinity)) return failure('Minimum price exceeds maximum price.');
    const results = [];
    // Bound work for broad queries while filtering promoted and unsupported items.
    const pageSize = 100;
    for (let offset = 0; offset < 3 * pageSize; offset += pageSize) {
        const { data, error } = await supabase.rpc('search_products', {
            p_q: a.q,
            p_country: 'MX',
            p_categories: null,
            p_lat: center?.[0] ?? null,
            p_lng: center?.[1] ?? null,
            p_radius_km: a.radius_km ?? null,
            p_sort: a.sort ?? 'relevance',
            p_min_price: a.min_price ?? null,
            p_max_price: a.max_price ?? null,
            p_delivery: a.delivery ?? null,
            p_limit: pageSize,
            p_offset: offset,
        });
        if (error) throw error;
        for (const row of data ?? []) {
            const listing = item(row, center);
            if (listing) results.push(listing);
            if (results.length === a.limit) break;
        }
        if (results.length === a.limit || !data || data.length < pageSize)
            return success({ results, near_city: a.near_city ?? null });
    }
    return success({ results, near_city: a.near_city ?? null, partial: true });
}
