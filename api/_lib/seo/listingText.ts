import { normalizeCategory } from '../domain/categories.js';
import { conditionOf } from '../domain/condition.js';
import { WAITS } from '../domain/deadlines.js';
import { shippingFeeFor } from '../domain/shippingPrices.js';
import { amount } from '../domain/wholesaleOrder.js';
import { ALL_MEXICO_SLUG } from './cities.js';
import { breadcrumbSchema, faqSchema, returnPolicy, shippingDetails } from './schema.js';
import { BASE_URL, OG_IMAGE, SITE_FACTS, categoryLabel, landingPath, type QA, type SeoLang } from './site.js';

/**
 * What the page of a second-hand listing says to search engines and assistants. The page people see and the one crawlers
 * get take it from here, so both say the same. Only what the listing itself holds: how it changes hands, and new or used
 * when the seller said so.
 */
export interface ListingFacts {
    id: string; price?: number | string | null; currency?: string | null; category?: string | null; subcategory?: string | null; status?: string | null;
    title?: string | null; title_es?: string | null; title_en?: string | null; title_zh?: string | null;
    description?: string | null; description_es?: string | null; description_en?: string | null; description_zh?: string | null;
    condition?: string | null; delivery_type?: string | null; parcel?: string | null; images?: string[] | null; seller_name?: string | null;
    city?: string | null; town?: string | null; location_display_name?: string | null; latitude?: number | null; longitude?: number | null;
}

const TITLE_FITS = 65, DESCRIPTION_FITS = 158;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export const listingWord = (l: ListingFacts, field: 'title' | 'description', lang: SeoLang): string =>
    l[`${field}_${lang}`] || l[`${field}_es`] || l[field] || l[`${field}_en`] || l[`${field}_zh`] || '';
/** '' when nobody knows; the database holds "Unknown" as well. */
export const listingCity = (l: ListingFacts): string => [l.city, l.town].find(c => c && c !== 'Unknown') || '';

const money = (l: ListingFacts) => `$${amount(Number(l.price) || 0)} ${l.currency || 'MXN'}`;
const ships = (l: ListingFacts) => l.delivery_type === 'shipping' || l.delivery_type === 'both';
const FEE = `${SITE_FACTS.platformFeePercent}%`;

const CONDITION: Record<SeoLang, Record<'new' | 'used', string>> = { es: { new: 'nuevo', used: 'usado' }, en: { new: 'new', used: 'used' }, zh: { new: '全新', used: '二手' } };

/** Title and description for the tab, search results and shared links. */
export const listingHead = (l: ListingFacts, lang: SeoLang): { title: string; desc: string } => {
    const name = listingWord(l, 'title', lang) || 'DESCU', price = money(l), city = listingCity(l), said = conditionOf(l);
    const whole = { es: `${name}, ${price} en ${city}`, en: `${name}, ${price} in ${city}`, zh: `${name}，${price}，${city}` }[lang];
    const facts = [price, said && CONDITION[lang][said], city && { es: `en ${city}`, en: `in ${city}`, zh: city }[lang]].filter(Boolean).join(lang === 'zh' ? '，' : ', ');
    const words = listingWord(l, 'description', lang).replace(/\s+/g, ' ').trim();
    return { title: `${city && whole.length <= TITLE_FITS - 8 ? whole : `${name}, ${price}`} | DESCU`, desc: cut(lang === 'zh' ? `${words ? facts : `${name}，${facts}`}。${words}` : words ? `${facts}. ${words}` : `${name}. ${facts}.`, DESCRIPTION_FITS) };
};

/** "Mochila Roja - ¡Nuevo!" → "Mochila Roja", so that a question does not end in !? */
const calm = (name: string) => name.replace(/\s+[-–|]\s*[^-–|]{1,40}[!！]$/u, '').replace(/[\s.!！]+$/u, '') || name;

/** What buyers ask about every listing, answered from this one. */
export const listingFaq = (l: ListingFacts, lang: SeoLang): QA[] => {
    const name = calm(listingWord(l, 'title', lang)), price = money(l), city = listingCity(l), said = conditionOf(l), way = l.delivery_type, SHIPPING = `$${shippingFeeFor(l.parcel)} MXN`;
    if (l.status === 'sold') return [{
        es: { q: `¿Sigue disponible ${name}?`, a: `No, ya se vendió. Se anunció en ${price}.` },
        en: { q: `Is ${name} still available?`, a: `No, it has been sold. It was listed for ${price}.` },
        zh: { q: `${name}还在卖吗？`, a: `已经卖掉了，当时标价 ${price}。` },
    }[lang]];

    if (lang === 'en') return [
        { q: `How much is ${name}?`, a: `${price} on DESCU.${said === 'new' ? ' The seller says it is new.' : said === 'used' ? ' It is second-hand.' : ''} ${way === 'shipping' ? `It is paid online by card: a ${FEE} service fee and ${SHIPPING} for shipping are added.` : `You can make an offer in the chat. Paying online adds a ${FEE} service fee; cash has no fee.`}` },
        { q: `How do I buy ${name} on DESCU?`, a: way === 'shipping' ? 'Pay online by card on DESCU and the seller sends it to your home in Mexico. The money is released to the seller when you confirm that it arrived. You can ask questions in the chat first.'
            : way === 'both' ? `Message the seller in the DESCU chat. Pick it up in person${city ? ` in ${city}` : ''} and pay cash or by card, or have it sent and pay online. Online payments are released to the seller when you confirm that you received it.`
                : `Message the seller in the DESCU chat and agree where to meet${city ? ` in ${city}` : ''}. Pay cash when you receive it, or online by card; online payments are released to the seller when you confirm that you received it.` },
        { q: `How is ${name} delivered?`, a: way === 'meetup' ? `In person${city ? ` in ${city}` : ''}, Mexico. This seller does not ship.` : way === 'shipping' ? `Shipped to homes in Mexico for ${SHIPPING}${city ? `, from ${city}` : ''}.` : way === 'both' ? `In person${city ? ` in ${city}` : ''}, or shipped to homes in Mexico for ${SHIPPING}.` : `As agreed with the seller in the chat.${city ? ` The item is in ${city}, Mexico.` : ''}` },
    ];
    if (lang === 'zh') return [
        { q: `${name}多少钱？`, a: `DESCU 上标价 ${price}。${said === 'new' ? '卖家说是全新的。' : said === 'used' ? '是二手的。' : ''}${way === 'shipping' ? `用银行卡在线付款，另加 ${FEE} 服务费和 ${SHIPPING} 运费。` : `可以在聊天里出价。在线付款另加 ${FEE} 服务费，付现金不收费。`}` },
        { q: `怎么在 DESCU 买${name}？`, a: way === 'shipping' ? '在 DESCU 用银行卡付款，卖家寄到你在墨西哥的地址。你确认收到以后，钱才会给卖家。付款前可以先在聊天里问清楚。'
            : way === 'both' ? `在 DESCU 聊天里联系卖家。可以${city ? `在 ${city} ` : ''}当面取，付现金或刷卡；也可以在线付款让卖家寄来。在线付的钱，你确认收到以后才会给卖家。`
                : `在 DESCU 聊天里联系卖家，约好${city ? `在 ${city} ` : ''}见面的地点。收到时付现金，或者在线刷卡；在线付的钱，你确认收到以后才会给卖家。` },
        { q: `${name}怎么交付？`, a: way === 'meetup' ? `${city ? `在墨西哥 ${city} ` : '在墨西哥'}当面交付。这位卖家不寄送。` : way === 'shipping' ? `寄到墨西哥境内的地址，运费 ${SHIPPING}${city ? `，从 ${city} 寄出` : ''}。` : way === 'both' ? `${city ? `在 ${city} ` : ''}当面交付，或者寄到墨西哥境内的地址，运费 ${SHIPPING}。` : `在聊天里和卖家商量。${city ? `商品在墨西哥 ${city}。` : ''}` },
    ];
    return [
        { q: `¿Cuánto cuesta ${name}?`, a: `${price} en DESCU.${said === 'new' ? ' El vendedor dice que es nuevo.' : said === 'used' ? ' Es de segunda mano.' : ''} ${way === 'shipping' ? `Se paga en línea con tarjeta: se suman la comisión de servicio del ${FEE} y ${SHIPPING} de envío.` : `Puedes hacer una oferta por el chat. Si pagas en línea se suma una comisión de servicio del ${FEE}; en efectivo no hay comisión.`}` },
        { q: `¿Cómo compro ${name} en DESCU?`, a: way === 'shipping' ? 'Lo pagas en línea con tarjeta en DESCU y el vendedor lo manda a tu domicilio en México. El dinero se libera al vendedor cuando confirmas que lo recibiste. Antes puedes hacerle preguntas por el chat.'
            : way === 'both' ? `Escribe al vendedor por el chat de DESCU. Puedes recogerlo en persona${city ? ` en ${city}` : ''} y pagar en efectivo o con tarjeta, o pedir que te lo mande y pagar en línea. Lo que pagas en línea se libera al vendedor cuando confirmas que lo recibiste.`
                : `Escribe al vendedor por el chat de DESCU y acuerden dónde verse${city ? ` en ${city}` : ''}. Pagas en efectivo al recibirlo, o en línea con tarjeta; lo que pagas en línea se libera al vendedor cuando confirmas que lo recibiste.` },
        { q: `¿Cómo se entrega ${name}?`, a: way === 'meetup' ? `En persona${city ? ` en ${city}` : ''}, México. Este vendedor no hace envíos.` : way === 'shipping' ? `Con envío a domicilio en México por ${SHIPPING}${city ? `. Sale de ${city}` : ''}.` : way === 'both' ? `En persona${city ? ` en ${city}` : ''}, o con envío a domicilio en México por ${SHIPPING}.` : `Como lo acuerdes con el vendedor por el chat.${city ? ` El artículo está en ${city}, México.` : ''}` },
    ];
};

/** Home › category › listing, the listing with its offer, and the questions. */
export const listingSchema = (l: ListingFacts, lang: SeoLang): object[] => {
    const name = listingWord(l, 'title', lang) || 'DESCU', url = `${BASE_URL}/product/${l.id}`, category = normalizeCategory(l.category), city = listingCity(l), said = conditionOf(l), status = l.status || 'active';
    const images = (l.images ?? []).filter(Boolean), sold = status === 'sold';
    const condition = said ? { itemCondition: `https://schema.org/${said === 'new' ? 'NewCondition' : 'UsedCondition'}` } : {};
    return [
        breadcrumbSchema([
            { name: { es: 'Inicio', en: 'Home', zh: '首页' }[lang], path: '/' },
            { name: categoryLabel(category, lang), path: landingPath(category, ALL_MEXICO_SLUG) },
            { name, path: `/product/${l.id}` },
        ]),
        {
            '@type': 'Product', '@id': `${url}#product`, name, sku: l.id, url,
            image: images.length > 0 ? images : [OG_IMAGE],
            description: cut(listingWord(l, 'description', lang).replace(/\s+/g, ' ').trim() || name, 1000),
            // Always in Spanish: Google refuses a category without Latin letters.
            category: categoryLabel(category, 'es'),
            ...condition,
            ...(l.subcategory ? { additionalProperty: [{ '@type': 'PropertyValue', name: 'subcategory', value: l.subcategory }] } : {}),
            offers: {
                '@type': 'Offer', url, priceCurrency: l.currency || 'MXN', price: Number(l.price) || 0,
                availability: `https://schema.org/${sold ? 'SoldOut' : status === 'active' ? 'InStock' : 'OutOfStock'}`,
                ...condition,
                seller: { '@type': 'Person', name: l.seller_name || { es: 'Vendedor DESCU', en: 'DESCU seller', zh: 'DESCU 卖家' }[lang] },
                areaServed: { '@type': 'Country', name: 'Mexico' },
                ...(ships(l) ? { shippingDetails: shippingDetails(shippingFeeFor(l.parcel), Math.round(WAITS.ship / 86_400_000)) } : {}),
                hasMerchantReturnPolicy: returnPolicy,
                ...(city ? {
                    availableAtOrFrom: {
                        '@type': 'Place', name: l.location_display_name || city,
                        address: { '@type': 'PostalAddress', addressLocality: city, ...(l.town && l.town !== city && l.town !== 'Unknown' ? { addressRegion: l.town } : {}), addressCountry: 'MX' },
                        ...(l.latitude && l.longitude ? { geo: { '@type': 'GeoCoordinates', latitude: l.latitude, longitude: l.longitude } } : {}),
                    },
                } : {}),
            },
        },
        faqSchema(listingFaq(l, lang)),
    ];
};
