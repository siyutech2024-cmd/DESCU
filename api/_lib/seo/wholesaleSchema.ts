import { categoryById, groupById } from '../domain/wholesaleGroups.js';
import { designOf, measuresOf } from '../domain/wholesaleKinds.js';
import { WHOLESALE_SHIPPING, lineTotal, minimum, stepOf, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { optionsOf } from '../domain/wholesaleShelf.js';
import { BASE_URL, OG_IMAGE, WHOLESALE_PATH, wholesaleCategoryPath, wholesalePath, type SeoLang } from './site.js';
import { productText, slugTitle, unitOf } from './wholesaleText.js';

/** What the wholesale pages say in structured data: the same on the page people see and on the one crawlers get. */

export type Crumb = { name: string; path: string };
const NAMES: Record<SeoLang, Record<'home' | 'wholesale' | 'pieces' | 'minimum' | 'pack' | 'box', string>> = {
    es: { home: 'Inicio', wholesale: 'Mayoreo', pieces: 'piezas', minimum: 'Pedido mínimo', pack: 'Piezas por paquete', box: 'Piezas por caja' },
    en: { home: 'Home', wholesale: 'Wholesale', pieces: 'pieces', minimum: 'Minimum order', pack: 'Pieces per pack', box: 'Pieces per box' },
    zh: { home: '首页', wholesale: '批发', pieces: '件', minimum: '起订量', pack: '每包件数', box: '每箱件数' },
};
const nameIn = (p: WholesaleProduct, lang: SeoLang) => (lang === 'zh' && p.title_zh) || p.title_es;

/** One name for a design in all its sizes, in the structured data and in the feeds of other platforms. */
export const sizesId = (sizes: { code: string }[]) => `${[...sizes].sort((a, b) => a.code.length - b.code.length || (a.code < b.code ? -1 : 1))[0].code}-G`;

/** Home › Mayoreo › category › group. */
export const crumbsTo = (slug: string | undefined, lang: SeoLang): Crumb[] => {
    const group = groupById(slug), category = categoryById(group?.category ?? slug);
    return [
        { name: NAMES[lang].home, path: '/' }, { name: NAMES[lang].wholesale, path: WHOLESALE_PATH },
        ...(category ? [{ name: category.name[lang], path: wholesaleCategoryPath(category.id) }] : []),
        ...(group && category && group.id !== category.id ? [{ name: group.name[lang], path: wholesaleCategoryPath(group.id) }] : []),
    ];
};
export const crumbsToProduct = (p: WholesaleProduct, lang: SeoLang): Crumb[] => [...crumbsTo(p.group, lang), { name: nameIn(p, lang), path: wholesalePath(p.code) }];

export const listSchema = (name: string, total: number, products: WholesaleProduct[], lang: SeoLang, before = 0) => ({
    '@type': 'ItemList', name, numberOfItems: total,
    itemListElement: products.map((p, i) => ({ '@type': 'ListItem', position: before + i + 1, url: `${BASE_URL}${wholesalePath(p.code)}`, name: nameIn(p, lang), ...(p.images[0] ? { image: p.images[0] } : {}) })),
});

/**
 * The price is the smallest order, what somebody really pays; the price of a piece and of bigger quantities stand beside
 * it. `sizes`: the same design in every size, this one included.
 */
export const productSchema = (p: WholesaleProduct, sizes: WholesaleProduct[], lang: SeoLang) => {
    const w = NAMES[lang], url = `${BASE_URL}${wholesalePath(p.code)}`, min = minimum(p), name = nameIn(p, lang), size = measuresOf(p.title_es);
    const images = p.images.filter(Boolean), own = (p.description_es ?? '').trim(), design = designOf(name);
    const whole = (design && [p.group && slugTitle(p.group, lang), design].filter(Boolean).join(' · ')) || name, pieces = unitOf(p, lang);
    const measures = sizes.map(s => measuresOf(s.title_es)), bySize = measures.every(Boolean) && new Set(measures).size === sizes.length;
    return {
        '@type': 'Product', '@id': `${url}#product`, name, sku: p.code, url,
        image: images.length > 0 ? images : [OG_IMAGE],
        description: [productText(p, lang).intro, own].filter(Boolean).join(' '),
        // Always in Spanish: Google refuses a category without Latin letters.
        ...(p.group ? { category: slugTitle(p.group, 'es') } : {}),
        itemCondition: 'https://schema.org/NewCondition',
        ...(size ? { size } : {}),
        additionalProperty: [
            { '@type': 'PropertyValue', name: w.minimum, value: min, unitText: pieces.many(min) },
            ...(p.pack && p.pack > 1 ? [{ '@type': 'PropertyValue', name: w.pack, value: p.pack }] : stepOf(p) > 1 ? [{ '@type': 'PropertyValue', name: w.pack, value: stepOf(p) }] : []),
            ...(p.box_units ? [{ '@type': 'PropertyValue', name: w.box, value: p.box_units }] : []),
        ],
        ...(sizes.length > 1 ? {
            isVariantOf: {
                '@type': 'ProductGroup', '@id': `${BASE_URL}${wholesalePath(sizes[0].code)}#sizes`, productGroupID: sizesId(sizes), name: whole,
                description: `${whole}: ${(bySize ? measures : optionsOf(sizes, lang)).join(', ')}`,
                variesBy: [bySize ? 'https://schema.org/size' : 'https://schema.org/color'], hasVariant: sizes.filter(s => s.id !== p.id).map(s => ({ url: `${BASE_URL}${wholesalePath(s.code)}` })),
            },
        } : {}),
        offers: {
            '@type': 'Offer', url, priceCurrency: 'MXN', price: lineTotal(p, min),
            eligibleQuantity: { '@type': 'QuantitativeValue', minValue: min, unitText: pieces.many(min) },
            priceSpecification: p.tiers.map(t => ({
                '@type': 'UnitPriceSpecification', price: t.price, priceCurrency: 'MXN',
                referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'C62' }, eligibleQuantity: { '@type': 'QuantitativeValue', minValue: t.min, unitCode: 'C62' },
            })),
            availability: p.in_stock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
            itemCondition: 'https://schema.org/NewCondition', businessFunction: 'http://purl.org/goodrelations/v1#Sell',
            seller: { '@type': 'Organization', '@id': `${BASE_URL}/#organization`, name: 'DESCU' }, areaServed: { '@type': 'Country', name: 'Mexico' },
            shippingDetails: { '@type': 'OfferShippingDetails', shippingRate: { '@type': 'MonetaryAmount', value: WHOLESALE_SHIPPING.parcelMxn, currency: 'MXN' }, shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'MX' } },
        },
    };
};
