import { byDepot, lineTotal, linesOf, listOf, minimum, orderTotal, stepOf, unitPrice, type Order, type WholesaleProduct } from '../../../api/_lib/domain/wholesaleOrder';
import { BASE_URL, WHOLESALE_PATH, wholesaleCategoryPath, wholesalePath } from '../../../api/_lib/seo/site';

export { wholesaleCategoryPath, wholesalePath };

export { MAX_LIST, WHOLESALE_SHIPPING, buildOrder, byDepot, leastParcels, leastShipping, lineTotal, linesFor, linesOf, listOf, minimum, nextTier, orderFromList, orderTotal, orderable, readList, stepOf, unitPrice, writeList } from '../../../api/_lib/domain/wholesaleOrder';
export type { Order, WholesaleProduct } from '../../../api/_lib/domain/wholesaleOrder';

/** What a price is for: "pieza", or "paquete de 4" when a set is sold as one. */
export { unitOf } from '../../../api/_lib/seo/wholesaleText';

export const WHATSAPP = '525545854886';
/** The same, as people read it. */
export const PHONE = `+${WHATSAPP.slice(0, 2)} ${WHATSAPP.slice(2, 4)} ${WHATSAPP.slice(4, 8)} ${WHATSAPP.slice(8)}`;

/** One step up or down; below the minimum the product leaves the order. */
export const changePieces = (p: WholesaleProduct, pieces: number, direction: 1 | -1): number => {
    if (direction === 1) return pieces === 0 ? minimum(p) : pieces + stepOf(p);
    const less = pieces - stepOf(p);
    return less < minimum(p) ? 0 : less;
};

/** The address of this very list, without the domain. */
export const listPath = (products: WholesaleProduct[], order: Order, shop?: string): string =>
    `${WHOLESALE_PATH}?${shop ? `tienda=${shop}&` : ''}lista=${listOf(products, order)}`;
/** Opens it on any phone, with photos and today's prices. */
export const listLink = (products: WholesaleProduct[], order: Order, shop?: string): string => `${BASE_URL}${listPath(products, order, shop)}`;

/** A message with every line of a long list would not fit in a link to WhatsApp; the list link has them all. */
const LINES_IN_MESSAGE = 15;

/**
 * The order as the message a customer sends; always in Spanish, the language of the sales team's chat.
 * The lines keep what was asked for at which price; the link shows the same list with photos.
 */
export const orderMessage = ({ products, order, shop, shopId, city, number, partner, money }: {
    products: WholesaleProduct[]; order: Order; shop: string; shopId?: string; city: string; /** Under which the same list is recorded. */ number?: string; /** The distributor whose link brought the customer. */ partner?: string | null; money: (n: number) => string;
}): string => {
    const lines = linesOf(products, order).map(p => `• ${order[p.id]} × ${p.title_es}${p.pack && p.pack > 1 ? `, paquete de ${p.pack}` : ''} (${p.code}) a ${money(unitPrice(p, order[p.id]))} = ${money(lineTotal(p, order[p.id]))}`);
    const more = lines.length - LINES_IN_MESSAGE, depots = byDepot(linesOf(products, order)).length;
    return [
        `Hola, DESCU Mayoreo. Quiero este pedido para mi ${shop}${city ? ` en ${city}` : ''}:`,
        ...(number ? [`Pedido ${number}`] : []),
        ...(more > 0 ? [...lines.slice(0, LINES_IN_MESSAGE), `… y ${more} ${more === 1 ? 'producto' : 'productos'} más en la lista`] : lines),
        `Total: ${money(orderTotal(products, order))}, sin envío`,
        ...(depots > 1 ? [`Sale de ${depots} bodegas`] : []),
        `Ver la lista: ${listLink(products, order, shopId)}`,
        ...(partner ? [`Me recomendó: ${partner}`] : []),
        '¿Me confirman existencia y costo de envío?',
    ].join('\n');
};

export const whatsappLink = (text: string) => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`;
