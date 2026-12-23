import { lineTotal, linesOf, unitPrice, type Order, type WholesaleProduct } from './wholesaleOrder.js';

/**
 * Wholesale orders. The customer sends the list by WhatsApp; the same list is recorded under the number the
 * message carries, so the sales team finds it in the back office without copying anything. No dependencies: the
 * page makes the number itself.
 */

export const ORDER_STATUSES = ['new', 'confirmed', 'paid', 'shipped', 'done', 'cancelled', 'replaced'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Letters and digits that are not mistaken for each other. */
const SIGNS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// At least one letter, or a telephone number could be taken for one.
const NUMBER = String.raw`(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])-(?=[2-9]{0,3}[A-HJ-NP-Z])[A-HJ-NP-Z2-9]{4}`;
export const ORDER_NUMBER = new RegExp(`^${NUMBER}$`);

/** "1222-7K3Q": the day in Mexico and four random characters. Made on the customer's phone, so nothing has to be waited for. */
export const newOrderNumber = (now: Date = new Date()): string => {
    const day = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', month: '2-digit', day: '2-digit' }).formatToParts(now).map(p => [p.type, p.value]));
    for (;;) {
        const number = `${day.month}${day.day}-${[...crypto.getRandomValues(new Uint8Array(4))].map(n => SIGNS[n % SIGNS.length]).join('')}`;
        if (ORDER_NUMBER.test(number)) return number;
    }
};

/** One line as the customer saw it. */
export interface OrderLine { code: string; title_es: string; title_zh: string; pieces: number; unit_price: number; total: number; depot?: string | null; missing?: boolean }

export const orderLines = (products: WholesaleProduct[], order: Order): OrderLine[] =>
    linesOf(products, order).map(p => ({ code: p.code, title_es: p.title_es, title_zh: p.title_zh ?? '', pieces: order[p.id], unit_price: unitPrice(p, order[p.id]), total: lineTotal(p, order[p.id]), depot: p.depot ?? null }));

const cents = (n: number) => Math.round(n * 100) / 100;
/** What the goods cost now: without the lines the supplier cannot deliver. */
export const goodsTotal = (lines: OrderLine[]): number => cents(lines.reduce((sum, l) => sum + (l.missing ? 0 : l.total), 0));

/**
 * What somebody pasted, as a list: a link (also one wrapped by WhatsApp), the whole message with its lines, or only the codes.
 * The order number is looked for too. `list` is empty when there are no products in it.
 */
export const readPasted = (pasted: string): { number: string | null; list: string } => {
    let plain = pasted.slice(0, 40_000);
    for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(plain); i++) {
        try { plain = decodeURIComponent(plain); } catch { plain = plain.replace(/%(2E|5F|2D|3D|26|3F)/gi, code => decodeURIComponent(code)); break; }
    }
    const found = new RegExp(`(?:^|[^\\w-])(${NUMBER})(?![\\w-])`).exec(plain)?.[1] ?? null;
    const link = /lista=([A-Za-z0-9._-]+)/.exec(plain)?.[1];
    if (link) return { number: found, list: link };
    const lines = [...plain.matchAll(/(\d{1,6})\s*[×x*]\s*[^\n]*?\(([A-Za-z]{1,3}-\d{1,8})\)/g)].map(m => `${m[2].toUpperCase()}.${m[1]}`);
    if (lines.length > 0) return { number: found, list: lines.join('_') };
    return { number: found, list: /(?:^|\s)((?:[A-Za-z]{1,3}-\d{1,8}\.\d{1,6})(?:_[A-Za-z]{1,3}-\d{1,8}\.\d{1,6})*)(?:\s|$)/.exec(plain)?.[1] ?? '' };
};
