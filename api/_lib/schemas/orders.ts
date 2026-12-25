import { z } from 'zod';
import { ORDER_TYPES, PAYMENT_METHODS } from '../domain/orders.js';

/** Client-input schemas for the order lifecycle endpoints (validated at the edge via parseBody/parseParams). */

export const UuidParamSchema = z.object({ id: z.guid() });

export const CreateOrderSchema = z
    .object({
        productId: z.guid(),
        expectedTotal: z.number().positive().optional(),
        expectedCurrency: z.string().length(3).optional(),
        orderType: z.enum(ORDER_TYPES),
        paymentMethod: z.enum(PAYMENT_METHODS),
        shippingAddress: z.object({}).passthrough().optional(),
        meetupLocation: z.string().max(300).optional(),
        meetupTime: z.string().optional(),
    })
    .superRefine((body, ctx) => {
        if (body.orderType === 'shipping') {
            const a = body.shippingAddress as Record<string, unknown> | undefined;
            // Nobody can send a parcel to half an address, and it is paid as one within Mexico.
            const whole = !!a && ['recipient_name', 'street_address', 'city', 'zip_code'].every(k => typeof a[k] === 'string' && (a[k] as string).trim().length > 1);
            const here = !a?.country || ['MX', 'Mexico', 'México'].includes(String(a.country));
            if (!whole || !here) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ['shippingAddress'],
                    message: whole ? 'Shipping works within Mexico only' : 'Shipping address is required for shipping orders',
                });
            }
        }
        // Cash is only settled face to face; a shipped item must be paid online (escrow).
        if (body.orderType === 'shipping' && body.paymentMethod === 'cash') {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['paymentMethod'],
                message: 'Shipping orders must be paid online',
            });
        }
    });
export type CreateOrderInput = z.infer<typeof CreateOrderSchema>;

const isZone = (v: string): boolean => { try { return !!new Intl.DateTimeFormat('en', { timeZone: v }); } catch { return false; } };
export const ArrangeMeetupSchema = z.object({
    acceptId: z.guid().optional(),
    location: z.string().trim().min(1).max(300),
    time: z.string().nullable().optional(),
    /** The time zone of whoever suggests it: Cancún and Tijuana do not go by the time of Mexico City. */
    zone: z.string().max(60).refine(isZone).optional().catch(undefined),
    lat: z.number().min(-90).max(90).nullable().optional(),
    lng: z.number().min(-180).max(180).nullable().optional(),
});
export type ArrangeMeetupInput = z.infer<typeof ArrangeMeetupSchema>;

export const CancelOrderSchema = z.object({
    reason: z.string().max(500).optional(),
    /** Only when the seller cancels something that was paid: whether it goes back on sale. */
    relist: z.boolean().optional(),
});

/** The seller's answer to a buyer who paid online for a deal in person and wants out. */
export const CancelAnswerSchema = z.object({ handedOver: z.boolean() });

export const ShipOrderSchema = z.object({
    orderId: z.guid(),
    carrier: z.string().trim().min(2).max(100),
    // Without it nobody can tell later whether the parcel arrived.
    trackingNumber: z.string().trim().min(4).max(100),
});

export const ConfirmOrderSchema = z.object({
    orderId: z.guid(),
});

export const CreateDisputeSchema = z.object({
    orderId: z.guid(),
    reason: z.string().trim().min(1).max(500),
    description: z.string().max(2000).optional(),
    /** Addresses of pictures uploaded to our own storage. */
    photos: z.array(z.url().max(600)).max(6).optional(),
});

export const ORDERS_DEFAULT_LIMIT = 50;
export const ORDERS_MAX_LIMIT = 200;

/**
 * Query for GET /api/orders. Garbage / missing paging values fall back to the defaults
 * rather than failing the request (matches the previous lenient parsing); limit is capped.
 */
export const ListOrdersQuerySchema = z.object({
    role: z.enum(['buyer', 'seller']).optional().catch(undefined),
    limit: z.coerce.number().int().min(1).catch(ORDERS_DEFAULT_LIMIT).transform(n => Math.min(n, ORDERS_MAX_LIMIT)),
    offset: z.coerce.number().int().min(0).catch(0),
});
export type ListOrdersQuery = z.infer<typeof ListOrdersQuerySchema>;
