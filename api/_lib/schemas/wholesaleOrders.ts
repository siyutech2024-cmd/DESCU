import { z } from 'zod';
import { SHOP_TYPES } from '../domain/shops.js';
import { ORDER_NUMBER, ORDER_STATUSES } from '../domain/wholesaleOrders.js';

const number = z.string().regex(ORDER_NUMBER);
const text = (max: number) => z.string().trim().max(max);

/** What the page sends when somebody presses "Pedir por WhatsApp". Prices are never taken from it. */
export const PlaceOrderSchema = z.object({
    number,
    list: z.string().max(5000),
    shop: z.enum(SHOP_TYPES).nullish().transform(s => s ?? null),
    city: text(60).default(''),
    language: z.enum(['es', 'en', 'zh']).default('es'),
    /** The post or site that brought the customer: "facebook / grupo / papelerias-cdmx". */
    from: text(140).nullish().transform(s => s || null),
    /** The list this one takes the place of, sent before from the same phone. */
    replaces: number.nullish().transform(n => n ?? null),
});

export const UpdateOrderSchema = z.object({
    status: z.enum(ORDER_STATUSES).exclude(['replaced']).optional(),
    shipping: z.number().min(0).max(1_000_000).nullable().optional(),
    customer: text(120).optional(),
    tracking: text(120).optional(),
    note: text(1000).optional(),
    /** Codes the supplier cannot deliver; the others can. */
    missing: z.array(z.string().max(20)).max(200).optional(),
}).refine(v => Object.values(v).some(x => x !== undefined), 'Nothing to change');
