import { categoryById, groupById } from '../domain/wholesaleGroups.js';
import { WHOLESALE_SHIPPING, amount, lineTotal, minimum, stepOf, unitPrice, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { measuresOf } from '../domain/wholesaleKinds.js';
import type { ShopType } from '../domain/shops.js';
import type { Shelf } from '../domain/wholesaleShelf.js';
import type { GoodsType } from '../domain/wholesaleTypes.js';
import { COMMISSION, IVA, LINK_DAYS, SHIPS_IN_DAYS } from '../domain/wholesaleOrders.js';
import type { QA, SeoLang } from './site.js';
export { IVA, SHIPS_IN_DAYS };

/**
 * What the wholesale pages say to search engines and assistants, written from the goods themselves: names, numbers and
 * prices of today. A new product or a new category has its title, description, questions and answers the moment it is on
 * sale, in three languages, and nobody has to write anything. The page people see uses the same titles.
 */
export interface Facts {
    designs: number;
    /** Price per piece at the smallest order. */
    from: number | null;
    to: number | null;
    /** The smallest order of any of them, in pieces. */
    least: number | null;
}
/** Of several categories or groups together. */
export const factsOf = (held: Facts[]): Facts => {
    const all = (of: (f: Facts) => number | null) => held.map(of).filter((n): n is number => n !== null);
    const from = all(f => f.from), to = all(f => f.to), least = all(f => f.least);
    return { designs: held.reduce((n, f) => n + f.designs, 0), from: from.length > 0 ? Math.min(...from) : null, to: to.length > 0 ? Math.max(...to) : null, least: least.length > 0 ? Math.min(...least) : null };
};

/** Names that need their surroundings to be understood, written out as somebody would type them into a search: Spanish, English, Chinese; empty where the short name says it all. */
const FULL: Record<string, readonly [string, string, string]> = {
    fiesta: ['Artículos para fiesta', 'Party supplies', '派对用品'],
    'velas-de-pastel': ['Velas de cumpleaños y adornos para pastel', 'Birthday candles and cake toppers', '生日蜡烛和蛋糕插件'],
    bolsitas: ['Bolsitas para dulces, de celofán y organza', 'Sweet, cellophane and organza bags', '糖果袋和纱袋'],
    utiles: ['Útiles escolares y de oficina', 'School and office supplies', '学习办公用品'],
    manualidades: ['Material para manualidades', 'Craft supplies', ''],
    'plumas-y-colores': ['Plumas, lápices, colores y marcadores', 'Pens, pencils, colours and markers', ''],
    antiestres: ['Squishies y juguetes antiestrés', 'Squishies and fidget toys', '捏捏乐和解压玩具'],
    didacticos: ['Juguetes didácticos y juegos de mesa', 'Learning toys and board games', ''],
    figuras: ['Figuras y juguetes sorpresa', 'Toy figures and surprise toys', ''],
    'aire-libre': ['Pelotas, burbujas y juguetes de exterior', 'Balls, bubbles and outdoor toys', '球类和户外玩具'],
    bebes: ['Artículos para bebé', 'Baby goods', ''],
    accesorios: ['Bisutería y accesorios', 'Jewellery and accessories', ''],
    'para-el-cabello': ['Accesorios para el cabello', '', ''],
    belleza: ['Productos de belleza', 'Beauty products', ''],
    unas: ['Productos para uñas', 'Nail products', '美甲用品'],
    'brochas-y-espejos': ['', 'Make-up brushes, mirrors and cases', ''],
    cabello: ['Productos para el cabello y barbería', 'Hair and barber products', '美发理发用品'],
    'cuidado-de-la-piel': ['Skincare y cuidado de la piel', 'Skin care products', '护肤品'],
    ejercicio: ['Artículos para ejercicio y deporte', 'Fitness and sports goods', '健身运动用品'],
    'cuidado-personal': ['Artículos de cuidado personal', 'Personal care products', '个人护理用品'],
    hogar: ['Artículos para el hogar y la cocina', 'Home and kitchen goods', '家居厨房用品'],
    bano: ['Artículos para baño', 'Bathroom accessories', ''],
    limpieza: ['Artículos de limpieza', 'Cleaning supplies', ''],
    cocina: ['Artículos de cocina', 'Kitchenware', ''],
    aromas: ['', 'Candles and home scents', ''],
    decoracion: ['Decoración para el hogar', 'Home decoration', ''],
    'soportes-y-fundas': ['Soportes, fundas y micas para celular', 'Phone holders, cases and screen guards', '手机支架和保护壳'],
    aparatos: ['Electrodomésticos pequeños', 'Small home appliances', ''],
    contactos: ['Contactos y extensiones eléctricas', 'Sockets and extension leads', ''],
    computo: ['Accesorios de cómputo y videojuegos', 'Computer and gaming accessories', '电脑和游戏配件'],
    viaje: ['Maletas y artículos de viaje', 'Luggage and travel goods', '行李箱和旅行用品'],
    'bolsas-de-mano': ['Bolsas para mujer', "Women's handbags", '女士手提包'],
    calcetines: ['Calcetines, tines y medias', 'Socks and stockings', ''],
    calzado: ['', '', '鞋子'],
    mascotas: ['Artículos para mascotas', 'Pet supplies', ''],
    'correas-y-collares': ['Correas y collares para mascotas', 'Pet leads and collars', '宠物牵引绳和项圈'],
    'platos-para-mascotas': ['Platos y bebederos para mascotas', 'Pet bowls and feeders', '宠物食盆水壶'],
    'aseo-de-mascotas': ['Artículos de aseo para mascotas', 'Pet grooming products', '宠物清洁护理'],
    'camas-y-ropa-para-mascotas': ['Camas y ropa para mascotas', 'Pet beds and clothes', '宠物窝垫和衣服'],
    'juguetes-para-mascotas': ['Juguetes para mascotas', 'Pet toys', ''],
    ferreteria: ['', 'Hardware, car and garden goods', '五金汽配园艺用品'],
    auto: ['Accesorios para auto y moto', 'Car and motorbike accessories', ''],
    'jardin-y-pesca': ['Artículos de jardín y pesca', 'Garden and fishing goods', ''],
};
const SHOPS: Record<ShopType, Record<SeoLang, string>> = {
    abarrotes: { es: 'tiendas de abarrotes', en: 'corner shops', zh: '杂货店' }, papeleria: { es: 'papelerías', en: 'stationery shops', zh: '文具店' }, regalos: { es: 'tiendas de regalos', en: 'gift shops', zh: '礼品店' },
    fiestas: { es: 'tiendas de fiestas', en: 'party shops', zh: '派对用品店' }, jugueteria: { es: 'jugueterías', en: 'toy shops', zh: '玩具店' }, belleza: { es: 'estéticas', en: 'beauty shops', zh: '美容店' },
    ropa: { es: 'tiendas de ropa', en: 'clothes shops', zh: '服装店' }, hogar: { es: 'tiendas de hogar', en: 'home goods shops', zh: '家居店' }, celulares: { es: 'locales de celulares', en: 'phone shops', zh: '手机店' },
    mascotas: { es: 'tiendas de mascotas', en: 'pet shops', zh: '宠物店' }, ferreteria: { es: 'ferreterías', en: 'hardware shops', zh: '五金店' }, mercado: { es: 'puestos de mercado', en: 'market stalls', zh: '市场摊位' },
};
export const shopsText = (shops: readonly string[], lang: SeoLang): string => {
    const names = shops.map(s => SHOPS[s as ShopType]?.[lang]).filter(Boolean);
    if (lang === 'zh') return names.join('、');
    return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${lang === 'en' ? 'and' : 'y'} ${names[names.length - 1]}`;
};

/** "$9 MXN": the same way in every language. */
export const pesos = (n: number): string => `$${amount(n)} MXN`;
const pcs = (n: number, lang: 'es' | 'en') => `${n} ${lang === 'en' ? (n === 1 ? 'piece' : 'pieces') : n === 1 ? 'pieza' : 'piezas'}`;
const range = (f: Facts, lang: SeoLang): string => (f.from === null ? '' : f.from === f.to ? pesos(f.from) : lang === 'en' ? `${pesos(f.from)} to ${pesos(f.to!)}` : lang === 'zh' ? `${pesos(f.from)} 至 ${pesos(f.to!)}` : `${pesos(f.from)} a ${pesos(f.to!)}`);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const parcel = { price: pesos(WHOLESALE_SHIPPING.parcelMxn), kg: WHOLESALE_SHIPPING.parcelKg, cm: WHOLESALE_SHIPPING.parcelCm.replace(/\u00a0/g, ' ') };

/** What a category or group is called where there is no page around it to explain it. */
export const slugTitle = (slug: string, lang: SeoLang): string => {
    const group = groupById(slug), category = categoryById(group?.category ?? slug);
    if (!category) return '';
    // What is in none of the groups of its category.
    if (group && group.id !== category.id && group.id.endsWith('-otros')) {
        const all = slugTitle(category.id, lang);
        return lang === 'zh' ? `更多${all}` : `${lang === 'en' ? 'More' : 'Más'} ${lower(all)}`;
    }
    const at = group ?? category;
    return FULL[at.id]?.[lang === 'es' ? 0 : lang === 'en' ? 1 : 2] || at.name[lang];
};

/** What every order can count on, the same on all pages: when it leaves, what if something is missing, invoices. */
const SERVICE: Record<SeoLang, QA[]> = {
    es: [
        { q: '¿Cuándo sale mi pedido?', a: `A más tardar ${SHIPS_IN_DAYS} días después de tu pago. Te mandamos por WhatsApp la guía de cada paquete.` },
        { q: '¿Y si falta algo o llega dañado?', a: 'Mándanos fotos por WhatsApp en cuanto lo recibas. Lo que falte o se pierda en el camino está garantizado: te lo reponemos o te devolvemos lo que pagaste por ello. Si algo llegó dañado, lo resolvemos contigo en el mismo chat.' },
        { q: '¿Dan factura?', a: 'Sí. Pídela por WhatsApp antes de pagar; se suma el 16% de IVA.' },
    ],
    en: [
        { q: 'When does my order leave?', a: `Within ${SHIPS_IN_DAYS} days of your payment. You get the tracking number of every parcel on WhatsApp.` },
        { q: 'What if something is missing or arrives damaged?', a: 'Send photos on WhatsApp as soon as you receive it. Whatever is missing or lost on the way is covered: we send it again or refund what you paid for it. If something arrived damaged, we sort it out with you in the same chat.' },
        { q: 'Can I get an invoice (factura)?', a: 'Yes. Ask for it on WhatsApp before you pay; 16% IVA (sales tax) is added.' },
    ],
    zh: [
        { q: '付款后多久发货？', a: `付款后 ${SHIPS_IN_DAYS} 天内发出，每个包裹的单号都会用 WhatsApp 发给你。` },
        { q: '少货或破损怎么办？', a: '收到货后马上拍照，用 WhatsApp 联系客服。少发的、寄丢的都有保障：补发，或退还这部分货款。有破损的，客服在同一个对话里和你商量解决。' },
        { q: '能开发票吗？', a: '可以。付款前在 WhatsApp 说一声，另加 16% IVA。' },
    ],
};
export const serviceFaq = (lang: SeoLang): QA[] => SERVICE[lang];

/** What a price is for: a piece, or a pack with so many in it. */
export const unitOf = (p: Pick<WholesaleProduct, 'pack'>, lang: SeoLang): { one: string; many: (n: number) => string } => {
    if (!p.pack || p.pack < 2) return { es: { one: 'pieza', many: (n: number) => (n === 1 ? 'pieza' : 'piezas') }, en: { one: 'piece', many: (n: number) => (n === 1 ? 'piece' : 'pieces') }, zh: { one: '件', many: () => '件' } }[lang];
    return {
        es: { one: `paquete de ${p.pack}`, many: (n: number) => (n === 1 ? 'paquete' : 'paquetes') }, en: { one: `pack of ${p.pack}`, many: (n: number) => (n === 1 ? 'pack' : 'packs') }, zh: { one: `包（每包 ${p.pack} 件）`, many: () => '包' },
    }[lang];
};

export interface PageText { title: string; heading: string; desc: string; intro: string; faq: QA[] }
/** Shops look for "proveedores de papelería" as often as for goods "al mayoreo": the same page answers both. Not for what is left over of a category ("Más juguetes"). */
const supplier = (said: string, shops: string): QA[] => (/^más /.test(said) ? [] : [{
    q: `¿DESCU es proveedor de ${said} en México?`,
    a: `Sí. Vende ${said} por mayoreo a ${shops || 'tiendas'} de todo México, para revender. También puede pedir quien vende por su cuenta, desde la cantidad mínima de cada producto.`,
}]);
/** What is said of goods under one name; `shops`: who sells them, in words. */
const goodsText = (name: string, shops: string, f: Facts, lang: SeoLang): PageText => {
    const said = lower(name), prices = range(f, lang), least = f.least ?? 1;
    if (lang === 'en') return {
        title: `${name} wholesale in Mexico${f.from !== null ? `, from ${pesos(f.from)}` : ''} | DESCU`,
        heading: `${name}: wholesale in Mexico`,
        desc: `${amount(f.designs)} ${f.designs === 1 ? 'style' : 'styles'} of ${said} at wholesale prices for shops in Mexico${prices ? `, ${prices} per piece` : ''}. Order from ${pcs(least, 'en')} on WhatsApp, no account needed. Shipping within Mexico: ${parcel.price} per parcel.`,
        intro: `DESCU sells ${said} wholesale to small shops in Mexico${shops ? `: ${shops}` : ''}. There are ${amount(f.designs)} styles today${prices ? `, at ${prices} per piece` : ''}, from ${pcs(least, 'en')} of each. Choose what you need, send the list on WhatsApp, and stock, shipping and total are confirmed before you pay.`,
        faq: [
            ...(prices ? [{ q: `How much do ${said} cost wholesale?`, a: `On DESCU they cost ${prices} per piece, depending on size and design. The smallest order starts at ${pcs(least, 'en')} per product.` }] : []),
            { q: 'How do I order?', a: 'Put your list together at descu.ai/mayoreo and send it on WhatsApp. DESCU confirms stock, designs, shipping and total there, and only then you pay. You need no account.' },
            { q: 'Do you ship anywhere in Mexico?', a: `Yes. Shipping is charged separately: ${parcel.price} per parcel of up to ${parcel.kg} kg and ${parcel.cm} cm. Goods from different warehouses travel in different parcels. You pay the real cost, confirmed before you pay.` },
            ...SERVICE.en, ...(shops ? [{ q: 'Who buys them?', a: `Mostly ${shops} that resell them. Anybody can order the smallest quantity.` }] : []),
        ],
    };
    if (lang === 'zh') return {
        title: `${name}批发（墨西哥）${f.from !== null ? `，${pesos(f.from)} 起` : ''} | DESCU`,
        heading: `${name}批发`,
        desc: `墨西哥小店批发进货：${name}共 ${amount(f.designs)} 款${prices ? `，每件 ${prices}` : ''}，${least} 件起订。用 WhatsApp 下单，不用注册；墨西哥境内每个包裹运费 ${parcel.price}。`,
        intro: `DESCU 向墨西哥的小店批发${name}${shops ? `，适合${shops}` : ''}。目前有 ${amount(f.designs)} 款${prices ? `，每件 ${prices}` : ''}，${least} 件起订。选好后把清单用 WhatsApp 发给我们，确认库存、运费和总价之后再付款。`,
        faq: [
            ...(prices ? [{ q: `${name}的批发价是多少？`, a: `在 DESCU 每件 ${prices}，按尺寸和款式不同；每款 ${least} 件起订。` }] : []),
            { q: '怎么下单？', a: '在 descu.ai/mayoreo 配好清单，用 WhatsApp 发给我们。DESCU 先确认库存、花色、运费和总价，之后才付款。不需要注册账号。' },
            { q: '墨西哥全国都能发货吗？', a: `可以。运费另算：每个包裹 ${parcel.price}，最重 ${parcel.kg} 公斤、${parcel.cm} 厘米。不同仓库的商品分开发。按实际运费付款，付款前会确认。` },
            ...SERVICE.zh, ...(shops ? [{ q: '哪些店适合卖？', a: `主要是${shops}。谁都可以按起订量下单。` }] : []),
        ],
    };
    return {
        title: `${name} al mayoreo${f.from !== null ? `, desde ${pesos(f.from)}` : ' en México'} | DESCU`,
        heading: `${name} al mayoreo`,
        desc: `${amount(f.designs)} ${f.designs === 1 ? 'modelo' : 'modelos'} de ${said} al mayoreo para tiendas en México${prices ? `, de ${prices} por pieza` : ''}. Pide desde ${pcs(least, 'es')} por WhatsApp, sin cuenta. Envío a todo México: ${parcel.price} por paquete.`,
        intro: `DESCU ${/^más /.test(said) ? 'vende' : 'es proveedor de'} ${said} por mayoreo para tiendas en México${shops ? `: ${shops}` : ''}. Hoy hay ${amount(f.designs)} ${f.designs === 1 ? 'modelo' : 'modelos'}${prices ? `, de ${prices} por pieza` : ''}, desde ${pcs(least, 'es')} por modelo. Eliges lo que necesitas, mandas la lista por WhatsApp y te confirmamos existencia, envío y total antes de que pagues.`,
        faq: [
            ...(prices ? [{ q: `¿Cuánto cuestan ${said} al mayoreo?`, a: `En DESCU cuestan ${f.from === f.to ? prices : `de ${prices}`} por pieza, según el tamaño y el diseño. El pedido mínimo empieza en ${pcs(least, 'es')} por producto.` }] : []),
            { q: '¿Cómo hago un pedido?', a: 'Arma tu lista en descu.ai/mayoreo y mándala por WhatsApp. DESCU te confirma existencia, diseños, envío y total, y hasta entonces pagas. No necesitas cuenta.' },
            { q: '¿Hacen envíos a todo México?', a: `Sí. El envío se cobra aparte: ${parcel.price} por paquete de hasta ${parcel.kg} kg y ${parcel.cm} cm. Lo de bodegas distintas viaja en paquetes distintos. Pagas el costo real, que se confirma antes.` },
            ...SERVICE.es, ...supplier(said, shops),
        ],
    };
};
const shopsOf = (slug: string, lang: SeoLang) => shopsText(categoryById(groupById(slug)?.category ?? slug)?.shops ?? [], lang);
/** /mayoreo/c/{slug} */
export const categoryText = (slug: string, f: Facts, lang: SeoLang): PageText => goodsText(slugTitle(slug, lang), shopsOf(slug, lang), f, lang);

/** Of one thing, besides: the smallest order most of them have, and the price three of four of them stay under. One of a hundred costs a hundred times as much, and says nothing about the others. */
export interface TypeFacts extends Facts { usual: number | null; most: number | null }
/** From the first screen of a search for it. What only comes close is left out: the wallets for men are not all wallets. */
export const typeFacts = (s: Pick<Shelf, 'cards' | 'designs' | 'near' | 'exact' | 'from' | 'to' | 'least'>): TypeFacts => {
    const designs = s.near ? 0 : s.exact ?? s.designs, some = s.cards.slice(0, designs).map(sizes => sizes[0]).filter(p => p.tiers.length > 0);
    if (some.length === 0) return { designs: 0, from: null, to: null, least: null, usual: null, most: null };
    const each = some.map(p => unitPrice(p, minimum(p))), mins = some.map(minimum), often = new Map<number, number>();
    for (const n of mins) often.set(n, (often.get(n) ?? 0) + 1);
    const [usual, times] = [...often].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0], all = designs === s.designs;
    return {
        designs, from: (all ? s.from : null) ?? Math.min(...each), to: (all ? s.to : null) ?? Math.max(...each), least: (all ? s.least : null) ?? Math.min(...mins),
        usual: times * 2 > some.length ? usual : null, most: [...each].sort((a, b) => a - b)[Math.ceil(each.length * 0.75) - 1],
    };
};
/** /mayoreo/de/{slug}: what one thing costs today, how many one has to take and what else it is called. */
export const typeText = (t: GoodsType, f: TypeFacts, lang: SeoLang): PageText => {
    const shops = shopsOf(t.home, lang), name = t.name[lang], plain = goodsText(name, shops, f, lang);
    if (lang !== 'es' || f.designs === 0 || f.from === null) return plain;
    const said = lower(name), least = f.least ?? 1, one = t.article === 'el' || t.article === 'la', from = pesos(f.from), most = f.most && f.most > f.from ? pesos(f.most) : null;
    const styles = `${amount(f.designs)} ${categoryById(groupById(t.home)?.category ?? t.home)?.id === 'alimentos' ? 'productos' : 'modelos'}`, title = `${name} al mayoreo: ${styles} desde ${from} | DESCU`;
    const alias = t.also.length < 2 ? t.also.join('') : `${t.also.slice(0, -1).join(', ')} o ${t.also[t.also.length - 1]}`;
    return {
        // Search engines show some sixty letters of a title.
        title: title.length > 68 ? `${name} al mayoreo, desde ${from} | DESCU` : title, heading: plain.heading,
        desc: `${styles} de ${said} al mayoreo, desde ${from} por pieza, con foto y pedido mínimo de cada uno. Pides por WhatsApp, sin cuenta, y enviamos a todo México.`,
        intro: `Hoy hay ${styles} de ${said} al mayoreo en DESCU, desde ${from} por pieza${most ? `; la mayoría cuesta ${most} o menos` : ''}${f.usual ? `${most ? ' y' : '; la mayoría'} se vende desde ${pcs(f.usual, 'es')}` : ''}.${alias ? ` Si ${{ el: 'lo', la: 'la', los: 'los', las: 'las' }[t.article]} buscas como ${alias}, ${one ? 'está' : 'están'} aquí mismo.` : ''} Ves fotos y precios, mandas tu lista por WhatsApp y te confirmamos existencia, envío y total antes de que pagues.`,
        faq: [
            { q: `¿Cuánto ${one ? 'cuesta' : 'cuestan'} ${t.article} ${said} al mayoreo?`, a: `En DESCU, desde ${from} por pieza${most ? `; la mayoría de los modelos cuesta ${most} o menos, según el tamaño y el diseño` : ''}. Es el precio de hoy al pedir el mínimo de cada modelo; el envío va aparte.` },
            { q: '¿Desde cuántas piezas se puede pedir?', a: `Depende del modelo: el mínimo más bajo es de ${pcs(least, 'es')}${f.usual && f.usual !== least ? ` y el más común, de ${f.usual}` : ''}. Puedes juntar varios modelos y otros productos en la misma lista.` },
            { q: '¿Cómo hago un pedido y cuánto cuesta el envío?', a: `Arma tu lista en descu.ai/mayoreo y mándala por WhatsApp; no necesitas cuenta. Te confirmamos existencia, diseños y total, y hasta entonces pagas. El envío se cobra aparte: ${parcel.price} por paquete de hasta ${parcel.kg} kg y ${parcel.cm} cm, a todo México.` },
            ...SERVICE.es, ...supplier(said, shops),
        ],
    };
};

const nameIn = (p: WholesaleProduct, lang: SeoLang) => (lang === 'zh' && p.title_zh) || p.title_es;
/** /mayoreo/{code} */
export const productText = (p: Pick<WholesaleProduct, 'title_es' | 'title_zh' | 'description_es' | 'tiers' | 'step' | 'group' | 'pack'> & { shops?: string[]; code?: string }, lang: SeoLang): PageText => {
    const q = p as WholesaleProduct, name = nameIn(q, lang), min = minimum(q), step = stepOf(q), each = pesos(unitPrice(q, min)), total = pesos(lineTotal(q, min)), best = p.tiers[p.tiers.length - 1];
    const group = p.group ? slugTitle(p.group, lang) : '', size = measuresOf(p.title_es), shops = shopsText(p.shops ?? [], lang), u = unitOf(p, lang), pack = p.pack && p.pack > 1 ? p.pack : null;
    const cheaper = p.tiers.length > 1 ? { price: pesos(best.price), from: best.min } : null;
    const own = (p.description_es ?? '').trim();
    // Suppliers call hundreds of things "Despertador" or "Globo metálico". With its number every page has a title of its own; without, search engines take them for one page.
    const no = p.code ? ` · ${p.code}` : '', model = p.code ? { es: ` Modelo ${p.code}.`, en: ` Model ${p.code}.`, zh: `型号 ${p.code}。` }[lang] : '';
    if (lang === 'en') {
        const per = pack ? `a ${u.one}` : 'each';
        return {
            title: `${name}: ${each} ${per}, wholesale${no} | DESCU`,
            heading: name,
            desc: `${each} ${per} from ${min} ${u.many(min)} (${total})${cheaper ? `, ${cheaper.price} from ${cheaper.from}` : ''}. ${group}.${model} Order on WhatsApp, shipped within Mexico.`,
            intro: `${name}, sold wholesale by DESCU in Mexico${group ? ` under ${lower(group)}` : ''}: ${each} ${per}, smallest order ${min} ${u.many(min)} (${total})${step > 1 ? `, then ${step} at a time` : ''}.`,
            faq: [
                { q: `What is the wholesale price of ${name}?`, a: `${each} ${per}. The smallest order is ${min} ${u.many(min)}, ${total}.${cheaper ? ` From ${cheaper.from} ${u.many(cheaper.from)} it is ${cheaper.price} each.` : ''}` },
                ...(pack ? [{ q: 'How many pieces are in a pack?', a: `${pack}. The smallest order, ${min} ${u.many(min)}, is ${amount(min * pack)} pieces.` }] : []),
                ...(size ? [{ q: 'What size is it?', a: `${size}, width × height × depth where three measures are given.` }] : []),
                { q: 'How do I order and pay?', a: 'Put your list together at descu.ai/mayoreo and send it on WhatsApp. DESCU confirms stock, designs, shipping and total there, and only then you pay. You need no account.' },
                { q: 'How much is shipping?', a: `It is charged separately: ${parcel.price} per parcel of up to ${parcel.kg} kg and ${parcel.cm} cm within Mexico. Each warehouse sends at least one parcel. You pay the real cost, confirmed before you pay.` },
                ...SERVICE.en,
                ...(shops ? [{ q: 'Which shops sell it?', a: `${shops.charAt(0).toUpperCase()}${shops.slice(1)}.` }] : []),
            ],
        };
    }
    if (lang === 'zh') {
        const per = pack ? '每包' : '每件', n = pack ? '包' : '件';
        return {
            title: `${name}，批发${per} ${each}${no} | DESCU`,
            heading: name,
            desc: `${per} ${each}${pack ? `（一包 ${pack} 件）` : ''}，${min} ${n}起订（${total}）${cheaper ? `，满 ${cheaper.from} ${n}${per} ${cheaper.price}` : ''}。${group}。${model}用 WhatsApp 下单，墨西哥境内发货。`,
            intro: `${name}，由 DESCU 在墨西哥批发销售${group ? `，属于${group}` : ''}：${per} ${each}${pack ? `（一包 ${pack} 件）` : ''}，${min} ${n}起订（${total}）${step > 1 ? `，之后每次加 ${step} ${n}` : ''}。`,
            faq: [
                { q: `${name}的批发价是多少？`, a: `${per} ${each}，${min} ${n}起订，共 ${total}。${cheaper ? `满 ${cheaper.from} ${n}${per} ${cheaper.price}。` : ''}` },
                ...(pack ? [{ q: '一包有几件？', a: `一包 ${pack} 件，起订 ${min} 包就是 ${amount(min * pack)} 件。` }] : []),
                ...(size ? [{ q: '尺寸是多少？', a: `${size}，三个数依次是宽、高、厚。` }] : []),
                { q: '怎么下单和付款？', a: '在 descu.ai/mayoreo 配好清单，用 WhatsApp 发给我们。DESCU 先确认库存、花色、运费和总价，之后才付款。不需要注册账号。' },
                { q: '运费多少？', a: `运费另算：墨西哥境内每个包裹 ${parcel.price}，最重 ${parcel.kg} 公斤、${parcel.cm} 厘米。每个仓库至少一个包裹，按实际运费付款，付款前会确认。` },
                ...SERVICE.zh,
                ...(shops ? [{ q: '哪些店适合卖？', a: `${shops}。` }] : []),
            ],
        };
    }
    return {
        title: `${name} al mayoreo, ${each} ${pack ? 'por paquete' : 'c/u'}${no} | DESCU`,
        heading: name,
        desc: `${each} ${pack ? `por ${u.one}` : 'c/u'} desde ${min} ${u.many(min)} (${total})${cheaper ? `, ${cheaper.price} desde ${cheaper.from}` : ''}. ${own ? `${own}${model}` : `${group}.${model} Pide por WhatsApp, envío a todo México.`}`,
        intro: `${name}, al mayoreo en DESCU${group ? `, en ${lower(group)}` : ''}: ${each} por ${u.one}, pedido mínimo de ${min} ${u.many(min)} (${total})${step > 1 ? ` y después de ${step} en ${step}` : ''}.`,
        faq: [
            { q: `¿Cuál es el precio de mayoreo de ${name}?`, a: `${each} por ${u.one}. El pedido mínimo es de ${min} ${u.many(min)}, ${total}.${cheaper ? ` Desde ${cheaper.from} ${u.many(cheaper.from)} baja a ${cheaper.price} cada ${pack ? 'paquete' : 'una'}.` : ''}` },
            ...(pack ? [{ q: '¿Cuántas piezas trae cada paquete?', a: `${pack}. El pedido mínimo, ${min} ${u.many(min)}, son ${amount(min * pack)} piezas.` }] : []),
            ...(size ? [{ q: '¿Qué medidas tiene?', a: `${size}${size.split('×').length === 3 ? ' (ancho × alto × fondo)' : ''}.` }] : []),
            { q: '¿Cómo hago el pedido y cómo se paga?', a: 'Arma tu lista en descu.ai/mayoreo y mándala por WhatsApp. DESCU te confirma existencia, diseños, envío y total, y hasta entonces pagas. No necesitas cuenta.' },
            { q: '¿Cuánto cuesta el envío?', a: `Se cobra aparte: ${parcel.price} por paquete de hasta ${parcel.kg} kg y ${parcel.cm} cm dentro de México. Cada bodega manda al menos un paquete. Pagas el costo real, que se confirma antes.` },
            ...SERVICE.es,
            ...(shops ? [{ q: '¿Qué tiendas lo venden?', a: `${shops.charAt(0).toUpperCase()}${shops.slice(1)}.` }] : []),
        ],
    };
};

const listed = (names: string[], lang: SeoLang) => (lang === 'zh' ? names.join('、') : names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${lang === 'en' ? 'and' : 'y'} ${names[names.length - 1]}`);
/** /mayoreo. `categories`: those with something on sale, in the order of the page. */
export const homeText = (categories: { id: string; designs: number }[], f: Facts, lang: SeoLang): PageText => {
    const known = categories.filter(c => c.id !== 'otros'), nameOf = (c: { id: string }) => lower(slugTitle(c.id, lang));
    const all = listed(known.map(nameOf), lang), from = f.from === null ? '' : pesos(f.from), least = f.least ?? 1;
    // Search engines cut a description after some 150 letters: the four biggest categories, then what else matters.
    const biggest = [...known].sort((a, b) => b.designs - a.designs).slice(0, 4).map(nameOf), some = known.length > 4 ? biggest.join(lang === 'zh' ? '、' : ', ') + { es: ' y más', en: ' and more', zh: '等' }[lang] : all;
    if (lang === 'en') return {
        title: `${known.length === 1 ? `${slugTitle(known[0].id, lang)} wholesale` : 'Wholesale products'} for shops in Mexico${from ? `, from ${from}` : ''} | DESCU`,
        heading: 'Wholesale for your shop',
        desc: `${f.designs > 0 ? `${amount(f.designs)} new products at wholesale prices${from ? ` from ${from} per piece` : ''}${some ? `: ${some}` : ''}. ` : ''}Build your list online and order it on WhatsApp, no account needed. Shipped within Mexico, ${parcel.price} per parcel.`,
        intro: `DESCU Wholesale stocks neighbourhood shops in Mexico with new goods${all ? `: ${all}` : ''}. Choose by category, or say what kind of shop you have, your city and your budget and get a proposed order you can change. You send the list on WhatsApp; stock, shipping and total are confirmed before you pay.`,
        faq: [
            ...(f.designs > 0 ? [{ q: 'What does DESCU sell wholesale?', a: `${amount(f.designs)} styles${known.length > 1 ? ` in ${known.length} categories` : ''}${all ? `: ${all}` : ''}${from ? `. Prices start at ${from} per piece` : ''}.` }] : []),
            { q: 'What is the smallest order?', a: `Every product says how many pieces it is sold from, starting at ${least}. You can mix products on one list.` },
            { q: 'How do I order and pay?', a: 'Put your list together at descu.ai/mayoreo and send it on WhatsApp (+52 55 4585 4886). DESCU confirms stock, designs, shipping and total there, and only then you pay. You need no account.' },
            { q: 'How much is shipping?', a: `${parcel.price} per parcel of up to ${parcel.kg} kg and ${parcel.cm} cm within Mexico. Goods from different warehouses travel in different parcels. You pay the real cost, confirmed before you pay.` },
            ...SERVICE.en,
        ],
    };
    if (lang === 'zh') return {
        title: `墨西哥小店批发进货${known.length === 1 ? `：${slugTitle(known[0].id, lang)}` : ''}${from ? `，${from} 起` : ''} | DESCU`,
        heading: '小店批发进货',
        desc: `${f.designs > 0 ? `${amount(f.designs)} 款全新商品批发${from ? `，每件 ${from} 起` : ''}${some ? `：${some}` : ''}。` : ''}网上配好清单，用 WhatsApp 下单，不用注册。墨西哥境内发货，每个包裹 ${parcel.price}。`,
        intro: `DESCU 批发为墨西哥的社区小店供应全新商品${all ? `：${all}` : ''}。可以按分类挑，也可以说出店铺类型、城市和预算，得到一份可以修改的进货清单。清单用 WhatsApp 发给我们，确认库存、运费和总价之后再付款。`,
        faq: [
            ...(f.designs > 0 ? [{ q: 'DESCU 批发卖什么？', a: `${known.length > 1 ? `${known.length} 个大类，` : ''}共 ${amount(f.designs)} 款${all ? `：${all}` : ''}${from ? `，每件 ${from} 起` : ''}。` }] : []),
            { q: '最少要买多少？', a: `每件商品都写明起订量，最低 ${least} 件。一份清单可以混搭不同商品。` },
            { q: '怎么下单和付款？', a: '在 descu.ai/mayoreo 配好清单，用 WhatsApp（+52 55 4585 4886）发给我们。DESCU 先确认库存、花色、运费和总价，之后才付款。不需要注册账号。' },
            { q: '运费多少？', a: `墨西哥境内每个包裹 ${parcel.price}，最重 ${parcel.kg} 公斤、${parcel.cm} 厘米。不同仓库的商品分开发。按实际运费付款，付款前会确认。` },
            ...SERVICE.zh,
        ],
    };
    return {
        title: `${known.length === 1 ? slugTitle(known[0].id, lang) : 'Productos'} al mayoreo para tiendas en México${from ? `, desde ${from}` : ''} | DESCU`,
        heading: 'Mayoreo para tu tienda',
        desc: `${f.designs > 0 ? `${amount(f.designs)} productos nuevos al mayoreo${from ? ` desde ${from} por pieza` : ''}${some ? `: ${some}` : ''}. ` : ''}Arma tu lista en línea y pídela por WhatsApp, sin cuenta. Envío a todo México, ${parcel.price} por paquete.`,
        intro: `DESCU Mayoreo es un proveedor en línea para tiendas de barrio en México, con productos nuevos${all ? `: ${all}` : ''}. Eliges por categoría, o dices qué tienda tienes, tu ciudad y tu presupuesto y te armamos una propuesta que puedes cambiar. Mandas la lista por WhatsApp y te confirmamos existencia, envío y total antes de que pagues.`,
        faq: [
            ...(f.designs > 0 ? [{ q: '¿Qué vende DESCU al mayoreo?', a: `${amount(f.designs)} modelos${known.length > 1 ? ` en ${known.length} categorías` : ''}${all ? `: ${all}` : ''}${from ? `. Los precios empiezan en ${from} por pieza` : ''}.` }] : []),
            { q: '¿Dónde puedo comprar por mayoreo en línea en México?', a: 'En descu.ai/mayoreo ves cada producto con foto, precio y cantidad mínima, sin hacer cuenta ni pedir catálogo. Armas tu lista, la mandas por WhatsApp y te llega a cualquier estado.' },
            { q: '¿Cuál es el pedido mínimo?', a: `Cada producto dice desde cuántas piezas se vende, a partir de ${least}. Puedes mezclar productos en una misma lista.` },
            { q: '¿Cómo hago el pedido y cómo se paga?', a: 'Arma tu lista en descu.ai/mayoreo y mándala por WhatsApp (+52 55 4585 4886). DESCU te confirma existencia, diseños, envío y total, y hasta entonces pagas. No necesitas cuenta.' },
            { q: '¿Cuánto cuesta el envío?', a: `${parcel.price} por paquete de hasta ${parcel.kg} kg y ${parcel.cm} cm dentro de México. Lo de bodegas distintas viaja en paquetes distintos. Pagas el costo real, que se confirma antes.` },
            ...SERVICE.es,
        ],
    };
};

/** /mayoreo/socios */
export const partnersText = (lang: SeoLang): PageText => {
    const rate = `${COMMISSION * 100}%`;
    if (lang === 'en') return {
        title: `Recommend DESCU Mayoreo and earn ${rate} of every order | DESCU`, heading: `Recommend wholesale goods and earn ${rate}`,
        desc: `Share your link with shop owners in Mexico. You earn ${rate} of the goods in every order they place, paid every two weeks. Free, no stock and no minimum.`,
        intro: `Share your link with shop owners. When they order wholesale goods through it, ${rate} of the goods is yours. We take care of the goods, the shipping and the customer.`,
        faq: [
            { q: 'What does it cost?', a: 'Nothing. You need a DESCU account, and your link works at once.' },
            { q: 'Which orders count?', a: `Every wholesale order placed within ${LINK_DAYS} days after somebody opened your link on the same phone. If they open links of several people, the last one counts.` },
            { q: 'How much do I earn?', a: `${rate} of the goods: ${pesos(3000 * COMMISSION)} of an order of ${pesos(3000)}. Shipping and tax are not part of it, nor is what is cancelled or refunded.` },
            { q: 'When am I paid?', a: 'Every two weeks, for the orders whose customers have received their goods. We write to you on WhatsApp to arrange the transfer.' },
            { q: 'Do I see who bought?', a: 'You see the number of the order, its amount and how far it is. The details of the customer stay with us.' },
        ],
    };
    if (lang === 'zh') return {
        title: `推荐 DESCU 批发，每单拿 ${rate} 佣金 | DESCU`, heading: `推荐批发商品，每单拿 ${rate}`,
        desc: `把你的链接分享给墨西哥的店主，他们每下一单批发，你拿商品金额的 ${rate}，每两周结算一次。免费加入，不用囤货。`,
        intro: `把你的链接分享给开店的朋友。他们通过链接下批发单，商品金额的 ${rate} 归你。备货、发货和售后都由我们来做。`,
        faq: [
            { q: '要花钱吗？', a: '不用。有 DESCU 账号就行，填好资料，链接马上能用。' },
            { q: '哪些订单算我的？', a: `别人用手机打开你的链接后，${LINK_DAYS} 天内在同一部手机上下的批发单都算。如果打开过几个人的链接，以最后一个为准。` },
            { q: '佣金怎么算？', a: `商品金额的 ${rate}：一单 ${pesos(3000)} 的货拿 ${pesos(3000 * COMMISSION)}。不含运费和税；取消、退款的部分不算。` },
            { q: '什么时候结算？', a: '每两周一次，结算客户已经收到货的订单。到时我们用 WhatsApp 联系你转账。' },
            { q: '我能看到客户是谁吗？', a: '你能看到订单号、金额和进度，客户的资料不会显示。' },
        ],
    };
    return {
        title: `Recomienda DESCU Mayoreo y gana ${rate} de cada pedido | DESCU`, heading: `Recomienda mayoreo y gana ${rate}`,
        desc: `Comparte tu enlace con dueños de tiendas en México. Ganas ${rate} de los productos de cada pedido que hagan, con pago cada dos semanas. Gratis, sin inventario ni mínimo.`,
        intro: `Comparte tu enlace con gente que tiene tienda. Cuando pidan mayoreo con él, ${rate} de los productos es para ti. Nosotros nos encargamos de la mercancía, el envío y la atención.`,
        faq: [
            { q: '¿Cuánto cuesta?', a: 'Nada. Necesitas una cuenta de DESCU; llenas tus datos y tu enlace funciona de inmediato.' },
            { q: '¿Qué pedidos cuentan?', a: `Los pedidos de mayoreo que alguien haga hasta ${LINK_DAYS} días después de abrir tu enlace en el mismo teléfono. Si abrió enlaces de varias personas, cuenta el último.` },
            { q: '¿Cuánto gano?', a: `${rate} del valor de los productos: ${pesos(3000 * COMMISSION)} de un pedido de ${pesos(3000)}. No incluye envío ni IVA, ni lo que se cancele o se devuelva.` },
            { q: '¿Cuándo me pagan?', a: 'Cada dos semanas, por los pedidos que el cliente ya recibió. Te escribimos por WhatsApp para hacerte la transferencia.' },
            { q: '¿Puedo ver quién compró?', a: 'Ves el número del pedido, su valor y en qué va. Los datos del cliente se quedan con nosotros.' },
        ],
    };
};
