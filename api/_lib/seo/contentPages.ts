import { askPath } from '../domain/askChatGPT.js';
import { readText, type Block, type Inline } from '../domain/pageText.js';
import { coverPath, pagePath, stockPath, type PageCard, type PageView, type Part, type Wanted } from '../domain/pages.js';
import { timeOf, type PromoCard, type PromoView } from '../domain/promo.js';
import { amount, minimum, unitPrice, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import type { AgentListing } from '../domain/agentListing.js';
import { UI, escapeHtml, formatPrice, shell, truncate } from './html.js';
import { breadcrumbSchema, faqSchema, organizationSchema } from './schema.js';
import { ASK_CHATGPT, BASE_URL, GUIDES_PATH, GUIDES_TEXT, PROMO_PATH, PROMO_TEXT, WANTED_PATH, WANTED_TEXT, WHOLESALE_PATH, promoPath, wholesaleCategoryPath, wholesalePath, type SeoLang } from './site.js';
import { slugTitle, unitOf } from './wholesaleText.js';

/** Guides, wanted pages and themes for search engines, assistants and link previews. They exist in Spanish, the language of the market. */

const HEADINGS: Record<SeoLang, { read: string }> = { es: { read: 'Guías y selecciones' }, en: { read: 'Guides and selections (in Spanish)' }, zh: { read: '指南和选品（西班牙语）' } };
/** On other pages: the way to what was written about their subject. */
export const pageLinks = (pages: PageCard[], lang: SeoLang = 'es'): string =>
    pages.length === 0 ? '' : `<h2>${HEADINGS[lang].read}</h2><ul>${pages.map(p => `<li><a href="${BASE_URL}${pagePath(p)}">${escapeHtml(p.title)}</a></li>`).join('')}</ul>`;

const inline = (text: Inline[]): string => text.map(x => (x.t === 'bold' ? `<strong>${escapeHtml(x.text)}</strong>` : x.t === 'link' ? `<a href="${escapeHtml(x.href.startsWith('/') ? BASE_URL + x.href : x.href)}"${x.href.startsWith('/') ? '' : ' rel="noopener"'}>${escapeHtml(x.text)}</a>` : escapeHtml(x.text))).join('');
const goodsCard = (p: WholesaleProduct) => { const href = `${BASE_URL}${wholesalePath(p.code)}`, name = escapeHtml(p.title_es); return `<li class="card">${p.images?.[0] ? `<a href="${href}"><img src="${escapeHtml(p.images[0])}" alt="${name} al mayoreo" loading="lazy" width="400" height="400" /></a>` : ''}<div class="b"><h3 class="t"><a href="${href}">${name}</a></h3><p class="m">${formatPrice(unitPrice(p, minimum(p)))} ${p.pack && p.pack > 1 ? `/ ${unitOf(p, 'es').one}` : 'c/u'}, desde ${minimum(p)} ${unitOf(p, 'es').many(minimum(p))}</p></div></li>`; };
const listingCard = (l: AgentListing) => `<li class="card">${l.image ? `<a href="${l.url}"><img src="${escapeHtml(l.image)}" alt="${escapeHtml(l.title)}" loading="lazy" width="400" height="400" /></a>` : ''}<div class="b"><h3 class="t"><a href="${l.url}">${escapeHtml(l.title)}</a></h3><p class="p">${formatPrice(l.price, l.currency)}</p>${l.city ? `<p class="m">${escapeHtml(l.city)}</p>` : ''}</div></li>`;
const grid = (cards: string[]) => `<ul class="grid">${cards.join('\n')}</ul>`;
const more = (p: Extract<Part, { is: 'goods' }>) => (p.slug ? `<p><a href="${BASE_URL}${wholesaleCategoryPath(p.slug)}">Ver todo: ${escapeHtml(slugTitle(p.slug, 'es'))}</a></p>` : p.q ? `<p><a href="${BASE_URL}${WHOLESALE_PATH}?q=${encodeURIComponent(p.q)}">Ver más: ${escapeHtml(p.q)}</a></p>` : '');

const part = (p: Part): string => {
    if (!p) return '';
    switch (p.is) {
        case 'goods': return grid(p.goods.map(goodsCard)) + more(p);
        case 'listings': return `${grid(p.listings.map(listingCard))}<p><a href="${BASE_URL}/buscar?q=${encodeURIComponent(p.q)}">Ver más: ${escapeHtml(p.q)}</a></p>`;
        case 'sum': return `<p><strong>Haz la cuenta:</strong> compras ${p.pieces} ${unitOf(p.product, 'es').many(p.pieces)} de <a href="${BASE_URL}${wholesalePath(p.product.code)}">${escapeHtml(p.product.title_es)}</a> por ${formatPrice(p.cost)}. Si vendes cada pieza en ${formatPrice(p.price)}, juntas ${formatPrice(p.income)} y te quedan ${formatPrice(p.left)} antes de envío y otros gastos.</p>`;
        case 'stock': return `<p><a href="${escapeHtml(BASE_URL + stockPath(p))}">Un surtido de ${p.products} productos por ${formatPrice(p.total)}</a>, más ${formatPrice(p.shipping)} de envío: ${formatPrice(p.total + p.shipping)} en total. Se puede cambiar y se pide por WhatsApp.</p>`;
        case 'page': return `<p><a href="${BASE_URL}${pagePath(p.page)}">${escapeHtml(p.page.title)}</a></p>`;
    }
};
export const bodyHtml = (body: string, parts: Part[]): string => {
    let at = 0;
    return readText(body).map((b: Block): string => {
        switch (b.b) {
            case 'h2': case 'h3': case 'p': return `<${b.b}>${inline(b.text)}</${b.b}>`;
            case 'ul': case 'ol': return `<${b.b}>${b.items.map(i => `<li>${inline(i)}</li>`).join('')}</${b.b}>`;
            case 'table': return `<table><thead><tr>${b.head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
            case 'ask': return part(parts[at++] ?? null);
        }
    }).join('\n');
};

const TABLE_STYLE = '<style>table{border-collapse:collapse;width:100%;font-size:15px}th,td{border-bottom:1px solid #e5e7eb;padding:8px 10px 8px 0;text-align:left;vertical-align:top}.cover{width:100%;height:auto;border-radius:12px}</style>';
const date = (iso: string) => `<time datetime="${iso}">${escapeHtml(new Date(iso).toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Mexico_City' }))}</time>`;
const faqHtml = (faq: PageView['faq']) => (faq.length === 0 ? '' : `<section class="faq"><h2 id="faq">${UI.es.faq}</h2>${faq.map(f => `<h3>${escapeHtml(f.q)}</h3><p>${escapeHtml(f.a)}</p>`).join('')}</section>`);
const requestText = (w: Wanted) => `${w.q}${w.max ? `, hasta ${formatPrice(w.max)}` : ''}${w.city ? `, ${w.city}` : ''}`;
const wantedHtml = (wanted: Wanted[]) => `<ul>${wanted.map(w => `<li>${escapeHtml(requestText(w))} (${date(w.at)})</li>`).join('')}</ul>`;
/** schema.org has a word for it: what somebody announces they want to get. */
const demand = (w: Wanted) => ({ '@type': 'Demand', itemOffered: { '@type': 'Product', name: w.q }, availabilityStarts: w.at, ...(w.max ? { priceSpecification: { '@type': 'PriceSpecification', maxPrice: w.max, priceCurrency: 'MXN' } } : {}), areaServed: w.city ? { '@type': 'City', name: w.city } : { '@type': 'Country', name: 'Mexico' } });
const items = (name: string, list: { url: string; name: string; image?: string | null; description?: string }[]) => ({ '@type': 'ItemList', name, numberOfItems: list.length, itemListElement: list.map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: x.url, name: x.name, ...(x.image ? { image: x.image } : {}), ...(x.description ? { description: x.description } : {}) })) });
const goodsItems = (goods: WholesaleProduct[]) => goods.map(p => ({ url: `${BASE_URL}${wholesalePath(p.code)}`, name: p.title_es, image: p.images?.[0] }));
const seoTitle = (title: string) => (title.length > 57 || /DESCU/.test(title) ? title : `${title} | DESCU`);

/** One page of any kind. */
export function contentPage(v: PageView): string {
    const path = pagePath(v), url = `${BASE_URL}${path}`, cover = `${BASE_URL}${coverPath(v)}`, ask = askPath(v);
    const crumbs = [{ name: UI.es.home, path: '/' }, v.kind === 'guia' ? { name: UI.es.guides, path: GUIDES_PATH } : v.kind === 'busco' ? { name: UI.es.wanted, path: WANTED_PATH } : { name: UI.es.wholesale, path: WHOLESALE_PATH }, { name: v.title, path }];
    const shown = [...v.goods, ...v.parts.flatMap(p => (p?.is === 'goods' ? p.goods : []))], unique = [...new Map(shown.map(p => [p.code, p])).values()];
    const pictures = { '@type': 'ImageObject', url: cover, width: 1280, height: 720 };
    const main = v.kind === 'guia'
        ? { '@type': 'Article', '@id': `${url}#article`, headline: truncate(v.title, 110), description: v.description, image: pictures, datePublished: v.at, dateModified: v.changed, inLanguage: 'es-MX', author: { '@id': `${BASE_URL}/#organization` }, publisher: { '@id': `${BASE_URL}/#organization` }, mainEntityOfPage: url }
        : { '@type': 'CollectionPage', '@id': url, url, name: v.title, description: v.description, image: pictures, dateModified: v.changed, inLanguage: 'es-MX', isPartOf: { '@id': `${BASE_URL}/#website` } };
    const schema = { '@context': 'https://schema.org', '@graph': [
        organizationSchema(), main, breadcrumbSchema(crumbs),
        ...(unique.length > 0 ? [items(v.title, goodsItems(unique))] : []), ...(v.listings.length > 0 ? [items(`${v.q} en venta`, v.listings.map(l => ({ url: l.url, name: l.title, image: l.image })))] : []),
        ...v.wanted.slice(0, 20).map(demand), ...(v.faq.length > 0 ? [faqSchema(v.faq)] : []),
    ] };
    const price = v.price ? `<p>En DESCU se ${v.price.sold ? 'vende' : 'ofrece'} entre ${formatPrice(v.price.low)} y ${formatPrice(v.price.high)}, según ${v.price.sample} ${v.price.sold ? 'ventas' : 'anuncios'} parecidos.</p>` : '';
    const wanting = v.kind !== 'busco' ? '' : `
        <h2>Quién lo busca</h2>
        ${v.wanted.length > 0 ? `<p>${v.asking === 1 ? 'Una persona lo busca' : `${amount(v.asking)} personas lo buscan`} ahora en DESCU:</p>${wantedHtml(v.wanted)}` : '<p>Todavía nadie lo pide. Publica la primera búsqueda y te avisamos cuando alguien suba uno.</p>'}
        <p><a href="${url}#publicar">Publicar lo que busco</a> · <a href="${BASE_URL}/?sell=1">Yo tengo uno</a></p>
        ${price}
        ${v.listings.length > 0 ? `<h2>${escapeHtml(v.q ?? '')} en venta hoy</h2>${grid(v.listings.map(listingCard))}` : ''}`;
    const body = `
        <article>
            <h1>${escapeHtml(v.title)}</h1>
            <p class="muted">DESCU · ${date(v.changed)}</p>
            <p><img class="cover" src="${escapeHtml(cover)}" alt="${escapeHtml(v.title)}" width="1280" height="720" /></p>
            ${bodyHtml(v.body, v.parts)}
            ${wanting}
            ${v.goods.length > 0 ? `<h2>Productos</h2>${grid(v.goods.map(goodsCard))}` : ''}
            ${v.kind !== 'busco' && ask ? `<p>${ASK_CHATGPT.before} <a href="${BASE_URL}${ask}" rel="nofollow noopener">${ASK_CHATGPT.link}</a>${ASK_CHATGPT.after}</p>` : ''}
            ${faqHtml(v.faq)}
        </article>
        ${v.category ? `<p><a href="${BASE_URL}${wholesaleCategoryPath(v.category)}">Todo: ${escapeHtml(slugTitle(v.category, 'es'))}</a></p>` : ''}
        ${pageLinks(v.related)}`;
    return shell({ lang: 'es', path, title: seoTitle(v.title), description: truncate(v.description, 300), ogType: v.kind === 'guia' ? 'article' : 'website', ogImage: cover, schema, body, breadcrumbs: crumbs, alone: true,
        extraHead: `${TABLE_STYLE}<meta property="og:image:width" content="1280" /><meta property="og:image:height" content="720" />${v.kind === 'guia' ? `<meta property="article:published_time" content="${v.at}" /><meta property="article:modified_time" content="${v.changed}" />` : ''}` });
}

const cards = (pages: PageCard[]) => grid(pages.map(p => `<li class="card"><a href="${BASE_URL}${pagePath(p)}"><img src="${escapeHtml(BASE_URL + coverPath(p))}" alt="${escapeHtml(p.title)}" loading="lazy" width="640" height="360" style="aspect-ratio:16/9" /></a><div class="b"><h3 class="t"><a href="${BASE_URL}${pagePath(p)}">${escapeHtml(p.title)}</a></h3><p class="m">${escapeHtml(truncate(p.description, 140))}</p></div></li>`));
/** /guias: everything there is to read, the themes of Mayoreo included. */
export function guidesPage(pages: PageCard[]): string {
    const guides = pages.filter(p => p.kind === 'guia'), themes = pages.filter(p => p.kind === 'tema'), crumbs = [{ name: UI.es.home, path: '/' }, { name: UI.es.guides, path: GUIDES_PATH }];
    const schema = { '@context': 'https://schema.org', '@graph': [organizationSchema(), { '@type': 'CollectionPage', '@id': `${BASE_URL}${GUIDES_PATH}`, url: `${BASE_URL}${GUIDES_PATH}`, name: GUIDES_TEXT.heading, description: GUIDES_TEXT.desc, inLanguage: 'es-MX' }, breadcrumbSchema(crumbs), items(GUIDES_TEXT.heading, guides.map(p => ({ url: `${BASE_URL}${pagePath(p)}`, name: p.title })))] };
    const body = `<h1>${GUIDES_TEXT.heading}</h1><p>${GUIDES_TEXT.desc}</p>${guides.length > 0 ? cards(guides) : ''}${themes.length > 0 ? `<h2>Selecciones de mayoreo</h2>${cards(themes)}` : ''}<p><a href="${BASE_URL}${PROMO_PATH}">${PROMO_TEXT.heading}</a></p>`;
    return shell({ lang: 'es', path: GUIDES_PATH, title: GUIDES_TEXT.title, description: GUIDES_TEXT.desc, schema, body, breadcrumbs: crumbs, alone: true, robots: guides.length + themes.length === 0 ? 'noindex, follow' : undefined });
}
/** /busco: what people want to buy, and the way to say so oneself. */
export function wantedPage(pages: PageCard[], { wanted, asking }: { wanted: Wanted[]; asking: number }): string {
    const crumbs = [{ name: UI.es.home, path: '/' }, { name: UI.es.wanted, path: WANTED_PATH }];
    const schema = { '@context': 'https://schema.org', '@graph': [organizationSchema(), { '@type': 'CollectionPage', '@id': `${BASE_URL}${WANTED_PATH}`, url: `${BASE_URL}${WANTED_PATH}`, name: WANTED_TEXT.heading, description: WANTED_TEXT.desc, inLanguage: 'es-MX' }, breadcrumbSchema(crumbs), ...wanted.slice(0, 40).map(demand)] };
    const body = `<h1>${WANTED_TEXT.heading}</h1><p>${WANTED_TEXT.desc}</p>
        <p><a href="${BASE_URL}${WANTED_PATH}#publicar">Publicar lo que busco</a></p>
        ${pages.length > 0 ? `<h2>Lo que más se busca</h2><ul class="chips">${pages.map(p => `<li><a href="${BASE_URL}${pagePath(p)}">${escapeHtml(p.q ?? p.title)}</a></li>`).join('')}</ul>` : ''}
        ${wanted.length > 0 ? `<h2>Lo más reciente (${amount(asking)})</h2>${wantedHtml(wanted)}` : ''}`;
    return shell({ lang: 'es', path: WANTED_PATH, title: WANTED_TEXT.title, description: WANTED_TEXT.desc, schema, body, breadcrumbs: crumbs, alone: true });
}

const dayText = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const promoTime = (p: PromoCard, today: string, over: boolean) => { const t = timeOf(p, today); return t.is === 'seen' ? `Precio visto el ${dayText(t.day)}` : over ? `Terminó el ${dayText(t.day)}` : `Termina el ${dayText(t.day)}`; };
const promoPrice = (n: number) => (n === 0 ? 'Gratis' : formatPrice(n));
/** /promo: promotions of other shops, five a page, each with the way to the shop, and our own goods of the kind. */
export function promoPage({ promos, over, goods, today, page, pages }: PromoView): string {
    const path = promoPath(page), nth = page > 1 ? ` (página ${page})` : '';
    const link = (n: number, label: string) => `<li><a href="${BASE_URL}${promoPath(n)}"${n === page ? ' aria-current="page"' : ''}>${label}</a></li>`;
    const crumbs = [{ name: UI.es.home, path: '/' }, { name: PROMO_TEXT.heading, path: PROMO_PATH }];
    const own = (p: PromoCard) => (p.own ? `<p class="m"><a href="${escapeHtml(BASE_URL + p.own.path)}">Parecidos al mayoreo desde ${formatPrice(p.own.from)}</a></p>` : '');
    const line = (p: PromoCard) => `<li class="card" id="${p.id}">${p.image ? `<a href="${escapeHtml(p.url)}" rel="nofollow noopener"><img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" loading="lazy" width="400" height="400" style="object-fit:contain" /></a>` : ''}<div class="b"><h2 class="t"><a href="${escapeHtml(p.url)}" rel="nofollow noopener">${escapeHtml(p.name)}</a></h2><p class="p">${promoPrice(p.price)}${p.was !== null && p.off !== null ? ` <s class="m">${formatPrice(p.was)}</s>` : ''}</p><p class="m">${escapeHtml(p.shop)} · ${promoTime(p, today, false)}</p>${own(p)}</div></li>`;
    const schema = { '@context': 'https://schema.org', '@graph': [organizationSchema(), { '@type': 'CollectionPage', '@id': `${BASE_URL}${path}`, url: `${BASE_URL}${path}`, name: `${PROMO_TEXT.heading}${nth}`, description: PROMO_TEXT.desc, inLanguage: 'es-MX', dateModified: promos.reduce((day, p) => (p.seen > day ? p.seen : day), '') || undefined }, breadcrumbSchema(crumbs),
        // A plain list, not Product or Offer: other shops sell these, and the address of each is its line here.
        ...(promos.length > 0 ? [items(`${PROMO_TEXT.heading}${nth}`, promos.map(p => ({ url: `${BASE_URL}${path}#${p.id}`, name: p.name, image: p.image, description: `${p.shop}: ${promoPrice(p.price)}${p.was !== null && p.off !== null ? `, antes ${formatPrice(p.was)}` : ''}. ${promoTime(p, today, false)}.` })))] : []),
        ...(goods.length > 0 ? [items(PROMO_TEXT.own, goodsItems(goods))] : [])] };
    const body = `<h1>${PROMO_TEXT.heading}${nth}</h1><p>${PROMO_TEXT.desc}</p>
        ${promos.length > 0 ? grid(promos.map(line)) : '<p>Ahora no hay ninguna.</p>'}
        ${pages > 1 ? `<nav aria-label="Páginas"><ul class="chips">${page > 1 ? link(page - 1, 'Anterior') : ''}${Array.from({ length: pages }, (_, i) => link(i + 1, String(i + 1))).join('')}${page < pages ? link(page + 1, 'Siguiente') : ''}</ul></nav>` : ''}
        ${goods.length > 0 ? `<h2>${PROMO_TEXT.own}</h2>${grid(goods.map(goodsCard))}<p><a href="${BASE_URL}${WHOLESALE_PATH}">Ver todo el mayoreo</a></p>` : ''}
        ${over.length > 0 ? `<h2>${PROMO_TEXT.before}</h2><ul>${over.map(p => `<li>${escapeHtml(p.name)}, ${escapeHtml(p.shop)}. ${promoTime(p, today, true)}.${p.own ? ` <a href="${escapeHtml(BASE_URL + p.own.path)}">Parecidos al mayoreo</a>` : ''}</li>`).join('')}</ul>` : ''}
        <p class="muted">${PROMO_TEXT.note}</p>`;
    return shell({ lang: 'es', path, title: PROMO_TEXT.title.replace(' | DESCU', `${nth} | DESCU`), description: PROMO_TEXT.desc, schema, body, breadcrumbs: crumbs, alone: true, robots: promos.length === 0 ? 'noindex, follow' : undefined });
}
