import { categoryById, groupById } from '../domain/wholesaleGroups.js';
import { WHOLESALE_SHIPPING, amount, lineTotal, minimum, stepOf, unitPrice, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { measuresOf } from '../domain/wholesaleKinds.js';
import type { ShopType } from '../domain/shops.js';
import type { QA, SeoLang } from './site.js';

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
export const factsOf = (products: WholesaleProduct[], designs = products.length): Facts => {
    const there = products.filter(p => p.tiers.length > 0);
    if (there.length === 0) return { designs, from: null, to: null, least: null };
    const prices = there.map(p => unitPrice(p, minimum(p)));
    return { designs, from: prices.reduce((a, b) => Math.min(a, b)), to: prices.reduce((a, b) => Math.max(a, b)), least: there.reduce((a, p) => Math.min(a, minimum(p)), Infinity) };
};

/** Names that need their surroundings to be understood, written out as somebody would type them into a search: Spanish, English, Chinese; empty where the short name says it all. */
const FULL: Record<string, readonly [string, string, string]> = {
    fiesta: ['Artículos para fiesta', 'Party supplies', '派对用品'],
    utiles: ['Útiles escolares y de oficina', 'School and office supplies', '学习办公用品'],
    manualidades: ['Material para manualidades', 'Craft supplies', ''],
    antiestres: ['Juguetes antiestrés', '', ''],
    didacticos: ['Juguetes didácticos y juegos de mesa', 'Learning toys and board games', ''],
    figuras: ['Figuras y juguetes sorpresa', 'Toy figures and surprise toys', ''],
    'aire-libre': ['Pelotas, burbujas y juguetes de exterior', 'Balls, bubbles and outdoor toys', '球类和户外玩具'],
    'para-el-cabello': ['Accesorios para el cabello', '', ''],
    belleza: ['Productos de belleza', 'Beauty products', ''],
    unas: ['Productos para uñas', 'Nail products', '美甲用品'],
    'brochas-y-espejos': ['', 'Make-up brushes, mirrors and cases', ''],
    cabello: ['Productos para el cabello y barbería', 'Hair and barber products', '美发理发用品'],
    'cuidado-de-la-piel': ['Productos para el cuidado de la piel', 'Skin care products', '护肤品'],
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

export interface PageText { title: string; heading: string; desc: string; intro: string; faq: QA[] }
/** /mayoreo/c/{slug} */
export const categoryText = (slug: string, f: Facts, lang: SeoLang): PageText => {
    const name = slugTitle(slug, lang), said = lower(name), prices = range(f, lang), least = f.least ?? 1;
    const shops = shopsText(categoryById(groupById(slug)?.category ?? slug)?.shops ?? [], lang);
    if (lang === 'en') return {
        title: `${name} wholesale in Mexico${f.from !== null ? `, from ${pesos(f.from)}` : ''} | DESCU`,
        heading: `${name}: wholesale in Mexico`,
        desc: `${amount(f.designs)} ${f.designs === 1 ? 'style' : 'styles'} of ${said} at wholesale prices for shops in Mexico${prices ? `, ${prices} per piece` : ''}. Order from ${least} pieces on WhatsApp, no account needed. Shipping within Mexico: ${parcel.price} per parcel.`,
        intro: `DESCU sells ${said} wholesale to small shops in Mexico${shops ? `: ${shops}` : ''}. There are ${amount(f.designs)} styles today${prices ? `, at ${prices} per piece` : ''}, in packs from ${least} pieces. Choose what you need, send the list on WhatsApp, and stock, shipping and total are confirmed before you pay.`,
        faq: [
            ...(prices ? [{ q: `How much do ${said} cost wholesale?`, a: `On DESCU they cost ${prices} per piece, depending on size and design. The smallest order starts at ${least} pieces per product.` }] : []),
            { q: 'How do I order?', a: 'Put your list together at descu.ai/mayoreo and send it on WhatsApp. DESCU confirms stock, designs, shipping and total there, and only then you pay. You need no account.' },
            { q: 'Do you ship anywhere in Mexico?', a: `Yes. Shipping is charged separately: ${parcel.price} per parcel of up to ${parcel.kg} kg and ${parcel.cm} cm. Goods from different warehouses travel in different parcels. You pay the real cost, confirmed before you pay.` },
            ...(shops ? [{ q: 'Who buys them?', a: `Mostly ${shops} that resell them. Anybody can order the smallest quantity.` }] : []),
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
            ...(shops ? [{ q: '哪些店适合卖？', a: `主要是${shops}。谁都可以按起订量下单。` }] : []),
        ],
    };
    return {
        title: `${name} al mayoreo${f.from !== null ? `, desde ${pesos(f.from)}` : ' en México'} | DESCU`,
        heading: `${name} al mayoreo`,
        desc: `${amount(f.designs)} ${f.designs === 1 ? 'modelo' : 'modelos'} de ${said} al mayoreo para tiendas en México${prices ? `, de ${prices} por pieza` : ''}. Pide desde ${least} piezas por WhatsApp, sin cuenta. Envío a todo México: ${parcel.price} por paquete.`,
        intro: `DESCU vende ${said} por mayoreo a tiendas de barrio en México${shops ? `: ${shops}` : ''}. Hoy hay ${amount(f.designs)} ${f.designs === 1 ? 'modelo' : 'modelos'}${prices ? `, de ${prices} por pieza` : ''}, en paquetes desde ${least} piezas. Eliges lo que necesitas, mandas la lista por WhatsApp y te confirmamos existencia, envío y total antes de que pagues.`,
        faq: [
            ...(prices ? [{ q: `¿Cuánto cuestan ${said} al mayoreo?`, a: `En DESCU cuestan ${f.from === f.to ? prices : `de ${prices}`} por pieza, según el tamaño y el diseño. El pedido mínimo empieza en ${least} piezas por producto.` }] : []),
            { q: '¿Cómo hago un pedido?', a: 'Arma tu lista en descu.ai/mayoreo y mándala por WhatsApp. DESCU te confirma existencia, diseños, envío y total, y hasta entonces pagas. No necesitas cuenta.' },
            { q: '¿Hacen envíos a todo México?', a: `Sí. El envío se cobra aparte: ${parcel.price} por paquete de hasta ${parcel.kg} kg y ${parcel.cm} cm. Lo de bodegas distintas viaja en paquetes distintos. Pagas el costo real, que se confirma antes.` },
            ...(shops ? [{ q: '¿Qué tiendas los compran?', a: `Sobre todo ${shops}, para revender. Cualquiera puede pedir la cantidad mínima.` }] : []),
        ],
    };
};

const nameIn = (p: WholesaleProduct, lang: SeoLang) => (lang === 'zh' && p.title_zh) || p.title_es;
/** /mayoreo/{code} */
export const productText = (p: WholesaleProduct, lang: SeoLang): PageText => {
    const name = nameIn(p, lang), min = minimum(p), step = stepOf(p), each = pesos(unitPrice(p, min)), total = pesos(lineTotal(p, min)), best = p.tiers[p.tiers.length - 1];
    const group = p.group ? slugTitle(p.group, lang) : '', size = measuresOf(p.title_es), shops = shopsText(p.shops, lang);
    const cheaper = p.tiers.length > 1 ? { price: pesos(best.price), from: best.min } : null;
    const own = (p.description_es ?? '').trim();
    if (lang === 'en') return {
        title: `${name}: ${each} each, wholesale | DESCU`,
        heading: name,
        desc: `${each} each from ${min} pieces (${total})${cheaper ? `, ${cheaper.price} from ${cheaper.from}` : ''}. ${group}. Order on WhatsApp, shipped within Mexico.`,
        intro: `${name}, sold wholesale by DESCU in Mexico${group ? ` under ${lower(group)}` : ''}: ${each} each, smallest order ${min} pieces (${total})${step > 1 ? `, then ${step} at a time` : ''}.`,
        faq: [
            { q: `What is the wholesale price of ${name}?`, a: `${each} each. The smallest order is ${min} pieces, ${total}.${cheaper ? ` From ${cheaper.from} pieces it is ${cheaper.price} each.` : ''}` },
            ...(size ? [{ q: 'What size is it?', a: `${size}, width × height × depth where three measures are given.` }] : []),
            { q: 'How do I order and pay?', a: 'Put your list together at descu.ai/mayoreo and send it on WhatsApp. DESCU confirms stock, designs, shipping and total there, and only then you pay. You need no account.' },
            { q: 'How much is shipping?', a: `It is charged separately: ${parcel.price} per parcel of up to ${parcel.kg} kg and ${parcel.cm} cm within Mexico. Each warehouse sends at least one parcel. You pay the real cost, confirmed before you pay.` },
            ...(shops ? [{ q: 'Which shops sell it?', a: `${shops.charAt(0).toUpperCase()}${shops.slice(1)}.` }] : []),
        ],
    };
    if (lang === 'zh') return {
        title: `${name}，批发每件 ${each} | DESCU`,
        heading: name,
        desc: `每件 ${each}，${min} 件起订（${total}）${cheaper ? `，满 ${cheaper.from} 件每件 ${cheaper.price}` : ''}。${group}。用 WhatsApp 下单，墨西哥境内发货。`,
        intro: `${name}，由 DESCU 在墨西哥批发销售${group ? `，属于${group}` : ''}：每件 ${each}，${min} 件起订（${total}）${step > 1 ? `，之后每次加 ${step} 件` : ''}。`,
        faq: [
            { q: `${name}的批发价是多少？`, a: `每件 ${each}，${min} 件起订，共 ${total}。${cheaper ? `满 ${cheaper.from} 件每件 ${cheaper.price}。` : ''}` },
            ...(size ? [{ q: '尺寸是多少？', a: `${size}，三个数依次是宽、高、厚。` }] : []),
            { q: '怎么下单和付款？', a: '在 descu.ai/mayoreo 配好清单，用 WhatsApp 发给我们。DESCU 先确认库存、花色、运费和总价，之后才付款。不需要注册账号。' },
            { q: '运费多少？', a: `运费另算：墨西哥境内每个包裹 ${parcel.price}，最重 ${parcel.kg} 公斤、${parcel.cm} 厘米。每个仓库至少一个包裹，按实际运费付款，付款前会确认。` },
            ...(shops ? [{ q: '哪些店适合卖？', a: `${shops}。` }] : []),
        ],
    };
    return {
        title: `${name} al mayoreo, ${each} c/u | DESCU`,
        heading: name,
        desc: `${each} c/u desde ${min} piezas (${total})${cheaper ? `, ${cheaper.price} desde ${cheaper.from}` : ''}. ${own || `${group}. Pide por WhatsApp, envío a todo México.`}`,
        intro: `${name}, al mayoreo en DESCU${group ? `, en ${lower(group)}` : ''}: ${each} por pieza, pedido mínimo de ${min} piezas (${total})${step > 1 ? ` y después de ${step} en ${step}` : ''}.`,
        faq: [
            { q: `¿Cuál es el precio de mayoreo de ${name}?`, a: `${each} por pieza. El pedido mínimo es de ${min} piezas, ${total}.${cheaper ? ` Desde ${cheaper.from} piezas baja a ${cheaper.price} cada una.` : ''}` },
            ...(size ? [{ q: '¿Qué medidas tiene?', a: `${size}${size.split('×').length === 3 ? ' (ancho × alto × fondo)' : ''}.` }] : []),
            { q: '¿Cómo hago el pedido y cómo se paga?', a: 'Arma tu lista en descu.ai/mayoreo y mándala por WhatsApp. DESCU te confirma existencia, diseños, envío y total, y hasta entonces pagas. No necesitas cuenta.' },
            { q: '¿Cuánto cuesta el envío?', a: `Se cobra aparte: ${parcel.price} por paquete de hasta ${parcel.kg} kg y ${parcel.cm} cm dentro de México. Cada bodega manda al menos un paquete. Pagas el costo real, que se confirma antes.` },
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
        ],
    };
    return {
        title: `${known.length === 1 ? slugTitle(known[0].id, lang) : 'Productos'} al mayoreo para tiendas en México${from ? `, desde ${from}` : ''} | DESCU`,
        heading: 'Mayoreo para tu tienda',
        desc: `${f.designs > 0 ? `${amount(f.designs)} productos nuevos al mayoreo${from ? ` desde ${from} por pieza` : ''}${some ? `: ${some}` : ''}. ` : ''}Arma tu lista en línea y pídela por WhatsApp, sin cuenta. Envío a todo México, ${parcel.price} por paquete.`,
        intro: `DESCU Mayoreo surte tiendas de barrio en México con productos nuevos${all ? `: ${all}` : ''}. Eliges por categoría, o dices qué tienda tienes, tu ciudad y tu presupuesto y te armamos una propuesta que puedes cambiar. Mandas la lista por WhatsApp y te confirmamos existencia, envío y total antes de que pagues.`,
        faq: [
            ...(f.designs > 0 ? [{ q: '¿Qué vende DESCU al mayoreo?', a: `${amount(f.designs)} modelos${known.length > 1 ? ` en ${known.length} categorías` : ''}${all ? `: ${all}` : ''}${from ? `. Los precios empiezan en ${from} por pieza` : ''}.` }] : []),
            { q: '¿Cuál es el pedido mínimo?', a: `Cada producto dice desde cuántas piezas se vende, a partir de ${least}. Puedes mezclar productos en una misma lista.` },
            { q: '¿Cómo hago el pedido y cómo se paga?', a: 'Arma tu lista en descu.ai/mayoreo y mándala por WhatsApp (+52 55 4585 4886). DESCU te confirma existencia, diseños, envío y total, y hasta entonces pagas. No necesitas cuenta.' },
            { q: '¿Cuánto cuesta el envío?', a: `${parcel.price} por paquete de hasta ${parcel.kg} kg y ${parcel.cm} cm dentro de México. Lo de bodegas distintas viaja en paquetes distintos. Pagas el costo real, que se confirma antes.` },
        ],
    };
};
