import { presentable } from '../domain/wholesaleChecks.js';
import { categoryById, groupById } from '../domain/wholesaleGroups.js';
import { colourOf, designOf, materialOf, measuresOf } from '../domain/wholesaleKinds.js';
import { WHOLESALE_SHIPPING, lineTotal, minimum, stepOf, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { SHIPS_IN_DAYS } from '../domain/wholesaleOrders.js';
import { commonOf, optionsOf } from '../domain/wholesaleShelf.js';
import { returnPolicy, shippingDetails } from './schema.js';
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
 * What tells the goods of a design apart, in a word search engines know, and what it is for each of them: all of them have to
 * say it, or Google drops the product. Null where nothing does, their names being the same.
 */
const differenceOf = (all: WholesaleProduct[], lang: SeoLang): { by: 'size' | 'color' | 'pattern'; values: string[] } | null => {
    if (all.length < 2) return null;
    const each = (values: (string | null)[]) => (values.every(Boolean) && new Set(values).size === all.length ? values as string[] : null);
    const size = each(all.map(p => measuresOf(p.title_es))), color = each(all.map(p => colourOf({ title_es: p.title_es })));
    if (size || color) return size ? { by: 'size', values: size } : { by: 'color', values: color! };
    const options = optionsOf(all, lang);
    return options.some((o, i) => o === all[i].code) ? null : { by: 'pattern', values: options };
};

/** Here a maker's name counts, and the shop's own would be wrong: what goes on the skin or into the mouth, and electric things. */
const MAKERS_NAME = new Set(['belleza-otros', 'cabello', 'cuidado-de-la-piel', 'cuidado-personal', 'maquillaje', 'perfumes', 'unas', 'aparatos', 'herramientas']);
/**
 * A brand is asked of every product. Everyday goods nobody puts a name on, a mug or a gift bag, are sold under the name of the shop
 * that sells them, as Google says of such goods (support.google.com/merchants/answer/13447092). Whatever carries somebody else's name
 * says nothing here rather than something wrong; and there is no bar code in it, because anybody could find the supplier with that.
 */
export const isGeneric = (p: Pick<WholesaleProduct, 'title_es' | 'title_zh' | 'group' | 'category'>): boolean =>
    !['electronica', 'alimentos', 'otros'].includes(groupById(p.group)?.category ?? p.category) && !MAKERS_NAME.has(p.group ?? '') && presentable(p);

/**
 * The price is the smallest order, what somebody really pays; the price of a piece and of bigger quantities stand beside
 * it. `sizes`: the same design in every size, this one included.
 */
export const productSchema = (p: WholesaleProduct, sizes: WholesaleProduct[], lang: SeoLang) => {
    const w = NAMES[lang], url = `${BASE_URL}${wholesalePath(p.code)}`, min = minimum(p), name = nameIn(p, lang);
    const at = sizes.findIndex(s => s.id === p.id), difference = at < 0 ? null : differenceOf(sizes, lang), mine = (by: string) => (difference?.by === by ? difference.values[at] : undefined);
    const size = mine('size') ?? measuresOf(p.title_es), color = mine('color') ?? colourOf(p), material = materialOf(p), pattern = mine('pattern');
    const images = p.images.filter(Boolean), own = (p.description_es ?? '').trim(), design = designOf(name);
    const whole = (design && [p.group && slugTitle(p.group, lang), design].filter(Boolean).join(' · ')) || (sizes.length > 1 && commonOf(sizes, lang)) || name, pieces = unitOf(p, lang);
    return {
        '@type': 'Product', '@id': `${url}#product`, name, sku: p.code, url,
        image: images.length > 0 ? images : [OG_IMAGE],
        description: [productText(p, lang).intro, own].filter(Boolean).join(' '),
        // Always in Spanish: Google refuses a category without Latin letters.
        ...(p.group ? { category: slugTitle(p.group, 'es') } : {}),
        ...(isGeneric(p) ? { brand: { '@type': 'Brand', name: 'DESCU' } } : {}),
        itemCondition: 'https://schema.org/NewCondition',
        ...(size ? { size } : {}), ...(color ? { color } : {}), ...(material ? { material } : {}), ...(pattern ? { pattern } : {}),
        additionalProperty: [
            { '@type': 'PropertyValue', name: w.minimum, value: min, unitText: pieces.many(min) },
            ...(p.pack && p.pack > 1 ? [{ '@type': 'PropertyValue', name: w.pack, value: p.pack }] : stepOf(p) > 1 ? [{ '@type': 'PropertyValue', name: w.pack, value: stepOf(p) }] : []),
            ...(p.box_units ? [{ '@type': 'PropertyValue', name: w.box, value: p.box_units }] : []),
        ],
        ...(difference ? {
            isVariantOf: {
                '@type': 'ProductGroup', '@id': `${BASE_URL}${wholesalePath(sizes[0].code)}#sizes`, productGroupID: sizesId(sizes), name: whole,
                description: `${whole}: ${difference.values.join(', ')}`,
                variesBy: [`https://schema.org/${difference.by}`], hasVariant: sizes.filter(s => s.id !== p.id).map(s => ({ url: `${BASE_URL}${wholesalePath(s.code)}` })),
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
            shippingDetails: shippingDetails(WHOLESALE_SHIPPING.parcelMxn, SHIPS_IN_DAYS), hasMerchantReturnPolicy: returnPolicy,
        },
    };
};
