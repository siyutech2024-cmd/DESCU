import { lineTotal, minimum, orderTotal, stepOf, unitPrice, type Order, type WholesaleProduct } from '../../../api/_lib/domain/wholesaleOrder';

export { buildOrder, lineTotal, minimum, nextTier, orderTotal, stepOf, unitPrice } from '../../../api/_lib/domain/wholesaleOrder';
export type { Order, WholesaleProduct } from '../../../api/_lib/domain/wholesaleOrder';

export const WHATSAPP = '525545854886';

/** One step up or down; below the minimum the product leaves the order. */
export const changePieces = (p: WholesaleProduct, pieces: number, direction: 1 | -1): number => {
    if (direction === 1) return pieces === 0 ? minimum(p) : pieces + stepOf(p);
    const less = pieces - stepOf(p);
    return less < minimum(p) ? 0 : less;
};

/** The order as the message a customer sends; always in Spanish, the language of the sales team's chat. */
export const orderMessage = ({ products, order, shop, city, money }: {
    products: WholesaleProduct[]; order: Order; shop: string; city: string; money: (n: number) => string;
}): string => {
    const lines = products.filter(p => order[p.id]).map(p => `• ${order[p.id]} × ${p.title_es} (${p.code}) a ${money(unitPrice(p, order[p.id]))} = ${money(lineTotal(p, order[p.id]))}`);
    return [
        `Hola, DESCU Mayoreo. Quiero este pedido para mi ${shop}${city ? ` en ${city}` : ''}:`,
        ...lines,
        `Total: ${money(orderTotal(products, order))}`,
        '¿Me confirman existencia y costo de envío?',
    ].join('\n');
};

export const whatsappLink = (text: string) => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`;
