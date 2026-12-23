import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { orderFromList, readList, type WholesaleProduct } from './_lib/domain/wholesaleOrder.js';
import { SHOP_TYPES } from './_lib/domain/shops.js';
import { propose } from './_lib/domain/wholesaleShelf.js';
import { readAll } from './_lib/services/wholesaleCatalogue.js';
import { CANONICAL_CATEGORIES, categoryVariants, normalizeCategory, type CanonicalCategory } from './_lib/domain/categories.js';
import { ALL_MEXICO_SLUG, SEO_CITIES, findCity, productInCity, type SeoCity } from './_lib/seo/cities.js';
import {
    BASE_URL, HOW_IT_WORKS_PATH, OG_IMAGE, SITE_FACTS, SITE_TEXT, WHOLESALE_PATH, categoryFromSlug, categoryLabel, categorySlug,
    howItWorksContent, htmlLangFor, landingPath, parseSeoLang, type SeoLang,
} from './_lib/seo/site.js';
import { UI, escapeHtml, formatPrice, shell, truncate, withLang } from './_lib/seo/html.js';
import { breadcrumbSchema, faqSchema, organizationSchema, websiteSchema } from './_lib/seo/schema.js';
import { VERIFICATION_KEY, verificationTags } from './_lib/seo/verification.js';
import { wholesaleCategoryPage, wholesaleHomePage, wholesaleListPage, wholesaleProductPage, wholesaleTeaser } from './_lib/seo/wholesalePages.js';

/**
 * Bot-facing HTML for the SPA routes (vercel.json rewrites crawler user agents here).
 *
 *   /                          homepage: intro, categories, cities, latest items (ItemList)
 *   /como-funciona             how it works: HowTo ×2 + FAQPage
 *   /mayoreo                   wholesale for shops: how it works, every category, the newest products
 *   /mayoreo?lista=…           one shop's list, for the preview WhatsApp shows under the link (not indexed)
 *   /mayoreo?tienda=…&monto=…  what a kind of shop gets for its money, for the preview of a post (not indexed)
 *   /mayoreo/c/{slug}?p=2      one wholesale category or group, page by page (CollectionPage + ItemList + FAQ)
 *   /mayoreo/{code}            wholesale product (Product/Offer for the smallest order + FAQ + related)
 *   /buy/{category}/in/{city}  programmatic landing page (CollectionPage + ItemList)
 *   /product/{id}              product page (Product/Offer + FAQ + related items)
 *
 * `?lang=es|en|zh` selects the language (the SPA honours the same parameter, so the
 * hreflang alternates point at real pages). Everything else is Spanish, the market language.
 */

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

const LISTING_COLUMNS = 'id, title, title_es, title_en, title_zh, price, currency, images, category, subcategory, city, town, location_display_name, created_at, updated_at';

interface Listing {
    id: string;
    title?: string | null; title_es?: string | null; title_en?: string | null; title_zh?: string | null;
    description?: string | null; description_es?: string | null; description_en?: string | null; description_zh?: string | null;
    price?: number | null; currency?: string | null; images?: string[] | null;
    category?: string | null; subcategory?: string | null;
    city?: string | null; town?: string | null; district?: string | null; location_display_name?: string | null;
    latitude?: number | null; longitude?: number | null;
    created_at?: string | null; updated_at?: string | null;
    status?: string | null; deleted_at?: string | null; condition?: string | null; delivery_type?: string | null;
    seller_name?: string | null;
}

// ---------- helpers ----------

function localized(p: Listing, field: 'title' | 'description', lang: SeoLang): string {
    const row = p as unknown as Record<string, string | null | undefined>;
    return row[`${field}_${lang}`] || row[`${field}_es`] || row[field] || row[`${field}_en`] || row[`${field}_zh`] || '';
}

const cityName = (city: SeoCity, lang: SeoLang) => (lang === 'en' ? city.nameEn : lang === 'zh' ? city.nameZh : city.name);
const countryName = (lang: SeoLang) => (lang === 'en' ? 'Mexico' : lang === 'zh' ? '墨西哥' : 'México');
const productCity = (p: Listing) => p.city || p.town || '';

// ---------- shared fragments ----------

function listingCard(p: Listing, lang: SeoLang): string {
    const title = localized(p, 'title', lang) || 'Producto';
    const image = p.images?.[0];
    const city = productCity(p);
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
            name: localized(p, 'title', lang) || 'Producto',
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

// ---------- pages ----------

function homePage(products: Listing[], wholesale: WholesaleProduct[], verification: string, lang: SeoLang): string {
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
    const h1: Record<SeoLang, string> = {
        es: 'Compra y vende segunda mano cerca de ti, con IA',
        en: 'Buy and sell secondhand near you, with AI',
        zh: '用 AI 就近买卖二手',
    };
    const body = `
        <h1>${escapeHtml(h1[lang])}</h1>
        <p>${escapeHtml(text.shortDesc)} <a href="${withLang(HOW_IT_WORKS_PATH, lang)}">${escapeHtml(ui.howItWorks)} →</a></p>
        <h2>${ui.categories}</h2>
        ${categoryChips(lang, ALL_MEXICO_SLUG)}
        <h2>${ui.cities}</h2>
        ${cityChips(lang, null, ALL_MEXICO_SLUG)}
        <h2>${ui.browse} (${products.length})</h2>
        ${listingGrid(products, lang)}
        ${wholesaleTeaser(wholesale, lang)}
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
        es: `Anuncios de ${catLabel.toLowerCase()} publicados por personas en ${place}. Cada anuncio muestra precio, fotos y ubicación aproximada; escribe al vendedor por el chat de DESCU para acordar la entrega en persona o el envío ($${SITE_FACTS.shippingFeeMxn} MXN fijos).`,
        en: `${catLabel} listed by people in ${place}. Every listing shows the price, photos and approximate location; message the seller in the DESCU chat to arrange an in-person handoff or shipping (flat MX$${SITE_FACTS.shippingFeeMxn}).`,
        zh: `${place}的用户发布的二手${catLabel}。每个商品都有价格、照片和大致位置；通过 DESCU 聊天联系卖家，约定当面交易或配送（固定 ${SITE_FACTS.shippingFeeMxn} 比索）。`,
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
    const ogImage = products.find(p => p.images?.[0])?.images?.[0];
    return shell({
        lang, path, title: titles[lang], description: descs[lang], robots, schema, body, breadcrumbs: crumbs, ogImage,
        extraHead: `<meta name="geo.placename" content="${escapeHtml(city ? city.name : 'México')}" />`,
    });
}

function productFaq(p: Listing, lang: SeoLang) {
    const title = localized(p, 'title', lang) || 'Producto';
    const priceStr = formatPrice(Number(p.price) || 0, p.currency || 'MXN');
    const city = productCity(p) || countryName(lang);
    const cat = categoryLabel(p.category, lang).toLowerCase();
    const faqs: Record<SeoLang, { q: string; a: string }[]> = {
        es: [
            { q: `¿Cuánto cuesta ${title}?`, a: `${title} está a la venta en DESCU por ${priceStr}. Es un artículo de segunda mano de la categoría ${cat}. Si pagas en línea se añade una comisión de servicio del ${SITE_FACTS.platformFeePercent}%; en efectivo no hay comisión.` },
            { q: `¿Cómo compro ${title} en DESCU?`, a: `Escribe al vendedor por el chat de DESCU, acuerda entrega en persona o envío ($${SITE_FACTS.shippingFeeMxn} MXN fijos) y paga con tarjeta con custodia, o en efectivo al recibirlo. En pagos en línea el dinero se libera al vendedor solo cuando confirmas la recepción.` },
            { q: `¿Dónde se entrega este artículo?`, a: `El artículo se encuentra en ${city}, México. Puedes recogerlo en persona coordinando el punto de encuentro por chat, o pedir envío a domicilio.` },
        ],
        en: [
            { q: `How much is ${title}?`, a: `${title} is listed on DESCU for ${priceStr}. It is a pre-owned item in the ${cat} category. Paying online adds a ${SITE_FACTS.platformFeePercent}% service fee; cash payments carry no fee.` },
            { q: `How do I buy ${title} on DESCU?`, a: `Message the seller in the DESCU chat, agree on an in-person handoff or shipping (flat MX$${SITE_FACTS.shippingFeeMxn}) and pay by card with escrow, or in cash on receipt. For online payments the money is released to the seller only after you confirm receipt.` },
            { q: `Where is this item located?`, a: `The item is in ${city}, Mexico. Pick it up in person by arranging a meeting point in the chat, or request home delivery.` },
        ],
        zh: [
            { q: `${title}多少钱？`, a: `${title}在 DESCU 上的售价为 ${priceStr}，属于${cat}类二手商品。在线支付需另付 ${SITE_FACTS.platformFeePercent}% 服务费，现金交易不收费。` },
            { q: `如何在 DESCU 购买${title}？`, a: `通过 DESCU 聊天联系卖家，约定当面交易或配送（固定 ${SITE_FACTS.shippingFeeMxn} 比索），可用银行卡担保支付，或收货时付现。在线支付的款项在你确认收货后才释放给卖家。` },
            { q: `这个商品在哪里交易？`, a: `商品位于墨西哥${city}。可在聊天中约定见面地点当面取货，或选择送货上门。` },
        ],
    };
    return faqs[lang];
}

function productPage(p: Listing, related: Listing[], lang: SeoLang): string {
    const ui = UI[lang];
    const title = localized(p, 'title', lang) || 'Producto';
    const description = localized(p, 'description', lang) || SITE_TEXT[lang].shortDesc;
    const price = Number(p.price) || 0;
    const currency = p.currency || 'MXN';
    const priceStr = formatPrice(price, currency);
    const category = normalizeCategory(p.category);
    const catLabel = categoryLabel(category, lang);
    const images = (p.images || []).filter(Boolean);
    const mainImage = images[0] || OG_IMAGE;
    const path = `/product/${p.id}`;
    const url = `${BASE_URL}${path}`;
    const city = productCity(p);
    const status = p.status || 'active';
    const isSold = status === 'sold';
    const isActive = status === 'active';
    const sellerName = p.seller_name || (lang === 'en' ? 'DESCU seller' : lang === 'zh' ? 'DESCU 卖家' : 'Vendedor DESCU');
    const conditionSchema = p.condition === 'new' ? 'https://schema.org/NewCondition' : 'https://schema.org/UsedCondition';
    const availability = isSold ? 'https://schema.org/SoldOut' : isActive ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
    const faq = productFaq(p, lang);
    const shortDesc = truncate(description.replace(/\s+/g, ' ').trim(), 150);
    const metaDesc = `${priceStr} · ${shortDesc}`;
    const statusTag = isSold ? ` [${ui.sold}]` : !isActive ? ` [${ui.unavailable}]` : '';

    const crumbs = [
        { name: ui.home, path: '/' },
        { name: catLabel, path: landingPath(category, ALL_MEXICO_SLUG) },
        { name: title, path },
    ];
    const schema = {
        '@context': 'https://schema.org',
        '@graph': [
            breadcrumbSchema(crumbs),
            {
                '@type': 'Product',
                '@id': `${url}#product`,
                name: title,
                image: images.length > 0 ? images : [OG_IMAGE],
                description: shortDesc,
                sku: p.id,
                category: catLabel,
                itemCondition: conditionSchema,
                inLanguage: htmlLangFor(lang),
                ...(p.subcategory ? { additionalProperty: [{ '@type': 'PropertyValue', name: 'subcategory', value: p.subcategory }] } : {}),
                offers: {
                    '@type': 'Offer',
                    url,
                    priceCurrency: currency,
                    price,
                    availability,
                    itemCondition: conditionSchema,
                    seller: { '@type': 'Person', name: sellerName },
                    areaServed: { '@type': 'Country', name: 'Mexico' },
                    ...(city ? {
                        availableAtOrFrom: {
                            '@type': 'Place',
                            name: p.location_display_name || city,
                            address: { '@type': 'PostalAddress', addressLocality: city, ...(p.town && p.town !== city ? { addressRegion: p.town } : {}), addressCountry: 'MX' },
                            ...(p.latitude && p.longitude ? { geo: { '@type': 'GeoCoordinates', latitude: p.latitude, longitude: p.longitude } } : {}),
                        },
                    } : {}),
                },
            },
            faqSchema(faq),
        ],
    };

    const published = p.created_at ? new Date(p.created_at).toLocaleDateString(htmlLangFor(lang), { year: 'numeric', month: 'long', day: 'numeric' }) : '';
    const body = `
        <article>
            ${images.length > 0 ? `<div class="hero"><img src="${escapeHtml(mainImage)}" alt="${escapeHtml(title)}" width="800" height="520" /></div>` : ''}
            <h1>${escapeHtml(title)}${statusTag}</h1>
            <p class="price">${priceStr}</p>
            <dl>
                <dt>${ui.category}</dt><dd><a href="${withLang(landingPath(category, ALL_MEXICO_SLUG), lang)}">${escapeHtml(catLabel)}</a>${p.subcategory ? ` › ${escapeHtml(p.subcategory)}` : ''}</dd>
                <dt>${ui.condition}</dt><dd>${p.condition === 'new' ? ui.new : ui.used}</dd>
                <dt>${ui.seller}</dt><dd>${escapeHtml(sellerName)}</dd>
                ${city ? `<dt>${ui.location}</dt><dd>${escapeHtml(city)}, ${countryName(lang)}</dd>` : ''}
                <dt>${ui.payment}</dt><dd>${ui.paymentDesc}</dd>
                ${published ? `<dt>${ui.publishedOn}</dt><dd><time datetime="${escapeHtml(p.created_at || '')}">${escapeHtml(published)}</time></dd>` : ''}
            </dl>
            <h2>${ui.desc}</h2>
            <p>${escapeHtml(description).replace(/\n/g, '<br />')}</p>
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
    <meta property="product:condition" content="${p.condition === 'new' ? 'new' : 'used'}" />
    <meta property="product:availability" content="${isSold ? 'out of stock' : isActive ? 'in stock' : 'out of stock'}" />
    ${city ? `<meta name="geo.placename" content="${escapeHtml(city)}" />` : ''}
    ${p.latitude && p.longitude ? `<meta name="geo.position" content="${p.latitude};${p.longitude}" />` : ''}`;

    return shell({
        lang, path, title: `${title} | ${priceStr} - DESCU`, description: metaDesc, ogType: 'product', ogImage: mainImage,
        // sold items stay indexable (SoldOut) — they still rank and link on; unreviewed / inactive ones do not
        robots: isActive || isSold ? undefined : 'noindex, follow',
        schema, body, breadcrumbs: crumbs, extraHead,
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

/** The wholesale catalogue; pages that only mention it do without when it cannot be read. */
const onSale = () => readAll().then(c => c.products, (err: Error) => { console.error('[Prerender] wholesale:', err.message); return []; });

const HTML = 'text/html; charset=utf-8';
const CACHE_SHORT = 'public, s-maxage=1800, stale-while-revalidate=3600';
const CACHE_LONG = 'public, s-maxage=3600, stale-while-revalidate=86400';

export default async function handler(req: any, res: any) {
    const rawPath: string = typeof req.query?.path === 'string' ? req.query.path : '';
    const pathParam = rawPath.replace(/\/+$/, '') || '/';
    const lang = parseSeoLang(req.query?.lang);
    res.setHeader('Content-Type', HTML);

    try {
        if (!supabaseUrl || !supabaseKey) throw new Error('Supabase not configured');
        const supabase = createClient(supabaseUrl, supabaseKey);

        if (pathParam === '/') {
            const [products, wholesale, codes] = await Promise.all([
                fetchActive(supabase, { limit: 48 }), onSale(),
                supabase.from('system_settings').select('setting_value').eq('setting_key', VERIFICATION_KEY).maybeSingle().then(({ data }) => verificationTags(data?.setting_value ?? ''), () => ''),
            ]);
            res.setHeader('Cache-Control', CACHE_SHORT);
            return res.status(200).send(homePage(products, wholesale, codes, lang));
        }

        if (pathParam === HOW_IT_WORKS_PATH) {
            res.setHeader('Cache-Control', CACHE_LONG);
            return res.status(200).send(howItWorksPage(lang));
        }

        if (pathParam === WHOLESALE_PATH) {
            res.setHeader('Cache-Control', CACHE_SHORT);
            const shop = SHOP_TYPES.find(s => s === req.query?.tienda), asked = Math.round(Number(req.query?.monto)), linked = readList(req.query?.lista);
            const wish = shop && linked.length === 0 ? { shop, budget: asked >= 100 && asked <= 1e7 ? asked : 5000 } : undefined;
            const items = wish ? readList(propose(await onSale(), wish.shop, wish.budget).list) : linked;
            if (items.length > 0) {
                const { byCode } = await readAll();
                const found = items.map(i => byCode.get(i.code.toUpperCase())).filter((p): p is WholesaleProduct => !!p);
                const { order } = orderFromList(found, items);
                const chosen = found.filter(p => !!order[p.id]);
                // Nothing of it on sale any more: the ordinary page is more useful than an empty list.
                if (chosen.length > 0) return res.status(200).send(wholesaleListPage(chosen, order, lang, wish));
            }
            // An empty or missing catalogue still leaves a useful page: what it is and how to order.
            return res.status(200).send(wholesaleHomePage(await onSale(), lang));
        }

        const categoryMatch = pathParam.match(/^\/mayoreo\/c\/([a-z0-9-]{1,60})$/);
        if (categoryMatch) {
            const asked = Math.floor(Number(req.query?.p)) || 1;
            const html = asked >= 1 ? wholesaleCategoryPage((await readAll()).products, categoryMatch[1], asked, lang) : null;
            if (!html) return res.status(404).send(notFoundPage(lang));
            res.setHeader('Cache-Control', CACHE_SHORT);
            return res.status(200).send(html);
        }

        const wholesaleMatch = pathParam.match(/^\/mayoreo\/([A-Za-z]{1,3}-\d{1,8})$/);
        if (wholesaleMatch) {
            const { products, byCode } = await readAll();
            const found = byCode.get(wholesaleMatch[1].toUpperCase());
            if (!found) return res.status(404).send(notFoundPage(lang));
            res.setHeader('Cache-Control', CACHE_SHORT);
            return res.status(200).send(wholesaleProductPage(found, products, lang));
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

        const related = await fetchActive(supabase, { category: normalizeCategory(product.category), limit: 6, exclude: product.id });
        res.setHeader('Cache-Control', CACHE_LONG);
        return res.status(200).send(productPage(product as Listing, related, lang));
    } catch (err) {
        console.error('[Prerender] Error:', err);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(500).send('Internal Server Error');
    }
}
