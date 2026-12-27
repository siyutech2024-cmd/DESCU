import { CANONICAL_CATEGORIES, normalizeCategory, type CanonicalCategory } from '../domain/categories.js';
import { WAITS } from '../domain/deadlines.js';
import { PLATFORM_FEE_RATE, SELLER_FEE_FIXED_MXN, SELLER_FEE_RATE } from '../domain/orders.js';
import { PARCELS, shippingPrices } from '../domain/shippingPrices.js';
import { WHOLESALE_SHIPPING } from '../domain/wholesaleOrder.js';

/**
 * Site-wide SEO / GEO facts shared by the prerender, the sitemap and the LLM manifests.
 * Everything a search or answer engine may quote about DESCU lives here once, so the
 * numbers (fee, shipping, payment methods) cannot drift between pages.
 */

export type SeoLang = 'es' | 'en' | 'zh';
export const SEO_LANGS: SeoLang[] = ['es', 'en', 'zh'];

export const BASE_URL = 'https://descu.ai';
export const OG_IMAGE = `${BASE_URL}/og-image.png`;
export const HOW_IT_WORKS_PATH = '/como-funciona';
/** The texts of src/content: built into the page itself, so every reader finds them without JavaScript. */
export const RETURNS_PATH = '/envios-y-devoluciones';
export const TERMS_PATH = '/terminos';
export const CONTACT_PATH = '/contacto';
export const PRIVACY_PATH = '/privacy-policy';
export const WHOLESALE_PATH = '/mayoreo';
export const WHOLESALE_PARTNERS_PATH = '/mayoreo/socios';
/** Guides, and what people want to buy (domain/pages.ts knows the address of each page). */
export const GUIDES_PATH = '/guias';
export const WANTED_PATH = '/busco';
export const WHOLESALE_WHATSAPP = '525545854886';
export const CONTACT_EMAIL = 'siyutech2024@gmail.com';
/** Every wholesale product has its own page. */
export const wholesalePath = (code: string) => `${WHOLESALE_PATH}/${encodeURIComponent(code)}`;
/** And so has every category and group (ids of wholesaleGroups.ts); what people look for by its name has one at /mayoreo/de/{slug} (domain/wholesaleTypes.ts). */
export const wholesaleCategoryPath = (slug: string) => `${WHOLESALE_PATH}/c/${encodeURIComponent(slug)}`;

export const htmlLangFor = (lang: SeoLang) => (lang === 'zh' ? 'zh-CN' : lang === 'en' ? 'en' : 'es-MX');
export const ogLocaleFor = (lang: SeoLang) => (lang === 'zh' ? 'zh_CN' : lang === 'en' ? 'en_US' : 'es_MX');

export const parseSeoLang = (raw: unknown): SeoLang =>
    raw === 'en' || raw === 'zh' || raw === 'es' ? raw : 'es';

export const SITE_FACTS = {
    platformFeePercent: Math.round(PLATFORM_FEE_RATE * 100),   // 5 — added on top of the price, buyer pays it, online (Stripe) payments only
    sellerFeePercent: Math.round(SELLER_FEE_RATE * 100),       // 5 — of the item price, deducted from the seller's payout, online payments only
    sellerFeeFixedMxn: SELLER_FEE_FIXED_MXN,                   // 5 — per order, on top of the percentage
    paymentWindowHours: 24,                                    // unpaid online orders expire
    paymentMethods: ['card', 'cash on meetup'],
    languages: ['es', 'en', 'zh'],
    country: 'MX',
};

/** What the buyer pays for shipping, as part of a sentence. The prices are set in the admin panel: whoever writes a page loads them first. */
export const shippingText = (lang: SeoLang): string => {
    const all = PARCELS.map(p => shippingPrices()[p]), from = Math.min(...all), to = Math.max(...all);
    if (from === to) return { es: `$${from} MXN fijos`, en: `a flat MX$${from}`, zh: `固定 ${from} 比索` }[lang];
    return { es: `de $${from} a $${to} MXN según el tamaño`, en: `MX$${from} to MX$${to} depending on the size`, zh: `按大小 ${from} 到 ${to} 比索` }[lang];
};
const days = (ms: number) => Math.round(ms / 86_400_000);

/** Canonical category → slug used in `/buy/{slug}/in/{city}`. */
export const categorySlug = (category: CanonicalCategory): string => category.toLowerCase();

/** Slug (or any stored spelling) → canonical category; `null` for unknown slugs. */
export const categoryFromSlug = (slug: string): CanonicalCategory | null => {
    const s = slug.toLowerCase();
    if (s === 'all') return null;
    const canonical = normalizeCategory(s);
    // normalizeCategory maps unknown → Other; only accept 'Other' when the slug really says so
    if (canonical === 'Other' && !['other', 'otros', 'others', 'misc'].includes(s)) return null;
    return canonical;
};

const CATEGORY_LABELS: Record<CanonicalCategory, Record<SeoLang, string>> = {
    Electronics: { es: 'Electrónica', en: 'Electronics', zh: '电子产品' },
    Furniture: { es: 'Hogar y Muebles', en: 'Home & Furniture', zh: '家居家具' },
    Clothing: { es: 'Moda y Ropa', en: 'Clothing & Fashion', zh: '服饰' },
    Books: { es: 'Libros', en: 'Books', zh: '图书' },
    Sports: { es: 'Deportes', en: 'Sports', zh: '运动户外' },
    Vehicles: { es: 'Autos y Vehículos', en: 'Cars & Vehicles', zh: '汽车' },
    RealEstate: { es: 'Inmuebles', en: 'Real Estate', zh: '房产' },
    Services: { es: 'Servicios', en: 'Services', zh: '服务' },
    Other: { es: 'Otros artículos', en: 'Other items', zh: '其他' },
};

export const categoryLabel = (category: unknown, lang: SeoLang): string =>
    CATEGORY_LABELS[normalizeCategory(category)][lang];

export const ALL_CATEGORY_SLUGS = CANONICAL_CATEGORIES.map(categorySlug);

export const landingPath = (category: CanonicalCategory, citySlug: string) =>
    `/buy/${categorySlug(category)}/in/${citySlug}`;

/** Tagline / boilerplate per language. */
export const SITE_TEXT: Record<SeoLang, {
    name: string; tagline: string;
    /** DESCU as a whole, wholesale first. */
    siteDesc: string;
    /** The second-hand part of it. */
    shortDesc: string;
    homeTitle: string; homeHeading: string; homeDesc: string;
    /** /mayoreo for crawlers: how it works. Titles and descriptions are written from the catalogue, in wholesaleText.ts. */
    wholesale: { points: string[]; cta: string };
}> = {
    es: {
        name: 'DESCU',
        tagline: 'Mayoreo para tiendas y segunda mano en México',
        siteDesc: 'DESCU surte tiendas de barrio en México con casi 100 mil productos nuevos al mayoreo: papelería, regalos, fiesta, juguetes, bisutería, belleza, hogar y más. Eliges con foto y precio, armas tu lista y la pides por WhatsApp, sin cuenta. También es un marketplace de segunda mano: publicas con una foto y la IA escribe el anuncio.',
        shortDesc: 'Compra y vende artículos de segunda mano cerca de ti. Publica con una foto: la IA identifica el artículo, escribe la descripción y te dice en cuánto se vende usado. Pago seguro con custodia (Stripe) o entrega en persona.',
        homeTitle: 'DESCU México: mayoreo para tu tienda y segunda mano cerca de ti',
        homeHeading: 'Mayoreo para tu tienda, y segunda mano cerca de ti',
        homeDesc: 'Casi 100 mil productos al mayoreo para papelerías, estéticas, tiendas de regalos y puestos: eliges con foto y precio y pides por WhatsApp. También segunda mano cerca de ti.',
        wholesale: {
            points: ['Para abarrotes, papelerías, tiendas de regalos y de fiestas, jugueterías, estéticas, locales de celulares, tiendas de mascotas, de ropa y de hogar, ferreterías y puestos de mercado.', 'Precio de mayoreo por pieza: cada producto muestra cuánto cuesta y desde cuántas piezas se vende.', 'Existencia, envío y pago se confirman por WhatsApp antes de enviar.', 'No necesitas cuenta para pedir.'],
            cta: 'Pedir por WhatsApp',
        },
    },
    en: {
        name: 'DESCU',
        tagline: 'Wholesale for shops and second-hand in Mexico',
        siteDesc: 'DESCU stocks neighbourhood shops in Mexico with almost 100 thousand new products at wholesale prices: stationery, gifts, party, toys, jewellery, beauty, home and more. Choose by photo and price, build a list and order it on WhatsApp, no account needed. It is also a second-hand marketplace: list with one photo and the AI writes the ad.',
        shortDesc: 'Buy and sell pre-owned items near you in Mexico. List with one photo: the AI identifies the item, writes the description and tells you what it sells for used. Secure escrow payment (Stripe) or in-person handoff.',
        homeTitle: 'DESCU Mexico: wholesale for your shop and second-hand near you',
        homeHeading: 'Wholesale for your shop, and second-hand near you',
        homeDesc: 'Almost 100 thousand products at wholesale prices for stationery, beauty and gift shops and market stalls: choose by photo and order on WhatsApp. Second-hand near you as well.',
        wholesale: {
            points: ['For corner shops, stationery, gift, party, toy, beauty, phone, pet, clothes, home goods and hardware shops, and market stalls.', 'A wholesale price per piece: every product shows what it costs and from how many pieces it is sold.', 'Stock, shipping and payment are confirmed on WhatsApp before anything ships.', 'You need no account to order.'],
            cta: 'Order on WhatsApp',
        },
    },
    zh: {
        name: 'DESCU',
        tagline: '墨西哥小店批发和二手交易',
        siteDesc: 'DESCU 为墨西哥的社区小店批发近 10 万款全新商品：文具、礼品、派对、玩具、饰品、美妆、家居等。看图看价选货，配好清单用 WhatsApp 下单，不用注册。DESCU 也是二手交易平台：拍一张照片，AI 帮你写好商品信息。',
        shortDesc: '在墨西哥就近买卖二手物品。拍一张照片即可发布：AI 自动识别物品、撰写描述，并告诉你二手能卖多少。支持 Stripe 担保支付或当面交易。',
        homeTitle: 'DESCU 墨西哥：小店批发进货，就近买卖二手',
        homeHeading: '小店批发进货，就近买卖二手',
        homeDesc: '近 10 万款批发商品，适合文具店、美容店、礼品店和市场摊位：看图看价选货，用 WhatsApp 下单。也可以就近买卖二手。',
        wholesale: {
            points: ['适合杂货店、文具店、礼品店、派对用品店、玩具店、美容店、手机店、宠物店、服装店、家居店、五金店和市场摊位。', '按件标批发价：每件商品写明单价和起订量。', '库存、运费和付款方式都先在 WhatsApp 上确认，再发货。', '下单不需要注册账号。'],
            cta: '用 WhatsApp 下单',
        },
    },
};

/** What the lists of guides and of wanted things say about themselves, to people and to crawlers. */
export const GUIDES_TEXT = { title: 'Guías para vender, surtir tu tienda y comprar usado | DESCU', heading: 'Guías', desc: 'Qué vender en cada temporada, cómo surtir una tienda con poco dinero y qué revisar antes de comprar algo usado. Con productos y precios de hoy.' };
export const WANTED_TEXT = { title: 'Se busca: qué quieren comprar usado en México | DESCU', heading: 'Se busca', desc: 'Di qué quieres comprar usado y cuánto puedes pagar. Te avisamos cuando alguien lo publique, y si tú lo tienes, ya sabes quién lo busca.' };

export interface QA { q: string; a: string }
export interface Step { name: string; text: string }

/**
 * "How it works" content — the /como-funciona page, its FAQPage + HowTo JSON-LD and the
 * homepage summary all read from here. Facts are interpolated from SITE_FACTS.
 */
export const howItWorksContent = (lang: SeoLang) => {
    const fee = SITE_FACTS.platformFeePercent;
    const sfee = SITE_FACTS.sellerFeePercent;
    const sfix = SITE_FACTS.sellerFeeFixedMxn;
    const ship = shippingText(lang);
    const hours = SITE_FACTS.paymentWindowHours;
    const send = days(WAITS.ship), arrive = days(WAITS.receive), reply = days(WAITS.answerCancel);

    const content: Record<SeoLang, { title: string; metaTitle: string; metaDesc: string; intro: string; sellSteps: Step[]; buySteps: Step[]; faq: QA[]; sellHeading: string; buyHeading: string; faqHeading: string }> = {
        es: {
            title: 'Cómo funciona DESCU',
            metaTitle: 'Cómo funciona DESCU: vender y comprar segunda mano con IA | DESCU',
            metaDesc: `Guía de DESCU: publica con una foto, la IA redacta y valúa; compra con pago en custodia (tarjeta) o en efectivo al entregar. Publicar es gratis y las ventas en efectivo no tienen comisión; la comisión de servicio aplica solo a pagos en línea. Envío: ${ship}.`,
            intro: `DESCU es un marketplace de segunda mano en México. Publicar es gratis: tomas una foto, la inteligencia artificial identifica el artículo, escribe título y descripción en español, inglés y chino, y calcula en cuánto se vende usado. Los compradores dicen qué buscan en una frase, preguntan por el artículo antes de ir, chatean con el vendedor y pagan con custodia (escrow) a través de Stripe o en efectivo al recoger el artículo.`,
            sellHeading: 'Cómo vender',
            buyHeading: 'Cómo comprar',
            faqHeading: 'Preguntas frecuentes',
            sellSteps: [
                { name: 'Toma una foto', text: 'Abre DESCU, toca "Vender" y toma una o varias fotos del artículo.' },
                { name: 'La IA redacta el anuncio', text: 'Identifica el producto, elige la categoría, escribe el título y la descripción y propone un precio de segunda mano, comparándolo con ventas y anuncios parecidos en DESCU cuando los hay. Puedes editar todo antes de publicar.' },
                { name: 'Publica y chatea', text: 'Publica gratis. Los compradores cercanos te escriben por el chat de DESCU; puedes recibir ofertas y aceptar, rechazar o contraofertar. Si quieres, un asistente contesta preguntas y negocia por ti sin bajar de tu mínimo; tú decides siempre si cierras el trato.' },
                { name: 'Entrega y cobra', text: `Entrega en persona o envía el artículo. En pagos en línea el dinero queda en custodia hasta que el comprador confirma la recepción; después se transfiere a tu cuenta por SPEI el precio menos la comisión de servicio del vendedor (${sfee}% + $${sfix} MXN por pedido). En ventas en efectivo recibes el precio completo.` },
            ],
            buySteps: [
                { name: 'Di qué buscas', text: 'Escribe, dicta o sube una foto de lo que quieres. Puedes poner precio máximo, distancia y forma de entrega, y pedir que te avisemos cuando llegue algo así.' },
                { name: 'Chatea y negocia', text: 'Pregunta al vendedor, pide más fotos o envía una oferta desde el chat.' },
                { name: 'Elige cómo pagar', text: `Pago en línea con tarjeta (el dinero queda en custodia) o en efectivo al momento de la entrega. El envío a domicilio cuesta ${ship} y solo está disponible con pago en línea.` },
                { name: 'Confirma la recepción', text: 'Cuando recibes el artículo confirmas en la app y el pago se libera al vendedor. Si algo sale mal, abres una disputa y el equipo de DESCU interviene.' },
            ],
            faq: [
                { q: '¿Cuánto cuesta publicar en DESCU?', a: 'Publicar es gratis y sin límite de anuncios. Las ventas en efectivo acordadas en persona no tienen comisión; solo las ventas pagadas en línea llevan una comisión de servicio.' },
                { q: `¿Cuál es la comisión de DESCU?`, a: `En pagos en línea (tarjeta) el comprador paga una comisión de servicio del ${fee}% sobre el precio del artículo, y al vendedor se le descuenta ${sfee}% del precio + $${sfix} MXN por pedido de lo que recibe. Las ventas en efectivo acordadas en persona no tienen comisión para nadie.` },
                { q: '¿Qué métodos de pago acepta DESCU?', a: 'Tarjeta de crédito o débito a través de Stripe, además de efectivo al entregar en persona.' },
                { q: '¿Cómo funciona el pago en custodia (escrow)?', a: 'Cuando pagas en línea, Stripe retiene el dinero. El vendedor solo lo recibe cuando confirmas que recibiste el artículo. Si hay un problema puedes abrir una disputa antes de confirmar.' },
                { q: '¿Cuánto cuesta el envío?', a: `El envío a domicilio cuesta ${ship} y lo paga el comprador. También puedes acordar una entrega en persona sin costo.` },
                { q: '¿Puedo cancelar un pedido?', a: `Sí. Si todavía no pagas, lo cancelas y no se cobra nada; un pedido en efectivo lo puede cancelar cualquiera de los dos. Si pagaste el envío y el artículo aún no sale, cancelas y te devolvemos todo a tu tarjeta. Si pagaste en línea para verse en persona, primero le preguntamos al vendedor si ya te lo entregó; si no contesta en ${reply} días, te devolvemos el dinero. Los pedidos sin pagar se cierran solos a las ${hours} horas.` },
                { q: '¿Qué pasa si el vendedor no lo envía o el paquete no llega?', a: `El vendedor tiene ${send} días para enviarlo; si no lo hace, el pedido se cancela solo y te devolvemos todo. Cuando va en camino tienes ${arrive} días para confirmar que llegó. Si todavía no llega, lo avisas y seguimos guardando el dinero; si no aparece o llega distinto, abres una disputa y el equipo de DESCU lo revisa.` },
                { q: '¿En qué ciudades funciona DESCU?', a: 'En todo México. Los artículos se muestran según tu ubicación; la mayor actividad está en Ciudad de México y su zona metropolitana, Guadalajara y Monterrey.' },
                { q: '¿En qué idiomas está DESCU?', a: 'Español, inglés y chino. Los anuncios se traducen automáticamente a los tres idiomas.' },
                { q: '¿DESCU vende al mayoreo?', a: `Sí. En descu.ai/mayoreo DESCU vende productos nuevos por mayoreo a tiendas de barrio en México. Eliges por categoría, armas tu lista sin crear cuenta y la mandas por WhatsApp; ahí te confirmamos existencia, envío ($${WHOLESALE_SHIPPING.parcelMxn} MXN por paquete) y total antes de que pagues.` },
                { q: '¿DESCU tiene app?', a: 'Sí, DESCU está disponible en la web (descu.ai) y en Google Play como app para Android.' },
            ],
        },
        en: {
            title: 'How DESCU works',
            metaTitle: 'How DESCU works: sell and buy secondhand with AI | DESCU',
            metaDesc: `DESCU guide: list with one photo and let AI write and price it; buy with escrow (card) or cash on handoff. Listing is free and cash sales carry no fee; the service fee applies only to online payments. Shipping: ${ship}.`,
            intro: `DESCU is a secondhand marketplace in Mexico. Listing is free: take a photo, the AI identifies the item, writes a title and description in Spanish, English and Chinese, and works out what it sells for used. Buyers say what they want in one sentence, ask about an item before going to see it, chat with the seller, and pay through Stripe escrow or in cash when they pick the item up.`,
            sellHeading: 'How to sell',
            buyHeading: 'How to buy',
            faqHeading: 'Frequently asked questions',
            sellSteps: [
                { name: 'Take a photo', text: 'Open DESCU, tap "Sell" and take one or more photos of the item.' },
                { name: 'AI writes the listing', text: 'It identifies the product, picks the category, writes the title and description and proposes a second-hand price, compared with similar sales and listings on DESCU when there are any. Edit anything before publishing.' },
                { name: 'Publish and chat', text: 'Publishing is free. Nearby buyers message you in the DESCU chat; you can receive offers and accept, reject or counter them. If you like, an assistant answers questions and negotiates for you without going below your minimum; closing the deal is always your decision.' },
                { name: 'Hand over and get paid', text: `Meet in person or ship the item. For online payments the money stays in escrow until the buyer confirms receipt, then the price minus the seller service fee (${sfee}% + MX$${sfix} per order) is transferred to your bank account by SPEI. On cash sales you keep the full price.` },
            ],
            buySteps: [
                { name: 'Say what you want', text: 'Type, dictate or upload a photo of what you are after. Set a maximum price, distance and delivery, and ask to be told when something like it arrives.' },
                { name: 'Chat and negotiate', text: 'Ask the seller questions, request more photos or send an offer from the chat.' },
                { name: 'Choose how to pay', text: `Pay online by card (funds are held in escrow) or in cash at handoff. Home delivery costs ${ship} and is only available with online payment.` },
                { name: 'Confirm receipt', text: 'Once you have the item you confirm in the app and the payment is released to the seller. If something is wrong you open a dispute and the DESCU team steps in.' },
            ],
            faq: [
                { q: 'How much does it cost to list on DESCU?', a: 'Listing is free with no limit on the number of listings. Cash sales arranged in person carry no fee; only sales paid online carry a service fee.' },
                { q: 'What is the DESCU fee?', a: `On online (card) payments the buyer pays a ${fee}% service fee on the item price, and ${sfee}% of the price + MX$${sfix} per order is deducted from what the seller receives. Cash sales arranged in person carry no fee for anyone.` },
                { q: 'Which payment methods does DESCU accept?', a: 'Credit or debit card through Stripe, plus cash when meeting in person.' },
                { q: 'How does escrow work?', a: 'When you pay online, Stripe holds the money. The seller only receives it once you confirm you got the item. If there is a problem you can open a dispute before confirming.' },
                { q: 'How much is shipping?', a: `Home delivery costs ${ship}, paid by the buyer. You can also arrange a free in-person handoff.` },
                { q: 'Can I cancel an order?', a: `Yes. Before you pay you simply cancel and nothing is charged; a cash order can be cancelled by either of you. If you paid for shipping and the item has not left yet, you cancel and get everything back on your card. If you paid online for a meetup, we first ask the seller whether you already have it; without an answer in ${reply} days you get your money back. Unpaid orders close by themselves after ${hours} hours.` },
                { q: 'What if the seller does not ship it or the parcel does not arrive?', a: `The seller has ${send} days to ship it; otherwise the order is cancelled by itself and you get everything back. Once it is on its way you have ${arrive} days to confirm that it arrived. If it is not there yet, say so and we keep holding the money; if it does not turn up or is not as described, open a dispute and the DESCU team looks into it.` },
                { q: 'Which cities does DESCU cover?', a: 'All of Mexico. Listings are shown by your location; most activity is in Mexico City and its metro area, Guadalajara and Monterrey.' },
                { q: 'Which languages does DESCU support?', a: 'Spanish, English and Chinese. Listings are translated automatically into all three.' },
                { q: 'Does DESCU sell wholesale?', a: `Yes. At descu.ai/mayoreo DESCU sells new goods in quantity to neighbourhood shops in Mexico. Choose by category, build a list without an account and send it on WhatsApp; stock, shipping (MX$${WHOLESALE_SHIPPING.parcelMxn} per parcel) and total are confirmed there before you pay.` },
                { q: 'Is there a DESCU app?', a: 'Yes, DESCU is available on the web (descu.ai) and on Google Play as an Android app.' },
            ],
        },
        zh: {
            title: 'DESCU 是如何运作的',
            metaTitle: 'DESCU 使用指南：用 AI 买卖二手 | DESCU',
            metaDesc: `DESCU 指南：拍照发布，AI 自动撰写描述并定价；支持担保支付（银行卡）或当面付现。发布免费，现金交易不收费；仅在线支付收取服务费。运费：${ship}。`,
            intro: `DESCU 是墨西哥的二手交易平台。发布完全免费：拍一张照片，AI 会识别物品、用西班牙语、英语和中文撰写标题与描述，并算出二手能卖多少。买家用一句话说出想找什么，去看货前可以先提问，再通过聊天联系卖家，可选择 Stripe 担保支付或当面付现。`,
            sellHeading: '如何出售',
            buyHeading: '如何购买',
            faqHeading: '常见问题',
            sellSteps: [
                { name: '拍照', text: '打开 DESCU，点击"出售"，为物品拍一张或多张照片。' },
                { name: 'AI 撰写商品信息', text: '识别商品、选择分类、撰写标题和描述，并参考 DESCU 上类似的成交和在售商品给出二手价。发布前可随意修改。' },
                { name: '发布并聊天', text: '免费发布。附近的买家会通过 DESCU 聊天联系你；你可以接受、拒绝或反向出价。也可以让助理替你回答问题和议价，绝不低于你的底价；是否成交始终由你决定。' },
                { name: '交付并收款', text: `当面交付或寄送商品。在线支付的款项在买家确认收货前由平台担保，之后价款扣除卖家服务费（${sfee}% + 每单 ${sfix} 比索）后通过 SPEI 转入你的银行账户。现金成交则全额到手。` },
            ],
            buySteps: [
                { name: '说出想找什么', text: '打字、说话或上传照片都行。可以设最高价、距离和交货方式，也可以让我们在有货时提醒你。' },
                { name: '聊天议价', text: '在聊天中向卖家提问、索取更多照片或直接出价。' },
                { name: '选择支付方式', text: `在线支付支持银行卡（资金由平台担保），或当面付现。送货上门运费${ship}，仅限在线支付。` },
                { name: '确认收货', text: '收到商品后在应用内确认，款项随即释放给卖家。如有问题，可在确认前发起争议，由 DESCU 团队介入处理。' },
            ],
            faq: [
                { q: '在 DESCU 发布商品要收费吗？', a: '发布免费且不限数量。当面现金交易不收费；只有在线支付成交的订单收取服务费。' },
                { q: 'DESCU 的手续费是多少？', a: `在线支付（银行卡）时，买家按商品价格另付 ${fee}% 服务费，卖家的收款中扣除价格的 ${sfee}% + 每单 ${sfix} 比索。当面现金交易买卖双方都不收费。` },
                { q: 'DESCU 支持哪些支付方式？', a: '通过 Stripe 支持信用卡/借记卡，也支持当面付现。' },
                { q: '担保支付（escrow）如何运作？', a: '在线支付时，款项由 Stripe 托管。只有在你确认收货后卖家才能收到钱。如有问题，可在确认前发起争议。' },
                { q: '配送费多少？', a: `送货上门运费${ship}，由买家承担。也可以约定免费当面交易。` },
                { q: '可以取消订单吗？', a: `可以。没付款时直接取消，不会扣款；现金订单买卖双方都可以取消。付了快递订单、卖家还没寄出时，取消后全额退回银行卡。在线付款、约当面交易的，我们先问卖家有没有交货，${reply} 天没回答就退款。没付款的订单 ${hours} 小时后自动关闭。` },
                { q: '卖家不寄或者包裹没到怎么办？', a: `卖家有 ${send} 天时间寄出，逾期订单自动取消并全额退款。寄出后你有 ${arrive} 天确认收货；还没到就告诉我们，钱继续由平台保管；一直没到或者货不对版，可以发起争议，由 DESCU 团队处理。` },
                { q: 'DESCU 覆盖哪些城市？', a: '全墨西哥。商品按你的位置展示，目前最活跃的是墨西哥城及都会区、瓜达拉哈拉和蒙特雷。' },
                { q: 'DESCU 支持哪些语言？', a: '西班牙语、英语和中文，商品信息会自动翻译成三种语言。' },
                { q: 'DESCU 有批发吗？', a: `有。DESCU 在 descu.ai/mayoreo 向墨西哥的社区小店批发全新商品。按分类挑选，不用注册就能配好清单，用 WhatsApp 发给我们；库存、运费（每个包裹 ${WHOLESALE_SHIPPING.parcelMxn} 比索）和总价确认之后再付款。` },
                { q: 'DESCU 有 App 吗？', a: '有。DESCU 提供网页版（descu.ai）以及 Google Play 上的 Android 应用。' },
            ],
        },
    };
    return content[lang];
};
