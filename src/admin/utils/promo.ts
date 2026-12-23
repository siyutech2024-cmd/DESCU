import { shopName, type ShopType } from '@/features/mayoreo/shops';
import { BASE_URL, WHOLESALE_PATH, wholesaleCategoryPath, wholesalePath } from '../../../api/_lib/seo/site';
import { pesos, shopsText, slugTitle, type Facts } from '../../../api/_lib/seo/wholesaleText';
import { categoryById, groupById } from '../../../api/_lib/domain/wholesaleGroups';
import { lineTotal, linesOf, minimum, orderFromList, orderTotal, readList, unitPrice, type WholesaleProduct } from '../../../api/_lib/domain/wholesaleOrder';

/**
 * 推广: a post in Spanish and a link that says where it was put, so Google Analytics and the orders show which post
 * brings customers. The text is made from today's prices; the variants keep a group from seeing the same post twice.
 */
export const CHANNELS = [
    { id: 'grupo', name: 'Facebook 小组', source: 'facebook', medium: 'grupo' },
    { id: 'pagina', name: 'Facebook 主页', source: 'facebook', medium: 'pagina' },
    { id: 'whatsapp', name: 'WhatsApp', source: 'whatsapp', medium: 'mensaje' },
    { id: 'instagram', name: 'Instagram', source: 'instagram', medium: 'perfil' },
    { id: 'tiktok', name: 'TikTok', source: 'tiktok', medium: 'perfil' },
] as const;
export type ChannelId = (typeof CHANNELS)[number]['id'];

/** Letters and numbers with hyphens, as they look best in an address. */
export const labelOf = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export const promoLink = (path: string, channel: ChannelId, label = ''): string => {
    const c = CHANNELS.find(x => x.id === channel)!;
    return `${BASE_URL}${path}${path.includes('?') ? '&' : '?'}${new URLSearchParams({ utm_source: c.source, utm_medium: c.medium, utm_campaign: labelOf(label) || 'mayoreo' })}`;
};

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const productPath = (p: WholesaleProduct) => wholesalePath(p.code);
export const productPosts = (p: WholesaleProduct, link: string): string[] => {
    const min = minimum(p), each = pesos(unitPrice(p, min)), total = pesos(lineTotal(p, min)), best = p.tiers[p.tiers.length - 1];
    const name = p.title_es.replace(/ · /g, ', '), shops = shopsText(p.shops, 'es');
    const cheaper = p.tiers.length > 1 ? ` Desde ${best.min} piezas, a ${pesos(best.price)}.` : '';
    return [
        `${name}\n${each} por pieza al mayoreo, desde ${min} piezas (${total}).${cheaper}\n${shops ? `Para ${shops}. ` : ''}Envío a todo México y pedido por WhatsApp, sin registrarte.\n${link}`,
        `Para resurtir tu tienda: ${lower(name)}.\nPrecio de mayoreo ${each} c/u, paquete de ${min} por ${total}.${cheaper}\nTe confirmamos existencia, envío y total antes de que pagues.\nFotos y pedido aquí: ${link}`,
        `${each} c/u al mayoreo\n${name}, desde ${min} piezas.${cheaper}\nMandamos por paquetería a todo México. Arma tu lista y mándala por WhatsApp:\n${link}`,
    ];
};

export const slugPath = (slug: string) => wholesaleCategoryPath(slug);
export const slugPosts = (slug: string, f: Facts, link: string): string[] => {
    const name = slugTitle(slug, 'es'), said = lower(name), least = f.least ?? 1;
    const prices = f.from === null ? '' : f.from === f.to ? `${pesos(f.from)} por pieza` : `de ${pesos(f.from)} a ${pesos(f.to!)} por pieza`;
    const from = f.from === null ? '' : pesos(f.from), shops = shopsText(categoryById(groupById(slug)?.category ?? slug)?.shops ?? [], 'es');
    return [
        `${name} al mayoreo para tu negocio.\n${f.designs} modelos${prices ? `, ${prices}` : ''}. Pides desde ${least} piezas por modelo.\nEliges en la página, armas tu lista y la mandas por WhatsApp. Envío a todo México.\n${link}`,
        `${shops ? `Para ${shops}: ` : ''}${shops ? said : name} a precio de mayoreo${from ? `, desde ${from}` : ''}.\nSin membresía ni registro. Te confirmamos existencia, envío y total antes de que pagues.\nCatálogo con fotos y precios: ${link}`,
        `Resurte tu tienda sin salir a buscar proveedor.\n${upper(said)}${from ? ` desde ${from} por pieza` : ''}, paquetes desde ${least} piezas y ${f.designs} modelos para escoger.\nMandamos por paquetería a todo México.\n${link}`,
    ];
};

/** The page makes a list for this shop and this money; the preview of the link shows it. */
export const shopPath = (shop: ShopType, budget: number) => `${WHOLESALE_PATH}?tienda=${shop}&monto=${budget}`;
/** `list`: what the page would propose today, as in ?lista=… */
export const shopPosts = (shop: ShopType, budget: number, products: WholesaleProduct[], list: string, link: string): string[] => {
    const { order } = orderFromList(products, readList(list)), lines = linesOf(products, order), name = shopName(shop, 'es'), total = pesos(orderTotal(products, order));
    if (lines.length === 0) return [];
    const first = lines.slice(0, 5).map(p => `• ${order[p.id]} × ${p.title_es.replace(/ · /g, ', ')}: ${pesos(lineTotal(p, order[p.id]))}`), more = lines.length - first.length;
    const several = `${lines.length} ${lines.length === 1 ? 'producto' : 'productos'}`;
    return [
        `¿Tienes ${name}? Con ${pesos(budget)} te alcanza para ${several}:\n${first.join('\n')}${more > 0 ? `\n… y ${more} más` : ''}\nTotal ${total}, sin envío. Abre la lista, cambia lo que quieras y pídela por WhatsApp:\n${link}`,
        `Lista para surtir tu ${name}, ya armada: ${several} por ${total}.\nEn la página cambias piezas o productos y la mandas por WhatsApp. Te confirmamos existencia, envío y total antes de que pagues.\n${link}`,
        `¿Quieres probar productos nuevos en tu ${name}? ${upper(several)} al mayoreo por ${total}, desde ${Math.min(...lines.map(minimum))} piezas de cada uno.\nEnvío a todo México y sin registrarte. Mira la lista con fotos:\n${link}`,
    ];
};
