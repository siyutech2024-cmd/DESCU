import { z } from 'zod';
import { phoneOf } from '../domain/contact.js';
import { SHOP_TYPES } from '../domain/shops.js';
import { ISSUE_KINDS, ORDER_NUMBER, ORDER_STATUSES, PARTNER_CODE, PAYMENT_METHODS, SOLUTIONS } from '../domain/wholesaleOrders.js';

const number = z.string().regex(ORDER_NUMBER);
const text = (max: number) => z.string().trim().max(max);
const money = z.number().min(0).max(100_000_000);
const code = z.string().regex(/^[A-Za-z]{1,3}-\d{1,9}$/).transform(s => s.toUpperCase());

/** What the page sends when somebody presses "Pedir por WhatsApp". Prices are never taken from it. */
export const PlaceOrderSchema = z.object({
    number,
    list: z.string().max(5000),
    shop: z.enum(SHOP_TYPES).nullish().transform(s => s ?? null),
    city: text(60).default(''),
    language: z.enum(['es', 'en', 'zh']).default('es'),
    /** The customer's WhatsApp, to answer also when the message never arrives. What is no telephone is simply not kept. */
    phone: z.string().max(40).nullish().catch(null).transform(s => (s ? phoneOf(s) : null)),
    /** The post or site that brought the customer: "facebook / grupo / papelerias-cdmx". */
    from: text(140).nullish().transform(s => s || null),
    /** The list this one takes the place of, sent before from the same phone. */
    replaces: number.nullish().transform(n => n ?? null),
    /** The distributor whose link brought the customer. A code nobody has is simply not kept. */
    partner: z.string().regex(PARTNER_CODE).nullish().catch(null).transform(s => s ?? null),
});

const id = z.string().min(1).max(40);
const when = z.iso.datetime({ offset: true });
export const UpdateOrderSchema = z.object({
    status: z.enum(ORDER_STATUSES).exclude(['replaced']).optional(),
    shipping: money.nullable().optional(),
    customer: text(120).optional(),
    address: text(500).optional(),
    tracking: text(120).optional(),
    note: text(1000).optional(),
    /** Below zero: taken off. */
    adjust: z.number().min(-100_000_000).max(100_000_000).optional(),
    invoice: z.boolean().optional(),
    partner: z.string().regex(PARTNER_CODE).nullable().optional(),
    /** The whole list as it should be now: quantities, prices agreed by hand, products added and taken off. */
    lines: z.array(z.object({ code, pieces: z.number().int().positive().max(1_000_000), unit_price: z.number().positive().max(1_000_000).optional(), missing: z.boolean().optional() })).min(1).max(300)
        .refine(l => new Set(l.map(x => x.code)).size === l.length, 'The same product is in there twice').optional(),
    /** Codes the supplier cannot deliver; the others can. */
    missing: z.array(z.string().max(20)).max(300).optional(),
    parcels: z.array(z.object({ depot: z.string().max(12), count: z.number().int().min(1).max(500), carrier: text(60).default(''), tracking: text(300).default('') })).max(60).optional(),
    payments: z.array(z.object({ id, amount: z.number().positive().max(100_000_000), method: z.enum(PAYMENT_METHODS), note: text(200).default(''), at: when })).max(50).optional(),
    issues: z.array(z.object({
        id, code: code.nullable(), pieces: z.number().int().min(0).max(1_000_000), kind: z.enum(ISSUE_KINDS), solution: z.enum(SOLUTIONS).nullable(), amount: money, note: text(500).default(''), at: when, solved_at: when.nullable(),
    })).max(100).optional(),
    bought: z.record(z.string().max(12), when).optional(),
    /** `updated_at` as the page saw it: somebody else's change is not written over. */
    seen: z.string().max(40).optional(),
}).refine(({ seen: _seen, ...v }) => Object.values(v).some(x => x !== undefined), 'Nothing to change');

/** Somebody with an account wants to be a distributor, or changes what we know about them. */
export const PartnerSchema = z.object({ name: text(80).min(2), phone: text(30).regex(/^[+\d][\d\s().-]{8,28}$/), city: text(60).min(2), about: text(400).default('') });
export const PartnerChangeSchema = z.object({ status: z.enum(['active', 'paused']).optional(), note: text(500).optional() }).refine(v => v.status !== undefined || v.note !== undefined, 'Nothing to change');
export const PayoutSchema = z.object({ orders: z.array(z.guid()).min(1).max(500), note: text(200).default(''), /** What the person saw and paid. */ amount: money });
