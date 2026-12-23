import { BASE_URL, SITE_TEXT, htmlLangFor, type QA, type SeoLang } from './site.js';

/** Structured data (schema.org) that several kinds of pages carry. */

export const breadcrumbSchema = (crumbs: { name: string; path: string }[]) => ({
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: `${BASE_URL}${c.path}` })),
});

export const websiteSchema = (lang: SeoLang) => ({
    '@type': 'WebSite',
    '@id': `${BASE_URL}/#website`,
    name: 'DESCU',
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
    url: `${BASE_URL}/`,
    logo: { '@type': 'ImageObject', url: `${BASE_URL}/logo-512.png`, width: 512, height: 512 },
    sameAs: [
        'https://www.facebook.com/profile.php?id=61572770731498',
        'https://www.instagram.com/descumarketplace',
        'https://x.com/descumarketplace',
        'https://play.google.com/store/apps/details?id=com.venya.marketplace',
    ],
    areaServed: { '@type': 'Country', name: 'Mexico' },
    knowsLanguage: ['es', 'en', 'zh'],
});

export const faqSchema = (faq: QA[]) => ({ '@type': 'FAQPage', mainEntity: faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
