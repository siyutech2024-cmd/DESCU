import { CANONICAL_CATEGORIES } from '../domain/categories.js';
import { CATEGORIES } from '../domain/wholesaleGroups.js';
import { amount } from '../domain/wholesaleOrder.js';
import { ALL_MEXICO_SLUG } from './cities.js';
import { BASE_URL, CONTACT_PATH, GUIDES_PATH, HOW_IT_WORKS_PATH, OG_IMAGE, PRIVACY_PATH, RETURNS_PATH, SITE_TEXT, TERMS_PATH, WANTED_PATH, WHOLESALE_PATH, categoryLabel, htmlLangFor, landingPath, ogLocaleFor, wholesaleCategoryPath, type SeoLang } from './site.js';

/** The frame of every page written for search engines and assistants: head, navigation, structured data and the words they share. */

export function escapeHtml(str: string): string {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

/** The same for sitemaps and feeds; characters XML does not know are left out. */
export const escapeXml = (str: string): string => str.replace(/[^\P{Cc}\t\n\r]|[\ufffe\uffff]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** JSON-LD must not be able to close its own <script>. */
export const jsonLd = (obj: unknown) => JSON.stringify(obj).replace(/</g, '\\u003c');

export function formatPrice(price: number, currency = 'MXN'): string {
    return `$${amount(price)} ${currency}`;
}

export const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export const withLang = (path: string, lang: SeoLang) => `${BASE_URL}${path}${lang === 'es' ? '' : `${path.includes('?') ? '&' : '?'}lang=${lang}`}`;


export const UI: Record<SeoLang, Record<string, string>> = {
    es: {
        guides: 'Guías', wanted: 'Se busca', secondHand: 'Segunda mano', home: 'Inicio', browse: 'Artículos recientes', categories: 'Categorías', cities: 'Ciudades', howItWorks: 'Cómo funciona', wholesale: 'Mayoreo', wholesaleItems: 'Productos de mayoreo', list: 'Lista de mayoreo', product: 'producto', products: 'productos', listNote: 'El envío se cotiza aparte.', openList: 'Abrir la lista', each: 'c/u', from: 'desde', pieces: 'piezas', soldOut: 'agotado', minimumOrder: 'Pedido mínimo', stepUp: 'Se agrega de', box: 'Caja', codeName: 'Código', shippingName: 'Envío', makeOrder: 'Armar un pedido', allWholesale: 'Todo el catálogo', packOf: 'paquete de',
        category: 'Categoría', seller: 'Vendedor', condition: 'Condición', new: 'Nuevo', used: 'Usado', desc: 'Descripción',
        location: 'Ubicación', payment: 'Pago', paymentDesc: 'Tarjeta con custodia (Stripe), o efectivo al entregar', paymentCard: 'Tarjeta con custodia (Stripe)', delivery: 'Entrega', meetup: 'En persona', shipping: 'Envío a domicilio en México', both: 'En persona o con envío a domicilio en México',
        faq: 'Preguntas frecuentes', related: 'Artículos similares', moreIn: 'Más en', otherCities: 'en otras ciudades', otherCategories: 'Otras categorías en',
        sold: 'Vendido', unavailable: 'No disponible', allItems: 'Todo', inAllMexico: 'en todo México', items: 'artículos', publishedOn: 'Publicado el', privacy: 'Privacidad', returns: 'Envíos y devoluciones', contact: 'Contacto', terms: 'Términos',
        noItems: 'Por ahora no hay artículos publicados aquí. Sé el primero en vender o explora otras ciudades.', viewAll: 'Ver todos los artículos', download: 'Descargar en Google Play',
    },
    en: {
        guides: 'Guides', wanted: 'Wanted', secondHand: 'Second-hand', home: 'Home', browse: 'Latest items', categories: 'Categories', cities: 'Cities', howItWorks: 'How it works', wholesale: 'Wholesale', wholesaleItems: 'Wholesale products', list: 'Wholesale list', product: 'product', products: 'products', listNote: 'Shipping is quoted separately.', openList: 'Open the list', each: 'each', from: 'from', pieces: 'pieces', soldOut: 'out of stock', minimumOrder: 'Smallest order', stepUp: 'Added in steps of', box: 'Box', codeName: 'Code', shippingName: 'Shipping', makeOrder: 'Put an order together', allWholesale: 'The whole catalogue', packOf: 'pack of',
        category: 'Category', seller: 'Seller', condition: 'Condition', new: 'New', used: 'Used', desc: 'Description',
        location: 'Location', payment: 'Payment', paymentDesc: 'Card held in escrow (Stripe), or cash at handoff', paymentCard: 'Card held in escrow (Stripe)', delivery: 'Delivery', meetup: 'In person', shipping: 'Shipped to homes in Mexico', both: 'In person or shipped to homes in Mexico',
        faq: 'Frequently asked questions', related: 'Similar items', moreIn: 'More in', otherCities: 'in other cities', otherCategories: 'Other categories in',
        sold: 'Sold', unavailable: 'Unavailable', allItems: 'All items', inAllMexico: 'across Mexico', items: 'items', publishedOn: 'Listed on', privacy: 'Privacy', returns: 'Shipping and returns', contact: 'Contact', terms: 'Terms',
        noItems: 'Nothing listed here yet. Be the first to sell, or browse other cities.', viewAll: 'Browse all items', download: 'Get it on Google Play',
    },
    zh: {
        guides: '指南', wanted: '求购', secondHand: '二手', home: '首页', browse: '最新商品', categories: '分类', cities: '城市', howItWorks: '使用指南', wholesale: '批发', wholesaleItems: '批发商品', list: '批发清单', product: '种商品', products: '种商品', listNote: '运费另算。', openList: '打开清单', each: '每件', from: '满', pieces: '件', soldOut: '已售完', minimumOrder: '起订量', stepUp: '每次增加', box: '每箱', codeName: '编号', shippingName: '运费', makeOrder: '配一份订单', allWholesale: '全部批发商品', packOf: '一包',
        category: '分类', seller: '卖家', condition: '成色', new: '全新', used: '二手', desc: '商品描述',
        location: '位置', payment: '支付', paymentDesc: '银行卡担保支付（Stripe），或当面付现', paymentCard: '银行卡担保支付（Stripe）', delivery: '交付', meetup: '当面交付', shipping: '寄到墨西哥境内的地址', both: '当面交付，或寄到墨西哥境内的地址',
        faq: '常见问题', related: '相似商品', moreIn: '更多', otherCities: '其他城市', otherCategories: '该城市的其他分类',
        sold: '已售出', unavailable: '暂不可用', allItems: '全部商品', inAllMexico: '全墨西哥', items: '件商品', publishedOn: '发布于', privacy: '隐私政策', returns: '配送与退换货', contact: '联系我们', terms: '服务条款',
        noItems: '这里暂时还没有商品。成为第一个卖家，或浏览其他城市。', viewAll: '浏览全部商品', download: '在 Google Play 下载',
    },
};

// ---------- page shell ----------

export interface Page {
    lang: SeoLang;
    path: string;                 // canonical path (no query)
    title: string;
    description: string;
    robots?: string;              // default index,follow
    ogType?: string;
    ogImage?: string;
    ogUrl?: string;               // default: canonical
    extraHead?: string;
    schema: unknown;              // JSON-LD @graph root
    body: string;                 // <main> content
    breadcrumbs?: { name: string; path: string }[];
    /** Only in this language: no other version is offered to search engines. */
    alone?: boolean;
    /** Under the logo; all of DESCU when left out. */
    tagline?: string;
    /** Which part of DESCU it is of: the header leads to the rest of that part and with one link to the other. The front page and the texts lead to both. */
    part?: 'mayoreo' | 'usado';
}

/** The ways on from every page. */
const nav = (part: Page['part'], lang: SeoLang): string => {
    const ui = UI[lang], link = (path: string, name: string, only = false) => `<a href="${only ? `${BASE_URL}${path}` : withLang(path, lang)}">${escapeHtml(name)}</a>`;
    const wholesale = CATEGORIES.map(c => link(wholesaleCategoryPath(c.id), c.name[lang])), used = CANONICAL_CATEGORIES.filter(c => c !== 'Other').map(c => link(landingPath(c, ALL_MEXICO_SLUG), categoryLabel(c, lang)));
    return [
        link('/', ui.home), link(WHOLESALE_PATH, ui.wholesale), ...(part === 'usado' ? [] : wholesale), link(`/buy/all/in/${ALL_MEXICO_SLUG}`, ui.secondHand), ...(part === 'mayoreo' ? [] : used),
        link(WANTED_PATH, ui.wanted, true), link(GUIDES_PATH, ui.guides, true), link(HOW_IT_WORKS_PATH, ui.howItWorks),
    ].join('\n            ');
};

export function shell(p: Page): string {
    const lang = p.lang;
    const ui = UI[lang];
    const canonical = withLang(p.path, lang);
    const indexable = !p.robots || p.robots.startsWith('index');
    const alternates = indexable && !p.alone ? `
    <link rel="alternate" hreflang="es-MX" href="${BASE_URL}${p.path}" />
    <link rel="alternate" hreflang="en" href="${withLang(p.path, 'en')}" />
    <link rel="alternate" hreflang="zh" href="${withLang(p.path, 'zh')}" />
    <link rel="alternate" hreflang="x-default" href="${BASE_URL}${p.path}" />` : '';
    const crumbs = p.breadcrumbs && p.breadcrumbs.length > 0
        ? `<nav aria-label="breadcrumb" class="crumbs">${p.breadcrumbs.map((c, i) =>
            i === p.breadcrumbs!.length - 1
                ? `<span aria-current="page">${escapeHtml(c.name)}</span>`
                : `<a href="${withLang(c.path, lang)}">${escapeHtml(c.name)}</a>`).join(' › ')}</nav>`
        : '';

    return `<!DOCTYPE html>
<html lang="${htmlLangFor(lang)}">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(p.title)}</title>
    <meta name="description" content="${escapeHtml(p.description)}" />
    <meta name="robots" content="${p.robots || 'index, follow, max-image-preview:large'}" />
    <link rel="canonical" href="${canonical}" />${alternates}
    <link rel="alternate" type="application/rss+xml" title="DESCU" href="${BASE_URL}/rss.xml" />
    <link rel="icon" href="${BASE_URL}/favicon.ico" sizes="48x48" />
    <link rel="icon" href="${BASE_URL}/favicon.svg" type="image/svg+xml" sizes="any" />
    <link rel="apple-touch-icon" href="${BASE_URL}/apple-touch-icon.png" />
    <meta name="geo.region" content="MX" />
    <meta property="og:type" content="${p.ogType || 'website'}" />
    <meta property="og:url" content="${escapeHtml(p.ogUrl || canonical)}" />
    <meta property="og:title" content="${escapeHtml(p.title)}" />
    <meta property="og:description" content="${escapeHtml(p.description)}" />
    <meta property="og:image" content="${escapeHtml(p.ogImage || OG_IMAGE)}" />${!p.ogImage || p.ogImage.startsWith(`${BASE_URL}/foto/`) ? `
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />` : ''}
    <meta property="og:image:alt" content="${escapeHtml(p.title)}" />
    <meta property="og:site_name" content="DESCU" />
    <meta property="og:locale" content="${ogLocaleFor(lang)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(p.title)}" />
    <meta name="twitter:description" content="${escapeHtml(p.description)}" />
    <meta name="twitter:image" content="${escapeHtml(p.ogImage || OG_IMAGE)}" />
    ${p.extraHead || ''}
    <script type="application/ld+json">${jsonLd(p.schema)}</script>
    <style>
        body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2937;line-height:1.55;background:#fff}
        header,footer{text-align:center;padding:20px 16px}
        header a.logo{font-size:26px;font-weight:800;color:#ec4899;text-decoration:none;letter-spacing:-.02em}
        header nav a{margin:0 8px;color:#4b5563;text-decoration:none;font-size:14px}
        main{max-width:860px;margin:0 auto;padding:0 16px 32px}
        .crumbs{font-size:14px;color:#6b7280;margin:8px 0 16px}.crumbs a{color:#6b7280}
        h1{font-size:26px;line-height:1.2;margin:8px 0 12px}h2{font-size:19px;margin:28px 0 12px}h3{font-size:16px;margin:16px 0 4px}
        .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px;padding:0;list-style:none;margin:0}
        .card{border:1px solid #eee;border-radius:12px;overflow:hidden}.card img{width:100%;aspect-ratio:1;object-fit:cover;display:block}
        .card .b{padding:10px}.card .t{font-size:15px;margin:0 0 4px}.card .t a{color:#111;text-decoration:none}.card .p{font-weight:700;color:#ec4899;margin:0}.card .m{font-size:12px;color:#6b7280;margin:2px 0 0}
        .chips{display:flex;flex-wrap:wrap;gap:8px;padding:0;list-style:none;margin:0}.chips a{display:inline-block;padding:6px 12px;border:1px solid #e5e7eb;border-radius:999px;color:#374151;text-decoration:none;font-size:14px}
        .price{font-size:30px;font-weight:800;color:#ec4899;margin:4px 0 12px}dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;margin:0 0 16px}dt{color:#6b7280}dd{margin:0}
        .hero img{width:100%;max-height:520px;object-fit:cover;border-radius:12px}
        .faq h3{margin-top:18px}.muted{color:#6b7280}footer{color:#9ca3af;font-size:13px}footer a{color:#9ca3af;margin:0 6px}
        ol.steps{padding-left:22px}ol.steps li{margin:8px 0}
    </style>
</head>
<body>
    <header>
        <a class="logo" href="${withLang('/', lang)}">DESCU</a>
        <p class="muted" style="margin:4px 0 10px">${escapeHtml(p.tagline ?? SITE_TEXT[lang].tagline)}</p>
        <nav>
            ${nav(p.part, lang)}
        </nav>
    </header>
    <main>
        ${crumbs}
        ${p.body}
    </main>
    <footer>
        <p>&copy; ${new Date().getFullYear()} DESCU · ${escapeHtml(SITE_TEXT[lang].tagline)}</p>
        <p><a href="${withLang(HOW_IT_WORKS_PATH, lang)}">${ui.howItWorks}</a> · <a href="${BASE_URL}${RETURNS_PATH}">${ui.returns}</a> · <a href="${BASE_URL}${CONTACT_PATH}">${ui.contact}</a> · <a href="${BASE_URL}${TERMS_PATH}">${ui.terms}</a> · <a href="${BASE_URL}${PRIVACY_PATH}">${ui.privacy}</a> · <a href="https://play.google.com/store/apps/details?id=com.venya.marketplace" rel="noopener">${ui.download}</a></p>
    </footer>
</body>
</html>`;
}
