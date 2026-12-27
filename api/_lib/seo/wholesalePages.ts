import { categoryById, groupById } from '../domain/wholesaleGroups.js';
import { PARTNER_MESSAGES } from '../domain/partnerMessages.js';
import { measuresOf } from '../domain/wholesaleKinds.js';
import { WHOLESALE_SHIPPING, amount, lineTotal, minimum, orderTotal, stepOf, unitPrice, writeList, type Order, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { presentable } from '../domain/wholesaleChecks.js';
import { KINDS, SIZES } from '../domain/wholesaleKinds.js';
import { CARDS, optionsOf, type Choice, type Shelf } from '../domain/wholesaleShelf.js';
import { ENOUGH, WANTED_MOST, typePath, typesIn, typesNear, typesOf, type GoodsType } from '../domain/wholesaleTypes.js';
import type { HeldCategory } from '../services/wholesaleCatalogue.js';
import { UI, escapeHtml, formatPrice, shell as page, truncate, withLang, type Page } from './html.js';
import { breadcrumbSchema, faqSchema, organizationSchema } from './schema.js';
import { BASE_URL, SITE_TEXT, WHOLESALE_PARTNERS_PATH, WHOLESALE_PATH, WHOLESALE_WHATSAPP, htmlLangFor, wholesaleCategoryPath, wholesalePath, type QA, type SeoLang } from './site.js';
import { crumbsTo, crumbsToProduct, listSchema, productSchema } from './wholesaleSchema.js';
import type { PageCard } from '../domain/pages.js';
import { pageLinks } from './contentPages.js';
import { categoryText, factsOf, homeText, partnersText, productText, shopsText, slugTitle, typeFacts, typeText, unitOf } from './wholesaleText.js';

/**
 * Mayoreo as search engines, assistants and link previews read it. Everything is written from the catalogue of today:
 * a new product has its page, its place in its category, its questions and answers and its prices as soon as it is on sale.
 */

const nameIn = (p: WholesaleProduct, lang: SeoLang) => (lang === 'zh' && p.title_zh) || p.title_es;
const WORDS: Record<SeoLang, Record<'page' | 'previous' | 'next' | 'all' | 'model' | 'models' | 'sizes' | 'size' | 'newest' | 'others' | 'photo' | 'tagline', string>> = {
    es: { page: 'Página', previous: 'Anterior', next: 'Siguiente', all: 'Ver todo', model: 'modelo', models: 'modelos', sizes: 'Tamaños', size: 'Medidas', newest: 'Lo más nuevo', others: 'Otras categorías de mayoreo', photo: 'al mayoreo', tagline: 'Mayoreo para tiendas en México' },
    en: { page: 'Page', previous: 'Previous', next: 'Next', all: 'See all', model: 'style', models: 'styles', sizes: 'Sizes', size: 'Size', newest: 'New in', others: 'Other wholesale categories', photo: 'wholesale', tagline: 'Wholesale for shops in Mexico' },
    zh: { page: '第', previous: '上一页', next: '下一页', all: '查看全部', model: '款', models: '款', sizes: '尺寸', size: '尺寸', newest: '最新上架', others: '其他批发分类', photo: '批发', tagline: '墨西哥小店批发进货' },
};
const count = (n: number, lang: SeoLang) => `${amount(n)} ${n === 1 ? WORDS[lang].model : WORDS[lang].models}`;
const shell = (p: Omit<Page, 'tagline' | 'part'>) => page({ ...p, tagline: WORDS[p.lang].tagline, part: 'mayoreo' });

const faqHtml = (faq: QA[], lang: SeoLang) => `<section class="faq"><h2 id="faq">${UI[lang].faq}</h2>${faq.map(f => `<h3>${escapeHtml(f.q)}</h3><p>${escapeHtml(f.a)}</p>`).join('')}</section>`;
/** "c/u", or "paquete de 4" where a set is sold as one. */
const per = (p: WholesaleProduct, lang: SeoLang) => (p.pack && p.pack > 1 ? `/ ${unitOf(p, lang).one}` : UI[lang].each);
const prices = (p: WholesaleProduct, lang: SeoLang) => p.tiers.map(t => `${UI[lang].from} ${t.min} ${unitOf(p, lang).many(t.min)}: ${formatPrice(Number(t.price))} ${per(p, lang)}`);

/** One design; its other sizes are linked below the picture, so every product is one step from its category. */
function card(sizes: WholesaleProduct[], lang: SeoLang): string {
    const [p, ...more] = sizes, options = optionsOf(sizes, lang), href = withLang(wholesalePath(p.code), lang), name = escapeHtml(nameIn(p, lang));
    return `<li class="card">${p.images?.[0] ? `<a href="${href}"><img src="${escapeHtml(p.images[0])}" alt="${name} ${WORDS[lang].photo}" loading="lazy" width="400" height="400" /></a>` : ''}<div class="b"><h3 class="t"><a href="${href}">${name}</a></h3>${prices(p, lang).map(t => `<p class="m">${escapeHtml(t)}</p>`).join('')}${p.in_stock === false ? `<p class="m">${UI[lang].soldOut}</p>` : ''}${more.map((s, i) => `<p class="m"><a href="${withLang(wholesalePath(s.code), lang)}">${escapeHtml(measuresOf(s.title_es) ?? options[i + 1])}</a>: ${formatPrice(unitPrice(s, minimum(s)))}</p>`).join('')}</div></li>`;
}
const grid = (cards: WholesaleProduct[][], lang: SeoLang) => `<ul class="grid">${cards.map(c => card(c, lang)).join('\n')}</ul>`;
const chips = (ways: { id: string; designs: number }[], lang: SeoLang) => `<ul class="chips">${ways.map(w => `<li><a href="${withLang(wholesaleCategoryPath(w.id), lang)}">${escapeHtml((groupById(w.id) ?? categoryById(w.id))!.name[lang])} (${amount(w.designs)})</a></li>`).join('')}</ul>`;
/** What people ask for by its name. Those pages are in Spanish, so only Spanish ones lead there. */
const typeChips = (types: readonly GoodsType[], lang: SeoLang, heading = '') => (lang !== 'es' || types.length === 0 ? '' : `${heading && `<h2>${escapeHtml(heading)}</h2>`}<ul class="chips">${types.map(t => `<li><a href="${BASE_URL}${typePath(t)}">${escapeHtml(t.name.es)}</a></li>`).join('')}</ul>`);
const whatsapp = (lang: SeoLang) => `<p><a href="https://wa.me/${WHOLESALE_WHATSAPP}" rel="noopener">${escapeHtml(SITE_TEXT[lang].wholesale.cta)}</a></p>`;
const pageSchema = (type: 'WebPage' | 'CollectionPage', path: string, name: string, description: string, lang: SeoLang) =>
    ({ '@type': type, '@id': `${BASE_URL}${path}`, url: `${BASE_URL}${path}`, name, description, inLanguage: htmlLangFor(lang), isPartOf: { '@id': `${BASE_URL}/#website` } });

/** Wholesale on the front page of DESCU: what it is, every category, what is asked for most and some of the goods. Empty while there is nothing on sale. */
export function wholesaleTeaser(categories: HeldCategory[], first: WholesaleProduct[][], lang: SeoLang): string {
    if (categories.length === 0) return '';
    const text = homeText(categories, factsOf(categories), lang);
    return `<h2><a href="${withLang(WHOLESALE_PATH, lang)}">${escapeHtml(text.heading)}</a></h2><p>${escapeHtml(text.desc)}</p>${chips(categories, lang)}${typeChips(WANTED_MOST, lang, 'Lo más buscado al mayoreo')}${first.length > 0 ? `<h2>${WORDS[lang].newest}</h2>${grid(first, lang)}` : ''}${whatsapp(lang)}`;
}

/** /mayoreo: what there is, by category, and how it works. The live page says the same and takes the order. */
export function wholesaleHomePage({ categories, first, pages = [] }: { pages?: PageCard[]; categories: HeldCategory[]; /** The first screen of everything. */ first: Pick<Shelf, 'cards'> }, lang: SeoLang): string {
    const ui = UI[lang], w = WORDS[lang], facts = factsOf(categories), designs = facts.designs;
    const text = homeText(categories, facts, lang);
    const crumbs = crumbsTo(undefined, lang);
    const schema = {
        '@context': 'https://schema.org',
        '@graph': [
            organizationSchema(), pageSchema('WebPage', WHOLESALE_PATH, text.title, text.desc, lang), breadcrumbSchema(crumbs),
            { '@type': 'Service', name: text.heading, description: text.desc, serviceType: 'Wholesale', provider: { '@id': `${BASE_URL}/#organization` }, areaServed: { '@type': 'Country', name: 'Mexico' }, url: `${BASE_URL}${WHOLESALE_PATH}`,
                ...(categories.length > 0 ? { hasOfferCatalog: { '@type': 'OfferCatalog', name: ui.wholesaleItems, itemListElement: categories.map(c => ({ '@type': 'OfferCatalog', name: slugTitle(c.id, lang), url: `${BASE_URL}${wholesaleCategoryPath(c.id)}`, numberOfItems: c.designs })) } } : {}) },
            ...(first.cards.length > 0 ? [listSchema(ui.wholesaleItems, designs, first.cards.map(c => c[0]), lang)] : []),
            faqSchema(text.faq),
        ],
    };
    const body = `
        <h1>${escapeHtml(text.heading)}</h1>
        <p>${escapeHtml(text.intro)}</p>
        <ul>${SITE_TEXT[lang].wholesale.points.map(p => `<li>${escapeHtml(p)}</li>`).join('')}</ul>
        ${whatsapp(lang)}
        ${typeChips(WANTED_MOST, lang, 'Lo más buscado')}
        ${categories.map(c => `<h2><a href="${withLang(wholesaleCategoryPath(c.id), lang)}">${escapeHtml(slugTitle(c.id, lang))}</a> (${count(c.designs, lang)})</h2>${c.groups.length > 1 || c.groups[0]?.id !== c.id ? chips(c.groups, lang) : ''}${typeChips(typesIn(c.id), lang)}`).join('\n')}
        ${first.cards.length > 0 ? `<h2>${w.newest}</h2>${grid(first.cards, lang)}` : ''}
        ${faqHtml(text.faq, lang)}
        ${pageLinks(pages, lang)}`;
    return shell({ lang, path: WHOLESALE_PATH, title: text.title, description: truncate(text.desc, 300), schema, body, breadcrumbs: crumbs, ogImage: first.cards.find(c => c[0].images[0])?.[0].images[0] });
}

/** /mayoreo/socios */
export function wholesalePartnersPage(lang: SeoLang): string {
    const text = partnersText(lang), crumbs = [...crumbsTo(undefined, lang), { name: text.heading, path: WHOLESALE_PARTNERS_PATH }];
    const schema = { '@context': 'https://schema.org', '@graph': [organizationSchema(), pageSchema('WebPage', WHOLESALE_PARTNERS_PATH, text.title, text.desc, lang), breadcrumbSchema(crumbs), faqSchema(text.faq)] };
    const body = `
        <h1>${escapeHtml(text.heading)}</h1>
        <p>${escapeHtml(text.intro)}</p>
        <h2>${lang === 'zh' ? '发给谁，就发什么' : lang === 'en' ? 'What to send, and to whom' : 'Qué mandar, según a quién'}</h2>
        <ul>${PARTNER_MESSAGES.map(m => `<li><a href="${BASE_URL}${escapeHtml(m.path)}">${escapeHtml(m.to[lang])}</a>: <span lang="es">${escapeHtml(m.text)}</span></li>`).join('')}</ul>
        ${faqHtml(text.faq, lang)}
        <p><a href="${withLang(WHOLESALE_PATH, lang)}">${escapeHtml(WORDS[lang].tagline)}</a></p>`;
    return shell({ lang, path: WHOLESALE_PARTNERS_PATH, title: text.title, description: truncate(text.desc, 300), schema, body, breadcrumbs: crumbs });
}

/** /mayoreo/c/{slug}, 24 designs a page. null: no such category; a category without goods stays, but is not indexed. */
export function wholesaleCategoryPage({ here, shown = here, categories, pages = [] }: { /** Guides and themes about it. */ pages?: PageCard[]; /** Its first page, with the numbers. */ here: Shelf; /** The page asked for, when it is a later one. */ shown?: Shelf; categories: HeldCategory[] }, slug: string, page: number, lang: SeoLang): string | null {
    const group = groupById(slug), category = categoryById(group?.category ?? slug);
    if (!category || (page > 1 && shown.cards.length === 0)) return null;
    const ui = UI[lang], w = WORDS[lang];
    const text = categoryText(slug, { designs: here.designs, from: here.from ?? null, to: here.to ?? null, least: here.least ?? null }, lang);
    const path = `${wholesaleCategoryPath(slug)}${page > 1 ? `?p=${page}` : ''}`;
    const crumbs = crumbsTo(slug, lang);
    const nth = page > 1 ? (lang === 'zh' ? `（第 ${page} 页）` : ` (${w.page.toLowerCase()} ${page})`) : '';
    const schema = {
        '@context': 'https://schema.org',
        '@graph': [
            organizationSchema(), pageSchema('CollectionPage', path, `${text.heading}${nth}`, text.desc, lang), breadcrumbSchema(crumbs),
            listSchema(text.heading, here.designs, shown.cards.map(c => c[0]), lang, (page - 1) * CARDS), ...(page === 1 ? [faqSchema(text.faq)] : []),
        ],
    };
    const siblings = (here.groups ?? []).filter(g => g.id !== slug), others = categories.filter(c => c.id !== category.id);
    const link = (n: number, label: string) => `<li><a href="${withLang(`${wholesaleCategoryPath(slug)}${n > 1 ? `?p=${n}` : ''}`, lang)}"${n === page ? ' aria-current="page"' : ''}>${label}</a></li>`;
    // Every page is one or two steps from every other.
    const near = Array.from({ length: here.pages }, (_, i) => i + 1).filter(n => n === 1 || n === here.pages || Math.abs(n - page) < 5 || n % Math.max(10, Math.ceil(here.pages / 400) * 10) === 0);
    const body = `
        <h1>${escapeHtml(text.heading)}${nth}</h1>
        ${page === 1 ? `<p>${escapeHtml(here.designs > 0 ? text.intro : ui.noItems)}</p>` : ''}
        ${siblings.length > 0 ? chips(siblings, lang) : ''}
        ${page === 1 ? typeChips(typesIn(slug), lang, 'Por producto') : ''}
        ${shown.cards.length > 0 ? `<p class="muted">${count(here.designs, lang)}</p>${grid(shown.cards, lang)}` : ''}
        ${here.pages > 1 ? `<nav aria-label="${w.page}"><ul class="chips">${page > 1 ? link(page - 1, w.previous) : ''}${near.map(n => link(n, String(n))).join('')}${page < here.pages ? link(page + 1, w.next) : ''}</ul></nav>` : ''}
        ${whatsapp(lang)}
        ${page === 1 && here.designs > 0 ? faqHtml(text.faq, lang) : ''}
        ${page === 1 ? pageLinks(pages, lang) : ''}
        ${others.length > 0 ? `<h2>${w.others}</h2>${chips(others, lang)}` : ''}`;
    return shell({
        lang, path, title: nth ? text.title.replace(' | DESCU', `${nth} | DESCU`) : text.title, description: truncate(text.desc, 300), schema, body, breadcrumbs: crumbs,
        ogImage: shown.cards.find(c => c[0].images[0])?.[0].images[0], robots: here.designs === 0 ? 'noindex, follow' : undefined,
    });
}

/** How many of the goods come in each size, or with each motif: "chica (23), mediana (40)". */
const spread = (ways: Choice[] | undefined, all: readonly { id: string; name: Record<SeoLang, string> }[]) => (ways ?? []).filter(w => w.designs > 1).slice(0, 12).map(w => `${all.find(k => k.id === w.id)?.name.es.toLowerCase()} (${amount(w.designs)})`).join(', ');
/** /mayoreo/de/{slug}: one thing shops ask for by its name, with everything of it that is on sale today. In Spanish. */
export function wholesaleTypePage({ type: t, here, cheap = [], pages = [] }: { type: GoodsType; /** The first screen of the search for it, longer than the usual one. */ here: Shelf; /** Of these the cheapest, one design each. */ cheap?: WholesaleProduct[][]; pages?: PageCard[] }): string {
    const lang = 'es', facts = typeFacts(here), text = typeText(t, facts, lang), path = typePath(t), name = t.name.es.charAt(0).toLowerCase() + t.name.es.slice(1);
    // Only the thing itself, and in front nothing that carries somebody else's brand.
    const own = here.cards.slice(0, facts.designs), cards = own.filter(c => presentable(c[0])).slice(0, 2 * CARDS), group = groupById(t.home);
    const crumbs = [...crumbsTo(t.home, lang), { name: t.name.es, path }], motifs = spread(here.kinds, KINDS), sizes = spread(here.sizes, SIZES);
    const schema = {
        '@context': 'https://schema.org',
        '@graph': [
            organizationSchema(), pageSchema('CollectionPage', path, text.heading, text.desc, lang), breadcrumbSchema(crumbs),
            ...(cards.length > 0 ? [listSchema(text.heading, facts.designs, cards.map(c => c[0]), lang)] : []), ...(facts.designs > 0 ? [faqSchema(text.faq)] : []),
        ],
    };
    const line = ([p]: WholesaleProduct[]) => `<li><a href="${BASE_URL}${wholesalePath(p.code)}">${escapeHtml(p.title_es)}</a>: ${formatPrice(unitPrice(p, minimum(p)))} ${per(p, lang)}, desde ${minimum(p)} ${unitOf(p, lang).many(minimum(p))}</li>`;
    const body = `
        <h1>${escapeHtml(text.heading)}</h1>
        <p>${escapeHtml(facts.designs > 0 ? text.intro : UI.es.noItems)}</p>
        ${sizes ? `<p><strong>Tamaños:</strong> ${escapeHtml(sizes)}.</p>` : ''}${motifs ? `<p><strong>Motivos:</strong> ${escapeHtml(motifs)}.</p>` : ''}
        ${cards.length > 0 ? `<p class="muted">${count(facts.designs, lang)}</p>${grid(cards, lang)}` : ''}
        ${group || t.where ? `<p><a href="${BASE_URL}${wholesaleCategoryPath(t.home)}">${WORDS.es.all}: ${escapeHtml(slugTitle(t.home, lang))}</a></p>` : ''}
        ${cheap.length > 0 ? `<h2>Precios más bajos de hoy en ${escapeHtml(name)}</h2><ul>${cheap.map(line).join('')}</ul>` : ''}
        ${whatsapp(lang)}
        ${facts.designs > 0 ? faqHtml(text.faq, lang) : ''}
        ${typeChips(typesNear(t), lang, 'También al mayoreo')}
        ${pageLinks(pages, lang)}`;
    return shell({
        lang, path, title: text.title, description: truncate(text.desc, 300), schema, body, breadcrumbs: crumbs, alone: true,
        ogImage: cards.find(c => c[0].images[0])?.[0].images[0], robots: facts.designs < ENOUGH ? 'noindex, follow' : undefined,
    });
}

/** /mayoreo/{code} */
export function wholesaleProductPage({ product: p, sizes, similar: related, pages = [] }: { pages?: PageCard[]; product: WholesaleProduct; /** The design in all its sizes or colours, this one included. */ sizes: WholesaleProduct[]; similar: WholesaleProduct[] }, lang: SeoLang): string {
    const ui = UI[lang], w = WORDS[lang], text = productText(p, lang), name = nameIn(p, lang);
    const path = wholesalePath(p.code), min = minimum(p), total = lineTotal(p, min);
    const group = groupById(p.group), size = measuresOf(p.title_es), u = unitOf(p, lang), options = optionsOf(sizes, lang);
    const crumbs = crumbsToProduct(p, lang);
    const images = (p.images ?? []).filter(Boolean), own = (p.description_es ?? '').trim();
    const schema = { '@context': 'https://schema.org', '@graph': [organizationSchema(), breadcrumbSchema(crumbs), productSchema(p, sizes, lang), faqSchema(text.faq)] };
    const facts: [string, string][] = [
        [ui.minimumOrder, `${min} ${u.many(min)} (${formatPrice(total)})`],
        ...(stepOf(p) > 1 ? [[ui.stepUp, `${stepOf(p)} ${u.many(stepOf(p))}`] as [string, string]] : []),
        ...(size ? [[w.size, size] as [string, string]] : []),
        ...(p.box_units ? [[ui.box, `${p.box_units} ${u.many(p.box_units)}`] as [string, string]] : []),
        [ui.shippingName, `${formatPrice(WHOLESALE_SHIPPING.parcelMxn)} (≤ ${WHOLESALE_SHIPPING.parcelKg} kg, ${WHOLESALE_SHIPPING.parcelCm} cm)`],
        [ui.codeName, p.code],
    ];
    const body = `
        <article>
            ${images[0] ? `<div class="hero"><img src="${escapeHtml(images[0])}" alt="${escapeHtml(name)} ${w.photo}" width="860" height="860" /></div>` : ''}
            <h1>${escapeHtml(name)}${p.in_stock ? '' : ` (${ui.soldOut})`}</h1>
            <p class="price">${formatPrice(unitPrice(p, min))} ${per(p, lang)}</p>
            <p>${escapeHtml(text.intro)}</p>
            ${p.tiers.length > 1 ? `<ul>${prices(p, lang).map(t => `<li>${escapeHtml(t)}</li>`).join('')}</ul>` : ''}
            <dl>${facts.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('')}</dl>
            ${own ? `<p${lang === 'es' ? '' : ' lang="es"'}>${escapeHtml(own).replace(/\n/g, '<br />')}</p>` : ''}
            ${sizes.length > 1 ? `<h2>${w.sizes}</h2><ul>${sizes.map((s, i) => `<li>${s.id === p.id ? escapeHtml(options[i]) : `<a href="${withLang(wholesalePath(s.code), lang)}">${escapeHtml(options[i])}</a>`}: ${formatPrice(unitPrice(s, minimum(s)))} ${per(s, lang)}</li>`).join('')}</ul>` : ''}
            <p><a href="${escapeHtml(withLang(`${WHOLESALE_PATH}?lista=${writeList([{ code: p.code, pieces: min }])}`, lang))}">${ui.makeOrder}</a></p>
            ${faqHtml(text.faq, lang)}
        </article>
        ${related.length > 0 ? `<h2>${ui.related}</h2>${grid(related.map(r => [r]), lang)}` : ''}
        ${lang === 'es' ? typesOf(p).map(t => `<p><a href="${BASE_URL}${typePath(t)}">${escapeHtml(t.name.es)} al mayoreo</a></p>`).join('') : ''}
        ${group ? `<p><a href="${withLang(wholesaleCategoryPath(group.id), lang)}">${w.all}: ${escapeHtml(slugTitle(group.id, lang))}</a></p>` : ''}
        ${pageLinks(pages, lang)}`;
    const extraHead = `
    <meta property="product:price:amount" content="${total}" />
    <meta property="product:price:currency" content="MXN" />
    <meta property="product:condition" content="new" />
    <meta property="product:availability" content="${p.in_stock ? 'in stock' : 'out of stock'}" />`;
    // A hundred thousand goods in three languages are more pages than search engines read of a young shop: of each they get the Spanish one.
    return shell({ lang, path, title: text.title, description: truncate(text.desc, 300), ogType: 'product', ogImage: images[0], schema, body, breadcrumbs: crumbs, extraHead, alone: true, robots: lang === 'es' ? undefined : 'noindex, follow' });
}

/**
 * What WhatsApp shows under a list link: how many products, the total, the lines and the first photo. Not indexed.
 * `wish`: a link that asks for a proposal, ?tienda=papeleria&monto=3000, shows what it would be today.
 */
export function wholesaleListPage(products: WholesaleProduct[], order: Order, lang: SeoLang, wish?: { shop: string; budget: number }): string {
    const ui = UI[lang], total = formatPrice(orderTotal(products, order)), shops = wish ? shopsText([wish.shop], lang) : '';
    const link = wish ? `${BASE_URL}${WHOLESALE_PATH}?tienda=${wish.shop}&monto=${wish.budget}` : `${BASE_URL}${WHOLESALE_PATH}?lista=${writeList(products.map(p => ({ code: p.code, pieces: order[p.id] })))}`;
    const what = !shops ? ui.list : lang === 'zh' ? `${shops}进货清单` : lang === 'en' ? `Stock for ${shops}` : `Surtido para ${shops}`;
    const title = `${what}: ${products.length} ${products.length === 1 ? ui.product : ui.products}, ${total}`;
    const description = truncate(`${products.map(p => `${order[p.id]} × ${nameIn(p, lang)}`).join(', ')}. ${ui.listNote}`, 200);
    const lines = products.map(p => `<li>${order[p.id]} × ${escapeHtml(nameIn(p, lang))} (${escapeHtml(p.code)}): ${formatPrice(unitPrice(p, order[p.id]))} ${per(p, lang)} = ${formatPrice(lineTotal(p, order[p.id]))}</li>`);
    const crumbs = [...crumbsTo(undefined, lang), { name: ui.list, path: WHOLESALE_PATH }];
    const body = `
        <h1>${escapeHtml(title)}</h1>
        <ul>${lines.join('')}</ul>
        <p>${escapeHtml(ui.listNote)}</p>
        <p><a href="${escapeHtml(link)}">${ui.openList}</a></p>`;
    const schema = { '@context': 'https://schema.org', '@graph': [organizationSchema(), breadcrumbSchema(crumbs)] };
    return shell({
        lang, path: WHOLESALE_PATH, title: `${title} | DESCU`, description, schema, body, breadcrumbs: crumbs, robots: 'noindex, follow',
        ogUrl: link, ogImage: products.find(p => p.images?.[0])?.images[0],
    });
}
