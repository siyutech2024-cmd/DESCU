import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { orderFromList, readList } from './_lib/domain/wholesaleOrder.js';
import { SHOP_TYPES } from './_lib/domain/shops.js';
import type { WholesaleProduct } from './_lib/domain/wholesaleOrder.js';
import { isSlug } from './_lib/domain/wholesaleShelf.js';
import { typeBySlug } from './_lib/domain/wholesaleTypes.js';
import { directory, glanceAt, goodsBy, lookAt, orNothing, propose, type HeldCategory } from './_lib/services/wholesaleCatalogue.js';
import type { PageCard } from './_lib/domain/pages.js';
import { livePages, pageView, pagesAbout, wantedNow } from './_lib/services/pageService.js';
import { CANONICAL_CATEGORIES, categoryVariants, normalizeCategory, type CanonicalCategory } from './_lib/domain/categories.js';
import { conditionOf } from './_lib/domain/condition.js';
import { headWord } from './_lib/domain/headWord.js';
import { ALL_MEXICO_SLUG, SEO_CITIES, findCity, productInCity, type SeoCity } from './_lib/seo/cities.js';
import {
    BASE_URL, GUIDES_PATH, HOW_IT_WORKS_PATH, OG_IMAGE, SITE_TEXT, WANTED_PATH, WHOLESALE_PARTNERS_PATH, WHOLESALE_PATH, categoryFromSlug, categoryLabel, categorySlug,
    howItWorksContent, htmlLangFor, landingPath, parseSeoLang, shippingText, type SeoLang,
} from './_lib/seo/site.js';
import { UI, escapeHtml, formatPrice, shell, withLang } from './_lib/seo/html.js';
import { listingCity, listingFaq, listingHead, listingSchema, listingWord, type ListingFacts } from './_lib/seo/listingText.js';
import { breadcrumbSchema, faqSchema, organizationSchema, websiteSchema } from './_lib/seo/schema.js';
import { contentPage, guidesPage, pageLinks, wantedPage } from './_lib/seo/contentPages.js';
import { VERIFICATION_KEY, verificationTags } from './_lib/seo/verification.js';
import { loadShippingPrices } from './_lib/services/shippingPriceService.js';
import { listingPicturePath } from './_lib/domain/pictureNames.js';
import { wholesaleCategoryPage, wholesaleHomePage, wholesaleListPage, wholesalePartnersPage, wholesaleProductPage, wholesaleTeaser, wholesaleTypePage } from './_lib/seo/wholesalePages.js';

/**
 * Bot-facing HTML for the SPA routes (vercel.json rewrites crawler user agents here).
 *
 *   /                          homepage: wholesale for shops first, then second-hand: categories, cities, latest items (ItemList)
 *   /como-funciona             how it works: HowTo ×2 + FAQPage
 *   /mayoreo                   wholesale for shops: how it works, every category, the newest products
 *   /mayoreo?lista=…           one shop's list, for the preview WhatsApp shows under the link (not indexed)
 *   /mayoreo?tienda=…&monto=…  what a kind of shop gets for its money, for the preview of a post (not indexed)
 *   /mayoreo/c/{slug}?p=2      one wholesale category or group, page by page (CollectionPage + ItemList + FAQ)
 *   /mayoreo/de/{slug}         one thing shops ask for by its name, "termos al mayoreo" (domain/wholesaleTypes.ts), in Spanish
 *   /mayoreo/socios            recommending wholesale for a commission
 *   /mayoreo/{code}            wholesale product (Product/Offer for the smallest order + FAQ + related)
 *   /mayoreo/t/{slug}          a theme: chosen wholesale goods with a text (services/pageService.ts)
 *   /guias, /guias/{slug}      guides written in the back office (Article + FAQ)
 *   /busco, /busco/{slug}      what people want to buy second-hand (Demand + what is on sale)
 *   /buy/{category}/in/{city}  programmatic landing page (CollectionPage + ItemList)
 *   /product/{id}              product page (Product/Offer + FAQ + related items)
 *
 * `?lang=es|en|zh` selects the language (the SPA honours the same parameter, so the
 * hreflang alternates point at real pages). Everything else is Spanish, the market language.
 */

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

const LISTING_COLUMNS = 'id, title, title_es, title_en, title_zh, price, currency, status, delivery_type, images, category, subcategory, city, town, location_display_name, created_at, updated_at';

type Listing = ListingFacts & { district?: string | null; created_at?: string | null; updated_at?: string | null; deleted_at?: string | null };

// ---------- helpers ----------

const cityName = (city: SeoCity, lang: SeoLang) => (lang === 'en' ? city.nameEn : lang === 'zh' ? city.nameZh : city.name);
const countryName = (lang: SeoLang) => (lang === 'en' ? 'Mexico' : lang === 'zh' ? '墨西哥' : 'México');

/** The picture under a shared link: always a JPEG, since many chat apps do not show the WebP photos themselves. */
const preview = (p: Listing): string => (p.images?.[0] ? `${BASE_URL}${listingPicturePath(p)}` : OG_IMAGE);

// ---------- shared fragments ----------

function listingCard(p: Listing, lang: SeoLang): string {
    const title = listingWord(p, 'title', lang) || 'Producto';
    const image = p.images?.[0];
    const city = listingCity(p);
    return `<li class="card">
        ${image ? `<a href="${withLang(`/product/${p.id}`, lang)}"><img src="${escapeHtml(image)}" alt="${escapeHtml(title)}" loading="lazy" width="400" height="400" /></a>` : ''}
        <div class="b">
            <h3 class="t"><a href="${withLang(`/product/${p.id}`, lang)}">${escapeHtml(title)}</a></h3>
            <p class="p">${formatPrice(Number(p.price) || 0, p.currency || 'MXN')}</p>
            <p class="m">${escapeHtml(categoryLabel(p.category, lang))}${city ? ` · ${escapeHtml(city)}` : ''}</p>
        </div>
    </li>`;
}

const listingGrid = (items: Listing[], lang: SeoLang) => `<ul class="grid">${items.map(p => listingCard(p, lang)).join('\n')}</ul>`;

function itemList(name: string, items: Listing[], lang: SeoLang) {
    return {
        '@type': 'ItemList',
        name,
        numberOfItems: items.length,
        itemListElement: items.map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            url: `${BASE_URL}/product/${p.id}`,
            name: listingWord(p, 'title', lang) || 'Producto',
            image: p.images?.[0] || OG_IMAGE,
        })),
    };
}

const categoryChips = (lang: SeoLang, citySlug: string, except?: CanonicalCategory | null) =>
    `<ul class="chips">${CANONICAL_CATEGORIES.filter(c => c !== except).map(c =>
        `<li><a href="${withLang(landingPath(c, citySlug), lang)}">${escapeHtml(categoryLabel(c, lang))}</a></li>`).join('')}</ul>`;

const cityChips = (lang: SeoLang, category: CanonicalCategory | null, except?: string) => {
    const seg = category ? categorySlug(category) : 'all';
    const all = except === ALL_MEXICO_SLUG ? '' : `<li><a href="${withLang(`/buy/${seg}/in/${ALL_MEXICO_SLUG}`, lang)}">${escapeHtml(countryName(lang))}</a></li>`;
    return `<ul class="chips">${all}${SEO_CITIES.filter(c => c.slug !== except).map(c =>
        `<li><a href="${withLang(`/buy/${seg}/in/${c.slug}`, lang)}">${escapeHtml(cityName(c, lang))}</a></li>`).join('')}</ul>`;
};

// ---------- data ----------

async function fetchActive(supabase: SupabaseClient, opts: { category?: CanonicalCategory | null; limit: number; exclude?: string }): Promise<Listing[]> {
    let q = supabase.from('products').select(LISTING_COLUMNS).eq('status', 'active').is('deleted_at', null)
        .order('created_at', { ascending: false }).limit(opts.limit);
    if (opts.category) q = q.in('category', categoryVariants(opts.category));
    if (opts.exclude) q = q.neq('id', opts.exclude);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []) as Listing[];
}

const RELATED = 8;
/** The same kind of thing first, found by the word that names it; filled up with what is new in the category. */
async function similarTo(supabase: SupabaseClient, p: Listing): Promise<Listing[]> {
    const alike = async (): Promise<Listing[]> => {
        const thing = headWord(p.title_es || p.title || '');
        if (!thing) return [];
        try {
            const { data } = await supabase.rpc('search_any', {
                p_terms: [thing], p_categories: null, p_country: 'MX', p_lat: null, p_lng: null, p_radius_km: null, p_min_price: null, p_max_price: null, p_delivery: null, p_sort: 'relevance', p_limit: RELATED + 1, p_offset: 0,
            });
            return (data ?? []) as Listing[];
        } catch {
            return [];
        }
    };
    const found = (await Promise.all([alike(), fetchActive(supabase, { category: normalizeCategory(p.category), limit: RELATED, exclude: p.id })])).flat();
    return [...new Map(found.filter(x => x.id !== p.id && (x.status ?? 'active') === 'active').map(x => [x.id, x])).values()].slice(0, RELATED);
}

// ---------- pages ----------

function homePage(products: Listing[], wholesale: HeldCategory[], goods: WholesaleProduct[][], pages: PageCard[], verification: string, lang: SeoLang): string {
    const ui = UI[lang];
    const text = SITE_TEXT[lang];
    const how = howItWorksContent(lang);
    const schema = {
        '@context': 'https://schema.org',
        '@graph': [
            organizationSchema(),
            websiteSchema(lang),
            { '@type': 'WebPage', '@id': `${BASE_URL}/`, url: `${BASE_URL}/`, name: text.homeTitle, description: text.homeDesc, inLanguage: htmlLangFor(lang), isPartOf: { '@id': `${BASE_URL}/#website` } },
            itemList(ui.browse, products, lang),
        ],
    };
    const used: Record<SeoLang, string> = { es: 'Segunda mano cerca de ti, con IA', en: 'Second-hand near you, with AI', zh: '用 AI 就近买卖二手' };
    const body = `
        <h1>${escapeHtml(text.homeHeading)}</h1>
        <p>${escapeHtml(text.siteDesc)}</p>
        ${wholesaleTeaser(wholesale, goods, lang)}
        ${pageLinks(pages.filter(p => p.kind !== 'busco').slice(0, 12), lang)}
        <h2><a href="${withLang(`/buy/all/in/${ALL_MEXICO_SLUG}`, lang)}">${escapeHtml(used[lang])}</a></h2>
        <p>${escapeHtml(text.shortDesc)} <a href="${withLang(HOW_IT_WORKS_PATH, lang)}">${escapeHtml(ui.howItWorks)} →</a></p>
        ${categoryChips(lang, ALL_MEXICO_SLUG)}
        <h2>${ui.cities}</h2>
        ${cityChips(lang, null, ALL_MEXICO_SLUG)}
        <h2>${ui.browse} (${products.length})</h2>
        ${listingGrid(products, lang)}
        ${pages.some(p => p.kind === 'busco') ? `<h2><a href="${BASE_URL}${WANTED_PATH}">${ui.wanted}</a></h2><ul class="chips">${pages.filter(p => p.kind === 'busco').slice(0, 24).map(p => `<li><a href="${BASE_URL}/busco/${p.slug}">${escapeHtml(p.q ?? p.title)}</a></li>`).join('')}</ul>` : ''}
        <h2>${escapeHtml(how.sellHeading)}</h2>
        <ol class="steps">${how.sellSteps.map(s => `<li><strong>${escapeHtml(s.name)}.</strong> ${escapeHtml(s.text)}</li>`).join('')}</ol>
        <p><a href="${withLang(HOW_IT_WORKS_PATH, lang)}">${escapeHtml(how.title)} →</a></p>`;
    return shell({ lang, path: '/', title: text.homeTitle, description: text.homeDesc, schema, body, extraHead: `<meta name="geo.placename" content="México" />\n${verification}` });
}

function howItWorksPage(lang: SeoLang): string {
    const ui = UI[lang];
    const how = howItWorksContent(lang);
    const url = `${BASE_URL}${HOW_IT_WORKS_PATH}`;
    const howTo = (name: string, steps: { name: string; text: string }[]) => ({
        '@type': 'HowTo',
        name,
        inLanguage: htmlLangFor(lang),
        totalTime: 'PT2M',
        tool: { '@type': 'HowToTool', name: 'DESCU (descu.ai / Android app)' },
        step: steps.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, name: s.name, text: s.text, url: `${url}#${i < 4 ? 'sell' : 'buy'}-${i + 1}` })),
    });
    const crumbs = [{ name: ui.home, path: '/' }, { name: how.title, path: HOW_IT_WORKS_PATH }];
    const schema = {
        '@context': 'https://schema.org',
        '@graph': [
            organizationSchema(),
            { '@type': 'WebPage', '@id': url, url, name: how.metaTitle, description: how.metaDesc, inLanguage: htmlLangFor(lang), isPartOf: { '@id': `${BASE_URL}/#website` } },
            breadcrumbSchema(crumbs),
            howTo(`${how.sellHeading} — DESCU`, how.sellSteps),
            howTo(`${how.buyHeading} — DESCU`, how.buySteps),
            faqSchema(how.faq),
        ],
    };
    const steps = (list: { name: string; text: string }[], prefix: string) =>
        `<ol class="steps">${list.map((s, i) => `<li id="${prefix}-${i + 1}"><strong>${escapeHtml(s.name)}.</strong> ${escapeHtml(s.text)}</li>`).join('')}</ol>`;
    const body = `
        <h1>${escapeHtml(how.title)}</h1>
        <p>${escapeHtml(how.intro)}</p>
        <h2 id="sell">${escapeHtml(how.sellHeading)}</h2>
        ${steps(how.sellSteps, 'sell')}
        <h2 id="buy">${escapeHtml(how.buyHeading)}</h2>
        ${steps(how.buySteps, 'buy')}
        <section class="faq">
            <h2 id="faq">${escapeHtml(how.faqHeading)}</h2>
            ${how.faq.map(f => `<h3>${escapeHtml(f.q)}</h3><p>${escapeHtml(f.a)}</p>`).join('')}
        </section>
        <h2>${ui.categories}</h2>
        ${categoryChips(lang, ALL_MEXICO_SLUG)}`;
    return shell({ lang, path: HOW_IT_WORKS_PATH, title: how.metaTitle, description: how.metaDesc, schema, body, breadcrumbs: crumbs, ogType: 'article' });
}

function landingPage(products: Listing[], category: CanonicalCategory | null, city: SeoCity | null, lang: SeoLang): string {
    const ui = UI[lang];
    const catLabel = category ? categoryLabel(category, lang) : ui.allItems;
    const place = city ? cityName(city, lang) : countryName(lang);
    const citySlug = city ? city.slug : ALL_MEXICO_SLUG;
    const path = `/buy/${category ? categorySlug(category) : 'all'}/in/${citySlug}`;
    const url = `${BASE_URL}${path}`;

    const titles: Record<SeoLang, string> = {
        es: `${catLabel} de segunda mano en ${place} | DESCU`,
        en: `Used ${catLabel} in ${place}, Mexico | DESCU`,
        zh: `${place}二手${catLabel} | DESCU`,
    };
    const h1s: Record<SeoLang, string> = {
        es: `${catLabel} de segunda mano en ${place}`,
        en: `Used ${catLabel.toLowerCase()} in ${place}`,
        zh: `${place}的二手${catLabel}`,
    };
    const descs: Record<SeoLang, string> = {
        es: `${products.length} ${catLabel.toLowerCase()} de segunda mano en venta en ${place}${city ? `, ${city.state}` : ''}. Compra cerca de ti con pago en custodia (tarjeta) o en efectivo al entregar. Publica gratis con una foto en DESCU.`,
        en: `${products.length} used ${catLabel.toLowerCase()} for sale in ${place}${city ? `, ${city.state}` : ''}, Mexico. Buy nearby with escrow payment (card) or cash at handoff. List for free with one photo on DESCU.`,
        zh: `${place}${city ? `（${city.state}）` : ''}共 ${products.length} 件二手${catLabel}在售。就近购买，支持担保支付（银行卡）或当面付现。在 DESCU 拍照免费发布。`,
    };
    const intro: Record<SeoLang, string> = {
        es: `Anuncios de ${catLabel.toLowerCase()} publicados por personas en ${place}. Cada anuncio muestra precio, fotos y ubicación aproximada; escribe al vendedor por el chat de DESCU para acordar la entrega en persona o el envío (${shippingText('es')}).`,
        en: `${catLabel} listed by people in ${place}. Every listing shows the price, photos and approximate location; message the seller in the DESCU chat to arrange an in-person handoff or shipping (${shippingText('en')}).`,
        zh: `${place}的用户发布的二手${catLabel}。每个商品都有价格、照片和大致位置；通过 DESCU 聊天联系卖家，约定当面交易或配送（${shippingText('zh')}）。`,
    };

    const crumbs = [
        { name: ui.home, path: '/' },
        ...(category ? [{ name: catLabel, path: landingPath(category, ALL_MEXICO_SLUG) }] : []),
        { name: place, path },
    ];
    const schema = {
        '@context': 'https://schema.org',
        '@graph': [
            organizationSchema(),
            { '@type': 'CollectionPage', '@id': url, url, name: h1s[lang], description: descs[lang], inLanguage: htmlLangFor(lang), isPartOf: { '@id': `${BASE_URL}/#website` }, ...(city ? { about: { '@type': 'City', name: city.name, containedInPlace: { '@type': 'Country', name: 'Mexico' } } } : {}) },
            breadcrumbSchema(crumbs),
            itemList(h1s[lang], products, lang),
        ],
    };

    const body = `
        <h1>${escapeHtml(h1s[lang])}</h1>
        <p>${escapeHtml(intro[lang])}</p>
        ${products.length > 0
            ? `<p class="muted">${products.length} ${ui.items}</p>${listingGrid(products, lang)}`
            : `<p>${escapeHtml(ui.noItems)} <a href="${withLang('/', lang)}">${escapeHtml(ui.viewAll)}</a></p>`}
        <h2>${escapeHtml(catLabel)} ${escapeHtml(ui.otherCities)}</h2>
        ${cityChips(lang, category, citySlug)}
        <h2>${escapeHtml(ui.otherCategories)} ${escapeHtml(place)}</h2>
        ${categoryChips(lang, citySlug, category)}`;

    // Thin page guard: an empty combination is crawlable (links) but not indexable.
    const robots = products.length === 0 ? 'noindex, follow' : undefined;
    const shown = products.find(p => p.images?.[0]), ogImage = shown && preview(shown);
    return shell({
        lang, path, title: titles[lang], description: descs[lang], robots, schema, body, breadcrumbs: crumbs, ogImage, part: 'usado',
        extraHead: `<meta name="geo.placename" content="${escapeHtml(city ? city.name : 'México')}" />`,
    });
}

function productPage(p: Listing, related: Listing[], lang: SeoLang): string {
    const ui = UI[lang];
    const title = listingWord(p, 'title', lang) || 'DESCU', description = listingWord(p, 'description', lang), city = listingCity(p), said = conditionOf(p);
    const category = normalizeCategory(p.category), catLabel = categoryLabel(category, lang);
    const images = (p.images || []).filter(Boolean);
    const currency = p.currency || 'MXN', price = Number(p.price) || 0, status = p.status || 'active';
    const sellerName = p.seller_name || (lang === 'en' ? 'DESCU seller' : lang === 'zh' ? 'DESCU 卖家' : 'Vendedor DESCU');
    const head = listingHead(p, lang), faq = listingFaq(p, lang), schema = listingSchema(p, lang);
    const path = `/product/${p.id}`;
    const statusTag = status === 'sold' ? ` [${ui.sold}]` : status !== 'active' ? ` [${ui.unavailable}]` : '';
    const published = p.created_at ? new Date(p.created_at).toLocaleDateString(htmlLangFor(lang), { year: 'numeric', month: 'long', day: 'numeric' }) : '';
    const fact = (name: string, html: string) => `<dt>${name}</dt><dd>${html}</dd>`;
    const body = `
        <article>
            ${images.length > 0 ? `<div class="hero"><img src="${escapeHtml(images[0])}" alt="${escapeHtml(title)}" width="800" height="520" /></div>` : ''}
            <h1>${escapeHtml(title)}${statusTag}</h1>
            <p class="price">${formatPrice(price, currency)}</p>
            <dl>
                ${fact(ui.category, `<a href="${withLang(landingPath(category, ALL_MEXICO_SLUG), lang)}">${escapeHtml(catLabel)}</a>${p.subcategory ? ` › ${escapeHtml(p.subcategory)}` : ''}`)}
                ${said ? fact(ui.condition, ui[said]) : ''}
                ${p.delivery_type && ui[p.delivery_type] ? fact(ui.delivery, ui[p.delivery_type]) : ''}
                ${city ? fact(ui.location, `${escapeHtml(city)}, ${countryName(lang)}`) : ''}
                ${fact(ui.seller, escapeHtml(sellerName))}
                ${fact(ui.payment, p.delivery_type === 'shipping' ? ui.paymentCard : ui.paymentDesc)}
                ${published ? fact(ui.publishedOn, `<time datetime="${escapeHtml(p.created_at || '')}">${escapeHtml(published)}</time>`) : ''}
            </dl>
            ${description ? `<h2>${ui.desc}</h2>\n            <p>${escapeHtml(description).replace(/\n/g, '<br />')}</p>` : ''}
            ${images.length > 1 ? `<ul class="grid">${images.slice(1, 5).map(img => `<li class="card"><img src="${escapeHtml(img)}" alt="${escapeHtml(title)}" loading="lazy" width="400" height="400" /></li>`).join('')}</ul>` : ''}
            <section class="faq">
                <h2>${ui.faq}</h2>
                ${faq.map(f => `<h3>${escapeHtml(f.q)}</h3><p>${escapeHtml(f.a)}</p>`).join('')}
            </section>
        </article>
        ${related.length > 0 ? `<h2>${ui.related}</h2>${listingGrid(related, lang)}` : ''}
        <h2>${ui.moreIn} ${escapeHtml(catLabel)}</h2>
        ${cityChips(lang, category)}`;

    const extraHead = `
    <meta property="product:price:amount" content="${price}" />
    <meta property="product:price:currency" content="${escapeHtml(currency)}" />
    ${said ? `<meta property="product:condition" content="${said}" />` : ''}
    <meta property="product:availability" content="${status === 'active' ? 'in stock' : 'out of stock'}" />
    ${city ? `<meta name="geo.placename" content="${escapeHtml(city)}" />` : ''}
    ${p.latitude && p.longitude ? `<meta name="geo.position" content="${p.latitude};${p.longitude}" />` : ''}`;

    return shell({
        lang, path, title: head.title, description: head.desc, ogType: 'product', ogImage: preview(p), part: 'usado',
        // sold items stay indexable (SoldOut) — they still rank and link on; unreviewed / inactive ones do not
        robots: ['active', 'sold'].includes(status) ? undefined : 'noindex, follow',
        schema: { '@context': 'https://schema.org', '@graph': schema }, body, extraHead,
        breadcrumbs: [{ name: ui.home, path: '/' }, { name: catLabel, path: landingPath(category, ALL_MEXICO_SLUG) }, { name: title, path }],
    });
}

function notFoundPage(lang: SeoLang): string {
    const t: Record<SeoLang, { title: string; body: string; back: string }> = {
        es: { title: 'Página no encontrada', body: 'El artículo que buscas ya no está disponible o el enlace es incorrecto.', back: 'Ver artículos recientes' },
        en: { title: 'Page not found', body: 'The item you are looking for is no longer available or the link is wrong.', back: 'Browse recent items' },
        zh: { title: '页面不存在', body: '你要找的商品已下架或链接有误。', back: '浏览最新商品' },
    };
    return `<!DOCTYPE html>
<html lang="${htmlLangFor(lang)}">
<head><meta charset="UTF-8" /><title>${t[lang].title} - DESCU</title><meta name="robots" content="noindex" /></head>
<body style="font-family:system-ui,sans-serif;text-align:center;padding:40px">
    <h1>${t[lang].title}</h1><p>${t[lang].body}</p><a href="${withLang('/', lang)}">${t[lang].back}</a>
</body>
</html>`;
}

// ---------- handler ----------

/** Guides, themes and wanted pages; a page that only links to them does without when they cannot be read. */
const written = () => livePages().catch((err: Error): PageCard[] => { console.error('[Prerender] pages:', err.message); return []; });
/** The wholesale categories; pages that only mention them do without when they cannot be read. */
const onSale = () => directory().catch((err: Error): HeldCategory[] => { console.error('[Prerender] wholesale:', err.message); return []; });

const HTML = 'text/html; charset=utf-8';
const CACHE_SHORT = 'public, s-maxage=1800, stale-while-revalidate=3600';
const CACHE_LONG = 'public, s-maxage=3600, stale-while-revalidate=86400';
const CACHE_DAY = 'public, s-maxage=21600, stale-while-revalidate=86400';

export default async function handler(req: any, res: any) {
    const rawPath: string = typeof req.query?.path === 'string' ? req.query.path : '';
    const pathParam = rawPath.replace(/\/+$/, '') || '/';
    const lang = parseSeoLang(req.query?.lang);
    res.setHeader('Content-Type', HTML);

    try {
        if (!supabaseUrl || !supabaseKey) throw new Error('Supabase not configured');
        const supabase = createClient(supabaseUrl, supabaseKey);
        // The pages name them.
        await loadShippingPrices();

        if (pathParam === '/') {
            const [products, wholesale, goods, pages, codes] = await Promise.all([
                fetchActive(supabase, { limit: 48 }), onSale(), orNothing(lookAt(), null).catch((err: Error) => { console.error('[Prerender] wholesale:', err.message); return null; }), written(),
                supabase.from('system_settings').select('setting_value').eq('setting_key', VERIFICATION_KEY).maybeSingle().then(({ data }) => verificationTags(data?.setting_value ?? ''), () => ''),
            ]);
            res.setHeader('Cache-Control', CACHE_SHORT);
            return res.status(200).send(homePage(products, wholesale, (goods?.cards ?? []).slice(0, 12), pages, codes, lang));
        }

        if (pathParam === HOW_IT_WORKS_PATH) {
            res.setHeader('Cache-Control', CACHE_LONG);
            return res.status(200).send(howItWorksPage(lang));
        }

        if (pathParam === WHOLESALE_PATH) {
            res.setHeader('Cache-Control', CACHE_SHORT);
            const shop = SHOP_TYPES.find(s => s === req.query?.tienda), asked = Math.round(Number(req.query?.monto)), linked = readList(req.query?.lista);
            const wish = shop && linked.length === 0 ? { shop, budget: asked >= 100 && asked <= 1e7 ? asked : 5000 } : undefined;
            const items = wish ? readList((await orNothing(propose(wish.shop, wish.budget), null))?.list) : linked;
            if (items.length > 0) {
                const found = await orNothing(goodsBy(items.map(i => i.code)), []);
                const { order } = orderFromList(found, items);
                const chosen = found.filter(p => !!order[p.id]);
                // Nothing of it on sale any more: the ordinary page is more useful than an empty list.
                if (chosen.length > 0) return res.status(200).send(wholesaleListPage(chosen, order, lang, wish));
            }
            // An empty or missing catalogue still leaves a useful page: what it is and how to order.
            const [categories, first, pages] = await Promise.all([onSale(), orNothing(lookAt(), { cards: [] }), written()]);
            return res.status(200).send(wholesaleHomePage({ categories, first, pages: pages.filter(p => p.kind !== 'busco' && (p.kind === 'tema' || p.category)).slice(0, 12) }, lang));
        }

        if (pathParam === WHOLESALE_PARTNERS_PATH) {
            res.setHeader('Cache-Control', CACHE_LONG);
            return res.status(200).send(wholesalePartnersPage(lang));
        }

        const categoryMatch = pathParam.match(/^\/mayoreo\/c\/([a-z0-9-]{1,60})$/);
        if (categoryMatch) {
            const asked = Math.floor(Number(req.query?.p)) || 1, slug = categoryMatch[1];
            if (asked < 1 || asked > 5000 || !isSlug(slug)) return res.status(404).send(notFoundPage(lang));
            const [here, shown, categories, pages] = await Promise.all([lookAt({ slug }), asked > 1 ? lookAt({ slug, page: asked }) : undefined, onSale(), written()]);
            const html = wholesaleCategoryPage({ here, shown, categories, pages: pagesAbout(pages, slug) }, slug, asked, lang);
            if (!html) return res.status(404).send(notFoundPage(lang));
            res.setHeader('Cache-Control', CACHE_SHORT);
            return res.status(200).send(html);
        }

        const typeMatch = pathParam.match(/^\/mayoreo\/de\/([a-z0-9-]{1,60})$/);
        if (typeMatch) {
            const type = typeBySlug(typeMatch[1]);
            if (!type) return res.status(404).send(notFoundPage('es'));
            const ask = { q: type.ask, slug: type.where || undefined };
            const [here, cheap, pages] = await Promise.all([lookAt(ask, { per: 72 }), lookAt({ ...ask, cheap: true }, { per: 12 }).catch(() => null), written()]);
            // Two searches a page, and what they find changes slowly.
            res.setHeader('Cache-Control', CACHE_DAY);
            return res.status(200).send(wholesaleTypePage({ type, here, cheap: cheap && !cheap.near ? cheap.cards.slice(0, cheap.exact ?? cheap.cards.length) : [], pages: pagesAbout(pages, type.home, 6) }));
        }

        const wholesaleMatch = pathParam.match(/^\/mayoreo\/([A-Za-z]{1,3}-\d{1,9})$/);
        if (wholesaleMatch) {
            const [found, pages] = await Promise.all([orNothing(glanceAt(wholesaleMatch[1], 12), null), written()]);
            if (!found) return res.status(404).send(notFoundPage(lang));
            res.setHeader('Cache-Control', CACHE_SHORT);
            return res.status(200).send(wholesaleProductPage({ ...found, pages: pagesAbout(pages, found.product.group ?? found.product.category, 3) }, lang));
        }

        // Written pages. They are in Spanish, whatever language is asked for.
        if (pathParam === GUIDES_PATH || pathParam === WANTED_PATH) {
            res.setHeader('Cache-Control', CACHE_SHORT);
            const pages = await livePages();
            return res.status(200).send(pathParam === GUIDES_PATH ? guidesPage(pages.filter(p => p.kind !== 'busco')) : wantedPage(pages.filter(p => p.kind === 'busco'), await wantedNow(undefined, 40)));
        }
        const writtenMatch = pathParam.match(/^\/(guias|busco|mayoreo\/t)\/([a-z0-9-]{1,80})$/);
        if (writtenMatch) {
            const page = await pageView(writtenMatch[1] === 'guias' ? 'guia' : writtenMatch[1] === 'busco' ? 'busco' : 'tema', writtenMatch[2]);
            if (!page) return res.status(404).send(notFoundPage('es'));
            res.setHeader('Cache-Control', CACHE_SHORT);
            return res.status(200).send(contentPage(page));
        }

        const landing = pathParam.match(/^\/buy\/([^/]+)\/in\/([^/]+)$/);
        if (landing) {
            const catSlug = decodeURIComponent(landing[1]).toLowerCase();
            const citySlug = decodeURIComponent(landing[2]).toLowerCase();
            const category = categoryFromSlug(catSlug);
            const city = citySlug === ALL_MEXICO_SLUG ? null : findCity(citySlug) ?? undefined;
            // unknown category or city slug → no such page
            if ((category === null && catSlug !== 'all') || city === undefined) {
                return res.status(404).send(notFoundPage(lang));
            }
            const pool = await fetchActive(supabase, { category, limit: city ? 1000 : 48 });
            const products = city ? pool.filter(p => productInCity(city, p)).slice(0, 48) : pool;
            res.setHeader('Cache-Control', CACHE_LONG);
            return res.status(200).send(landingPage(products, category, city, lang));
        }

        const productMatch = pathParam.match(/^\/product\/([a-zA-Z0-9_-]+)$/);
        if (!productMatch) return res.status(404).send(notFoundPage(lang));

        const { data: product } = await supabase.from('products').select('*').eq('id', productMatch[1]).maybeSingle();
        // Only approved (or sold) listings are public; anything still in review is a 404 for crawlers too.
        if (!product || product.deleted_at || !['active', 'sold'].includes(product.status)) return res.status(404).send(notFoundPage(lang));

        // A place to about a kilometre, as new listings are stored.
        for (const side of ['latitude', 'longitude'] as const) if (typeof product[side] === 'number') product[side] = Math.round(product[side] * 100) / 100;
        const related = await similarTo(supabase, product as Listing);
        res.setHeader('Cache-Control', CACHE_LONG);
        return res.status(200).send(productPage(product as Listing, related, lang));
    } catch (err) {
        console.error('[Prerender] Error:', err);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(500).send('Internal Server Error');
    }
}
