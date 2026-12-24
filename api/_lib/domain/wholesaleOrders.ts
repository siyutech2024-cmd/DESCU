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
export interface OrderLine {
    code: string; title_es: string; title_zh: string; pieces: number; unit_price: number; total: number; depot?: string | null; missing?: boolean;
    /** Pieces inside one unit, when a set is sold as one. */
    pack?: number | null;
    /** Internal, as it was when the order came in: what one unit costs, and what it is called at the supplier. */
    cost?: number | null; sku?: string;
}
/** What the back office knows about a product besides. */
export interface Behind { cost?: number | null; supplier_sku?: string | null }

const lineOf = (p: WholesaleProduct & Behind, pieces: number): OrderLine => ({
    code: p.code, title_es: p.title_es, title_zh: p.title_zh ?? '', pieces, unit_price: unitPrice(p, pieces), total: lineTotal(p, pieces), depot: p.depot ?? null,
    ...(p.pack && p.pack > 1 ? { pack: p.pack } : {}), ...(p.cost ? { cost: Number(p.cost) } : {}), ...(p.supplier_sku ? { sku: p.supplier_sku } : {}),
});
export const orderLines = (products: (WholesaleProduct & Behind)[], order: Order): OrderLine[] => linesOf(products, order).map(p => lineOf(p, order[p.id]));

/** One warehouse sends so many parcels under one or more tracking numbers. */
export interface Parcel { depot: string; count: number; carrier: string; tracking: string }
export const PAYMENT_METHODS = ['transfer', 'cash', 'card', 'other'] as const;
export interface Payment { id: string; amount: number; method: (typeof PAYMENT_METHODS)[number]; note: string; at: string }
/** Something that went wrong with goods that had been paid. */
export const ISSUE_KINDS = ['missing', 'broken', 'wrong', 'other'] as const;
/** Sent again, money back, or taken off the next order. */
export const SOLUTIONS = ['resend', 'refund', 'credit'] as const;
export interface Issue {
    id: string; code: string | null; pieces: number; kind: (typeof ISSUE_KINDS)[number]; solution: (typeof SOLUTIONS)[number] | null;
    /** Pesos given back or credited; for goods sent again what they were worth. */
    amount: number; note: string; at: string; solved_at: string | null;
}

/** 16 % IVA, only on orders with an invoice. */
export const IVA = 0.16;
/** Days between the payment and the parcels leaving. */
export const SHIPS_IN_DAYS = 3;
/** What a distributor gets of the goods. */
export const COMMISSION = 0.02;

const cents = (n: number) => Math.round(n * 100) / 100;
/** What the goods cost now: without the lines the supplier cannot deliver. */
export const goodsTotal = (lines: OrderLine[]): number => cents(lines.reduce((sum, l) => sum + (l.missing ? 0 : l.total), 0));

export interface Priced { items: OrderLine[]; shipping: number | null; adjust?: number; invoice?: boolean; payments?: Payment[]; issues?: Issue[] }
/** Everything there is to know about the money of an order. */
export const sums = (o: Priced) => {
    const goods = goodsTotal(o.items), adjust = Number(o.adjust ?? 0), before = Math.max(0, cents(goods + adjust)), shipping = Number(o.shipping ?? 0);
    const iva = o.invoice ? cents((before + shipping) * IVA) : 0, total = cents(before + shipping + iva);
    const paid = cents((o.payments ?? []).reduce((n, p) => n + Number(p.amount), 0));
    const settled = (o.issues ?? []).filter(i => i.solved_at), back = cents(settled.filter(i => i.solution === 'refund' || i.solution === 'credit').reduce((n, i) => n + Number(i.amount), 0));
    const there = o.items.filter(l => !l.missing), known = there.filter(l => l.cost != null);
    /** What the goods cost at the supplier, and again what was sent a second time. Null: not known of every line. */
    const cost = known.length === there.length && there.length > 0 ? cents(there.reduce((n, l) => n + l.cost! * l.pieces, 0) + settled.filter(i => i.solution === 'resend').reduce((n, i) => n + (o.items.find(l => l.code === i.code)?.cost ?? 0) * i.pieces, 0)) : null;
    return { goods, adjust, shipping, iva, total, paid, due: cents(total - paid), back, cost };
};
/** What a commission is paid on: the goods the customer kept, without shipping and tax. */
export const commissionBase = (o: Priced): number => { const s = sums(o); return Math.max(0, cents(s.goods + s.adjust - s.back)); };
export const commissionOf = (o: Priced, rate = COMMISSION): number => cents(commissionBase(o) * rate);

/** Distributors are paid every second Friday; the first was 8 January 2027. */
const FIRST_PAYDAY = Date.UTC(2027, 0, 8), FORTNIGHT = 14 * 86_400_000;
export const nextPayday = (now: Date = new Date()): string => new Date(FIRST_PAYDAY + Math.max(0, Math.ceil((now.getTime() - 86_400_000 - FIRST_PAYDAY) / FORTNIGHT)) * FORTNIGHT).toISOString().slice(0, 10);

/** Letters and digits of a distributor's code. */
export const PARTNER_CODE = /^[A-HJ-NP-Z2-9]{5}$/;
export const newPartnerCode = (): string => [...crypto.getRandomValues(new Uint8Array(5))].map(n => SIGNS[n % SIGNS.length]).join('');
/** How many days a visitor counts as brought by the link they opened last. */
export const LINK_DAYS = 30;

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
