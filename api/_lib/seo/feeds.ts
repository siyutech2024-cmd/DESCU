import { normalizeCategory } from '../domain/categories.js';
import { conditionOf } from '../domain/condition.js';
import { WAITS } from '../domain/deadlines.js';
import { PLATFORM_FEE_RATE } from '../domain/orders.js';
import { fold, hasContact, isBarred, isEverydayGood } from '../domain/pluginGoods.js';
import { categoryById, groupById } from '../domain/wholesaleGroups.js';
import { CARRIER_DAYS, shippingFeeFor } from '../domain/shippingPrices.js';
import { colourOf, materialOf, measuresOf } from '../domain/wholesaleKinds.js';
import { branded, forbidden, presentable } from '../domain/wholesaleChecks.js';
import { WHOLESALE_SHIPPING, lineTotal, minimum, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { SHIPS_IN_DAYS } from '../domain/wholesaleOrders.js';
import { byDesign, optionsOf } from '../domain/wholesaleShelf.js';
import type { Piece } from '../services/wholesaleCatalogue.js';
import { LEFT_OUT, PLUSH_SEEN } from './chatgptGoods.js';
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
    color?: string; material?: string;
    /** What is paid on top of the price to have it sent, and in how many days it leaves. */
    shipping?: number; leavesIn?: number;
    /** The warehouse it comes from, as it is called on the page. */
    depot?: string;
}

/**
 * What these platforms refuse, and what they count against the whole account: goods that need a licence, and other people's brands
 * and characters. Such goods are on DESCU all the same; only these feeds leave them out. Worked out here and not from `plugin`: what the
 * assistants may show is a narrower choice (assistantGoods.ts).
 */
const refused = (p: Piece): boolean => { const names = `${p.title_es} ${p.title_zh ?? ''}`; return hasContact(p.title_es) || isBarred(`${p.title_es} ${p.description_es ?? ''}`) || !!forbidden(names) || !!branded(names); };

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
                color: colourOf(goods) ?? undefined, material: materialOf(goods) ?? undefined,
                shipping: WHOLESALE_SHIPPING.parcelMxn, leavesIn: SHIPS_IN_DAYS, depot: p.depot ?? undefined,
            };
        });
    });

export interface ListingRow {
    id: string; title: string | null; title_es: string | null; description: string | null; description_es: string | null; price: number | string | null; currency: string | null;
    images: string[] | null; category: string | null; country: string | null; condition: string | null;
    delivery_type?: string | null; parcel?: string | null;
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
        // Paid online, so with the service fee: what has to be paid on top belongs to the shipping there.
        ...(l.delivery_type === 'shipping' || l.delivery_type === 'both' ? { shipping: Math.round((shippingFeeFor(l.parcel) + price * PLATFORM_FEE_RATE) * 100) / 100, leavesIn: Math.round(WAITS.ship / 86_400_000) } : {}),
    }];
});
/** Google shows only what can be bought on the page and sent; the rest is handed over in person. */
export const canBeSent = (i: FeedItem): boolean => i.shipping !== undefined;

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
        tag('g:color', i.color), tag('g:material', i.material),
        ...(i.pieces && i.pieces > 1 ? [tag('g:unit_pricing_measure', `${i.pieces} ct`), tag('g:unit_pricing_base_measure', '1 ct')] : []),
        i.shipping === undefined ? '' : `<g:shipping><g:country>MX</g:country>${tag('g:price', mxn(i.shipping))}${i.leavesIn === undefined ? '' : `${tag('g:min_handling_time', 0)}${tag('g:max_handling_time', i.leavesIn)}${tag('g:min_transit_time', CARRIER_DAYS.from)}${tag('g:max_transit_time', CARRIER_DAYS.to)}`}</g:shipping>`,
    ].join('')}</item>\n`).join('');
export const toRss = (items: FeedItem[], { title, source }: { title: string; source: string }): string => rssHead(title) + rssItems(items, source) + RSS_FOOT;

/**
 * What ChatGPT gets to begin with: some of everything small shops buy to sell again. Left out are kinds of goods with rules of their own
 * (food, cosmetics, perfume, what goes into a socket, for babies, knives, lighters) and those whose pictures often show a brand or
 * a character that the name keeps quiet about (toys in boxes, figures, key rings, watches, glasses, caps, handbags).
 */
export const CHATGPT_GROUPS = [
    'bolsas-de-regalo', 'cajas-de-regalo', 'bolsitas', 'tarjetas', 'papel-y-monos', 'globos', 'velas-de-pastel', 'platos-y-vasos-de-fiesta', 'decoracion-de-fiesta',
    'cuadernos', 'manualidades', 'plumas-y-colores', 'utiles', 'peluches',
    'para-el-cabello', 'aretes', 'collares-y-pulseras', 'unas', 'brochas-y-espejos', 'vasos-y-termos', 'organizadores', 'platos-y-vajilla', 'decoracion', 'limpieza', 'bano',
    'calcetines', 'paraguas', 'toallas', 'cojines', 'manteles-y-tapetes', 'correas-y-collares', 'platos-para-mascotas', 'camas-y-ropa-para-mascotas', 'juguetes-para-mascotas',
] as const;
/** Of each group: some four thousand products in all. Of the first 200 the pictures were looked at, so what sells out makes room for goods somebody has seen. */
export const CHATGPT_EACH = 160;
/** More names of characters, teams and singers than the shop itself has to hold back. A few harmless things go with them: here nobody misses them. */
const SOMEBODYS = new RegExp('\\b(?:mario|luigi|yoshi|kirby|pac ?-?man|bubble bobble|angry birds|garfield|scooby|looney|bugs bunny|piolin|tweety|tom y jerry|popeye|betty boop|elmo|plaza sesamo|thomas|pj ?masks|encanto|moana|lilo|shrek|nemo|dumbo|bambi|pinocho|bolt|zootopia|totoro|gudetama|pusheen|molang|pochacco|keroppi|merlina|chucky|huggy|blackpink|bts|messi|ronaldo|fifa|mundial|world cup|nba|nfl|mlb|real madrid|barcelona|chivas|pumas)\\b'
    + '|马力欧|愤怒的小鸟|加菲|汤姆猫|猫和老鼠|大力水手|芝麻街|托马斯|疯狂动物城|小飞象|斑比|匹诺曹|世界杯|梅西|罗纳尔多|湖人|曼联|皇马|巴萨');
/** The smallest order a first customer may think about, in pesos. */
const MOST_TO_BEGIN = 3000;
export const fitForChatGPT = (p: Piece): boolean => {
    const names = `${p.title_es} ${p.title_zh ?? ''}`, goods = p as unknown as WholesaleProduct;
    return !LEFT_OUT.has(p.no) && (p.group !== 'peluches' || PLUSH_SEEN.has(p.no)) && presentable(p) && !SOMEBODYS.test(fold(names)) && lineTotal(goods, minimum(goods)) <= MOST_TO_BEGIN;
};

/** Who reads this in ChatGPT has not seen the page, where it stands next to every price. */
const TO_KNOW = 'La existencia y el envío se confirman por WhatsApp antes de pagar. Se envía solo dentro de México.';
/** Without it nobody there can tell how many parcels an order makes. */
const fromWhere = (i: FeedItem) => (i.depot ? ` Sale de la bodega ${i.depot}; lo de una misma bodega viaja junto.` : '');
/** ChatGPT shopping, for what DESCU sells itself: developers.openai.com/commerce/specs/file-upload/products */
export const toJsonLines = (items: FeedItem[]): string => items.map(i => JSON.stringify({
    item_id: i.id, title: i.title, description: `${truncate(i.description, 4800)}${fromWhere(i)} ${TO_KNOW}`, url: `${BASE_URL}${i.path}?${new URLSearchParams({ utm_source: 'chatgpt.com', utm_medium: 'catalogo', utm_campaign: i.label })}`, brand: 'DESCU', seller_name: 'DESCU', seller_url: `${BASE_URL}/`,
    image_url: i.images[0], ...(i.images.length > 1 ? { additional_image_urls: i.images.slice(1, MOST_IMAGES + 1) } : {}),
    price: mxn(i.price), availability: i.in_stock ? 'in_stock' : 'out_of_stock', condition: i.condition, product_category: i.category.join(' > '),
    ...(i.sizes ? { group_id: i.sizes.group, listing_has_variations: true, variant_dict: { Tamaño: i.sizes.size }, size: i.sizes.size } : {}),
    ...(i.shipping === undefined ? {} : { shipping_price: mxn(i.shipping) }),
    target_countries: ['MX'], store_country: 'MX', is_eligible_search: true, is_eligible_checkout: false,
}) + '\n').join('');
