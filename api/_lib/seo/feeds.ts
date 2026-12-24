import { normalizeCategory } from '../domain/categories.js';
import { conditionOf } from '../domain/condition.js';
import { fold, isEverydayGood } from '../domain/pluginGoods.js';
import { categoryById, groupById } from '../domain/wholesaleGroups.js';
import { measuresOf } from '../domain/wholesaleKinds.js';
import { branded, forbidden } from '../domain/wholesaleChecks.js';
import { WHOLESALE_SHIPPING, lineTotal, minimum, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { byDesign, optionsOf } from '../domain/wholesaleShelf.js';
import type { Piece } from '../services/wholesaleCatalogue.js';
import { escapeXml, truncate } from './html.js';
import { BASE_URL, categoryLabel, wholesalePath } from './site.js';
import { productText, unitOf } from './wholesaleText.js';

/**
 * The catalogue in the forms other platforms read by themselves, always with today's prices and stock. Google Merchant
 * Center and Meta (Facebook, Instagram) take the same RSS with `g:` fields; OpenAI takes one JSON object per line.
 */
export interface FeedItem {
    id: string; title: string; description: string; path: string; images: string[];
    /** What somebody pays at least: for wholesale the smallest order. */
    price: number;
    in_stock: boolean; condition: 'new' | 'used';
    /** From general to special, in Spanish. */
    category: string[];
    /** To sort campaigns by. */
    label: string;
    /** One of several sizes of the same design. */
    sizes?: { group: string; size: string };
    /** Pieces the price is for. */
    pieces?: number;
    shipping?: number;
}

/**
 * What these platforms refuse, and what they count against the whole account: goods that need a licence, and other people's brands
 * and characters. Such goods are on DESCU all the same; only these feeds leave them out.
 */
const refused = (p: Piece): boolean => { const names = `${p.title_es} ${p.title_zh ?? ''}`; return !p.plugin || !!forbidden(names) || !!branded(names); };

/** A piece of the catalogue, as it comes from the database. */
export const wholesaleItems = (pieces: Piece[]): FeedItem[] =>
    byDesign(pieces.filter(p => p.tiers.length > 0 && p.images[0] && !refused(p))).flatMap(all => {
        const options = optionsOf(all);
        return all.map((p, i) => {
            const goods = p as unknown as WholesaleProduct, min = minimum(goods), group = groupById(p.group), category = categoryById(p.category), size = measuresOf(p.title_es), pack = p.pack && p.pack > 1 ? p.pack : null;
            return {
                id: p.code, path: wholesalePath(p.code), images: p.images,
                title: truncate(pack ? `${p.title_es} (${min} ${min === 1 ? `paquete de ${pack}` : `paquetes de ${pack}`})` : min > 1 ? `${p.title_es} (${min} ${unitOf(p, 'es').many(min)})` : p.title_es, 150),
                description: [productText(p, 'es').intro, (p.description_es ?? '').trim()].filter(Boolean).join(' '),
                price: lineTotal(goods, min), pieces: min * (pack ?? 1), in_stock: p.in_stock, condition: 'new' as const,
                category: ['Mayoreo', ...(category ? [category.name.es] : []), ...(group && group.id !== category?.id ? [group.name.es] : [])], label: p.group ?? p.category,
                ...(p.first !== null ? { sizes: { group: `M-${String(p.first).padStart(4, '0')}-G`, size: size ?? (all.length > 1 ? options[i] : p.code) } } : {}),
                shipping: WHOLESALE_SHIPPING.parcelMxn,
            };
        });
    });

export interface ListingRow {
    id: string; title: string | null; title_es: string | null; description: string | null; description_es: string | null; price: number | string | null; currency: string | null;
    images: string[] | null; category: string | null; country: string | null; condition: string | null;
}
/** Fine on DESCU and in ChatGPT, but Meta takes neither health goods nor knives, and goods it refuses count against the whole catalogue. */
const NOT_FOR_META = /\b(?:extractor(?:es)? de leche|termometros?|mascarillas?|cubrebocas|parches?|kinesi\w*|dental(?:es)?|protector(?:es)? de cama|empapador(?:es)?|estirador(?:es)?|cuchillos?)\b/;
/** Second-hand: only goods every one of these platforms allows. Homes, services and vehicles have doors of their own there. */
export const listingItems = (rows: ListingRow[]): FeedItem[] => rows.flatMap(l => {
    const title = (l.title_es || l.title || '').trim(), description = (l.description_es || l.description || '').trim(), price = Number(l.price), kind = normalizeCategory(l.category), images = (l.images ?? []).filter(Boolean);
    if (!title || !images[0] || !(price > 0) || l.currency !== 'MXN' || l.country !== 'MX' || ['Services', 'RealEstate', 'Vehicles'].includes(kind)) return [];
    if (!isEverydayGood(title, `${title} ${description}`) || NOT_FOR_META.test(fold(title))) return [];
    return [{
        id: l.id, path: `/product/${l.id}`, images, title: truncate(title, 150), description: description || title, price, in_stock: true, condition: conditionOf(l) ?? 'used',
        category: ['Segunda mano', categoryLabel(kind, 'es')], label: 'segunda-mano',
    }];
});

const mxn = (n: number) => `${n.toFixed(2)} MXN`;
const MOST_IMAGES = 10;

/** Google Merchant Center and Meta. `source` says in the link which of them brought somebody. */
const tag = (name: string, value: string | number | undefined) => (value === undefined || value === '' ? '' : `<${name}>${escapeXml(String(value))}</${name}>`);
export const rssHead = (title: string): string => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>${tag('title', title)}<link>${BASE_URL}/</link>${tag('description', title)}
`;
export const RSS_FOOT = '</channel></rss>';
export const rssItems = (items: FeedItem[], source: string): string => items.map(i => `<item>${[
        tag('g:id', i.id), tag('g:title', i.title), tag('g:description', truncate(i.description, 5000)),
        tag('g:link', `${BASE_URL}${i.path}?${new URLSearchParams({ utm_source: source, utm_medium: 'catalogo', utm_campaign: i.label })}`),
        ...i.images.slice(0, MOST_IMAGES + 1).map((url, n) => tag(n === 0 ? 'g:image_link' : 'g:additional_image_link', url)),
        tag('g:price', mxn(i.price)), tag('g:availability', i.in_stock ? 'in stock' : 'out of stock'), tag('g:condition', i.condition),
        tag('g:product_type', i.category.join(' > ')), tag('g:custom_label_0', i.label),
        // Goods without a brand or a bar code of their own.
        tag('g:identifier_exists', 'no'),
        ...(i.sizes ? [tag('g:item_group_id', i.sizes.group), tag('g:size', i.sizes.size)] : []),
        ...(i.pieces && i.pieces > 1 ? [tag('g:unit_pricing_measure', `${i.pieces} ct`), tag('g:unit_pricing_base_measure', '1 ct')] : []),
        i.shipping === undefined ? '' : `<g:shipping><g:country>MX</g:country>${tag('g:price', mxn(i.shipping))}</g:shipping>`,
    ].join('')}</item>\n`).join('');
export const toRss = (items: FeedItem[], { title, source }: { title: string; source: string }): string => rssHead(title) + rssItems(items, source) + RSS_FOOT;

/** ChatGPT shopping, for what DESCU sells itself: developers.openai.com/commerce/specs/file-upload/products */
export const toJsonLines = (items: FeedItem[]): string => items.map(i => JSON.stringify({
    item_id: i.id, title: i.title, description: truncate(i.description, 5000), url: `${BASE_URL}${i.path}`, brand: 'DESCU', seller_name: 'DESCU', seller_url: `${BASE_URL}/`,
    image_url: i.images[0], ...(i.images.length > 1 ? { additional_image_urls: i.images.slice(1, MOST_IMAGES + 1) } : {}),
    price: mxn(i.price), availability: i.in_stock ? 'in_stock' : 'out_of_stock', condition: i.condition, product_category: i.category.join(' > '),
    ...(i.sizes ? { group_id: i.sizes.group, listing_has_variations: true, variant_dict: { Tamaño: i.sizes.size }, size: i.sizes.size } : {}),
    ...(i.shipping === undefined ? {} : { shipping_price: mxn(i.shipping) }),
    target_countries: ['MX'], store_country: 'MX', is_eligible_search: true, is_eligible_checkout: false,
}) + '\n').join('');
