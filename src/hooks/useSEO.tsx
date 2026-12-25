import { useEffect } from 'react';
import { useLanguage } from '@/i18n';
import type { Language } from '@/types';

/**
 * Per-page <head> management for the SPA: title, description, canonical, hreflang alternates,
 * Open Graph / Twitter tags and a JSON-LD block that mirrors what the bot prerender
 * (api/prerender.ts) serves, so a page looks the same to a crawler that executes JS and to the
 * share-preview fetchers that do not.
 */

const BASE_URL = 'https://descu.ai';
const DEFAULT_IMAGE = `${BASE_URL}/og-image.png`;
const HTML_LANG: Record<Language, string> = { es: 'es-MX', en: 'en', zh: 'zh-CN' };
const OG_LOCALE: Record<Language, string> = { es: 'es_MX', en: 'en_US', zh: 'zh_CN' };

interface SEOProps {
    title: string;
    description?: string;
    image?: string;
    /** Canonical URL override (defaults to the current path, query stripped). */
    url?: string;
    /** What is for sale on the page, for shared links. */
    product?: { price: number; currency?: string; condition?: 'new' | 'used' | null } | null;
    /** Structured data of the page (api/_lib/seo). The same array between renders, please. */
    schema?: object[];
    /** Keep the page out of the index (404s, account screens). */
    noindex?: boolean;
}

const withLang = (path: string, lang: Language) => `${BASE_URL}${path}${lang === 'es' ? '' : `?lang=${lang}`}`;

const upsertMeta = (attr: 'name' | 'property', key: string, content: string | undefined) => {
    let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
    if (!content) { el?.remove(); return; }
    if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
    }
    el.setAttribute('content', content);
};

const upsertLink = (selector: string, attrs: Record<string, string>) => {
    let el = document.head.querySelector<HTMLLinkElement>(selector);
    if (!el) {
        el = document.createElement('link');
        document.head.appendChild(el);
    }
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
};

export const useSEO = ({ title, description, image, url, product, schema: own, noindex }: SEOProps) => {
    const { language, t } = useLanguage();

    useEffect(() => {
        const lang = language;
        document.documentElement.lang = HTML_LANG[lang];
        document.title = title;

        const path = window.location.pathname;
        const urlLang = new URLSearchParams(window.location.search).get('lang');
        // Canonical = path + the language variant actually requested (matches the prerender's per-language canonicals).
        const canonical = url || `${BASE_URL}${path}${urlLang === 'en' || urlLang === 'zh' ? `?lang=${urlLang}` : ''}`;
        const desc = description || t('hero.subtitle');
        const img = image || DEFAULT_IMAGE;

        upsertMeta('name', 'description', desc);
        upsertMeta('name', 'robots', noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large');
        upsertLink('link[rel="canonical"]', { rel: 'canonical', href: canonical });

        // hreflang alternates for the current path (the SPA honours ?lang=)
        if (!url) {
            const alts: [string, string][] = [['es-MX', withLang(path, 'es')], ['en', withLang(path, 'en')], ['zh', withLang(path, 'zh')], ['x-default', withLang(path, 'es')]];
            for (const [hreflang, href] of alts) upsertLink(`link[rel="alternate"][hreflang="${hreflang}"]`, { rel: 'alternate', hreflang, href });
        }

        // Open Graph / Twitter
        upsertMeta('property', 'og:title', title);
        upsertMeta('property', 'og:description', desc);
        upsertMeta('property', 'og:image', img);
        upsertMeta('property', 'og:url', canonical);
        upsertMeta('property', 'og:type', product ? 'product' : 'website');
        upsertMeta('property', 'og:site_name', 'DESCU');
        upsertMeta('property', 'og:locale', OG_LOCALE[lang]);
        upsertMeta('name', 'twitter:card', 'summary_large_image');
        upsertMeta('name', 'twitter:title', title);
        upsertMeta('name', 'twitter:description', desc);
        upsertMeta('name', 'twitter:image', img);
        // The default image and the ones made of listings are 1200×630; any other has unknown dimensions.
        const known = !image || image.startsWith(`${BASE_URL}/foto/`);
        upsertMeta('property', 'og:image:width', known ? '1200' : undefined);
        upsertMeta('property', 'og:image:height', known ? '630' : undefined);

        upsertMeta('property', 'product:price:amount', product ? String(product.price || 0) : undefined);
        upsertMeta('property', 'product:price:currency', product ? product.currency || 'MXN' : undefined);
        upsertMeta('property', 'product:condition', product?.condition ?? undefined);

        // JSON-LD for this page
        let schema: unknown;
        if (own) {
            schema = { '@context': 'https://schema.org', '@graph': own };
        } else {
            schema = {
                '@context': 'https://schema.org',
                '@type': 'WebPage',
                name: title,
                description: desc,
                url: canonical,
                inLanguage: HTML_LANG[lang],
                isPartOf: { '@type': 'WebSite', name: 'DESCU', url: `${BASE_URL}/` },
            };
        }

        let script = document.getElementById('dynamic-seo-schema') as HTMLScriptElement | null;
        if (!script) {
            script = document.createElement('script');
            script.id = 'dynamic-seo-schema';
            script.type = 'application/ld+json';
            document.head.appendChild(script);
        }
        script.textContent = JSON.stringify(schema).replace(/</g, '\\u003c');
    }, [title, description, image, url, product, own, noindex, language, t]);
};
