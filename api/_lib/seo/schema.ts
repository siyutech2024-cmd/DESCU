import { COMPANY } from '../domain/company.js';
import { CARRIER_DAYS } from '../domain/shippingPrices.js';
import { GOOGLE_PLAY, SOCIAL } from '../domain/social.js';
import { BASE_URL, CONTACT_EMAIL, CONTACT_PATH, RETURNS_PATH, SITE_TEXT, WHOLESALE_WHATSAPP, htmlLangFor, type QA, type SeoLang } from './site.js';

/** Structured data (schema.org) that several kinds of pages carry. */

export const breadcrumbSchema = (crumbs: { name: string; path: string }[]) => ({
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: `${BASE_URL}${c.path}` })),
});

export const websiteSchema = (lang: SeoLang) => ({
    '@type': 'WebSite',
    '@id': `${BASE_URL}/#website`,
    name: 'DESCU',
    alternateName: 'descu.ai',
    url: `${BASE_URL}/`,
    inLanguage: htmlLangFor(lang),
    description: SITE_TEXT[lang].shortDesc,
    publisher: { '@id': `${BASE_URL}/#organization` },
    potentialAction: {
        '@type': 'SearchAction',
        target: { '@type': 'EntryPoint', urlTemplate: `${BASE_URL}/buscar?q={search_term_string}` },
        'query-input': 'required name=search_term_string',
    },
});

export const organizationSchema = () => ({
    '@type': 'Organization',
    '@id': `${BASE_URL}/#organization`,
    name: 'DESCU',
    alternateName: ['DESCU México', 'DESCU Mayoreo', 'descu.ai'],
    legalName: COMPANY.legalName,
    taxID: COMPANY.rfc,
    address: { '@type': 'PostalAddress', streetAddress: COMPANY.street, addressLocality: COMPANY.borough, addressRegion: COMPANY.city, postalCode: COMPANY.zip, addressCountry: 'MX' },
    url: `${BASE_URL}/`,
    foundingDate: '2024',
    email: CONTACT_EMAIL,
    telephone: `+${WHOLESALE_WHATSAPP}`,
    contactPoint: [
        { '@type': 'ContactPoint', contactType: 'sales', telephone: `+${WHOLESALE_WHATSAPP}`, url: `${BASE_URL}${CONTACT_PATH}`, areaServed: 'MX', availableLanguage: ['es', 'en', 'zh'] },
        { '@type': 'ContactPoint', contactType: 'customer service', email: CONTACT_EMAIL, url: `${BASE_URL}${CONTACT_PATH}`, areaServed: 'MX', availableLanguage: ['es', 'en', 'zh'] },
    ],
    hasMerchantReturnPolicy: { '@type': 'MerchantReturnPolicy', merchantReturnLink: `${BASE_URL}${RETURNS_PATH}` },
    logo: { '@type': 'ImageObject', url: `${BASE_URL}/logo-512.png`, width: 512, height: 512 },
    sameAs: [...Object.values(SOCIAL), GOOGLE_PLAY],
    areaServed: { '@type': 'Country', name: 'Mexico' },
    knowsLanguage: ['es', 'en', 'zh'],
});

export const faqSchema = (faq: QA[]) => ({ '@type': 'FAQPage', mainEntity: faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });

const daysFrom = (minValue: number, maxValue: number) => ({ '@type': 'QuantitativeValue', minValue, maxValue, unitCode: 'DAY' });
/** What sending something inside Mexico costs and how long it takes: the days until it leaves, and the days with the carrier. */
export const shippingDetails = (mxn: number, leavesIn: number) => ({
    '@type': 'OfferShippingDetails', shippingRate: { '@type': 'MonetaryAmount', value: mxn, currency: 'MXN' }, shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'MX' },
    deliveryTime: { '@type': 'ShippingDeliveryTime', handlingTime: daysFrom(0, leavesIn), transitTime: daysFrom(CARRIER_DAYS.from, CARRIER_DAYS.to) },
});
/**
 * Goods go back only when they came damaged, incomplete or wrong, and the page behind the link says how. schema.org has no word
 * for that; of its three, "no returns" is the one that does not promise a buyer who changes their mind more than there is.
 */
export const returnPolicy = { '@type': 'MerchantReturnPolicy', applicableCountry: 'MX', returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted', merchantReturnLink: `${BASE_URL}${RETURNS_PATH}` };
