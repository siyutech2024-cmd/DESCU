import type { Request, Response } from 'express';
import { supabase } from '../db/supabase.js';
import { getStripe, stripeWebhookSecrets } from '../lib/stripe.js';
import { HttpError, asyncHandler, badRequest, conflict, forbidden, notFound, parseBody, parseQuery } from '../lib/http.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';
import { confirmBlockReason, isInFlight, isPaymentSettled, orderFor, type OrderStatus, type ViewableOrder } from '../domain/orders.js';
import { closesAt } from '../domain/deadlines.js';
import { releaseEscrow } from '../services/escrowReleaseService.js';
import { tellOrderEvent, transitionOrder } from '../services/orderTransitionService.js';
import { processStripeEvent } from '../services/stripeWebhookService.js';
import { ConfirmOrderSchema, CreateDisputeSchema, ListOrdersQuerySchema, ShipOrderSchema } from '../schemas/orders.js';

/** A seller may ship once the money is in (or the order is cash). */
const SHIPPABLE_STATUSES: readonly OrderStatus[] = ['paid', 'escrow_held'];

/**
 * Order lifecycle + legacy Stripe webhook handlers.
 * Stripe Connect onboarding / payment-intent creation live in controllers/stripeController.ts.
 */

// Mark as Shipped (seller only)
export const markOrderAsShipped = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { orderId, carrier, trackingNumber } = parseBody(ShipOrderSchema, req.body);

    // 1. Verify Ownership (Must be SELLER) and that the order is actually paid & shippable
    const { data: order } = await supabase
        .from('orders')
        .select('seller_id, status, order_type, payment_method, payment_captured, escrow_status, closes_at')
        .eq('id', orderId)
        .maybeSingle();

    if (!order) throw notFound('Order not found');
    if (order.seller_id !== userId) throw forbidden('Only seller can mark shipped');
    if (order.order_type !== 'shipping') throw badRequest('Not a shipping order');
    if (!SHIPPABLE_STATUSES.includes(order.status as OrderStatus) || !isPaymentSettled(order)) {
        throw badRequest(`Order cannot be shipped in status "${order.status}"`);
    }

    const outcome = await transitionOrder({
        orderId,
        from: order.status as OrderStatus,
        to: 'shipped',
        patch: {
            shipping_carrier: carrier, tracking_number: trackingNumber, shipped_at: new Date().toISOString(),
            ...(order.closes_at ? { closes_at: closesAt({ ...order, status: 'shipped' }), reminded_at: null } : {}),
        },
        timeline: {
            event_type: 'shipped',
            description: `Shipped via ${carrier} (${trackingNumber})`,
            created_by: userId,
            metadata: { carrier, tracking_number: trackingNumber },
        },
        select: 'id, status',
    });
    if (!outcome.ok) throw new HttpError(outcome.code, outcome.error);

    tellOrderEvent(orderId, 'shipped', { carrier, trackingNumber }, userId);
    res.json({ success: true, order: outcome.order });
});

// Confirm Receipt & Release Funds from Escrow (buyer only)
export const confirmOrder = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { orderId } = parseBody(ConfirmOrderSchema, req.body);

    // 1. Get Order & Verify Ownership (Must be BUYER)
    const { data: order } = await supabase.from('orders').select('*').eq('id', orderId).single();
    if (!order) throw notFound('Order not found');
    if (order.buyer_id !== userId) throw forbidden('Only buyer can confirm receipt');

    // Never release funds for an order whose payment was not actually captured.
    const blocked = confirmBlockReason(order);
    if (blocked) throw badRequest(blocked);

    const outcome = await releaseEscrow(order, {
        actorId: userId,
        source: 'buyer_confirm',
        description: undefined,
    });
    if (!outcome.ok) throw new HttpError(outcome.code, outcome.error);

    res.json({
        success: true,
        status: outcome.status,
        transferId: outcome.transferId,
        transferAmount: outcome.transferAmount,
        platformFee: outcome.platformFee,
    });
});

// Create Dispute (either party, while goods/money are in flight)
export const createDispute = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { orderId, reason, description, photos = [] } = parseBody(CreateDisputeSchema, req.body);
    // Only what was uploaded to our own storage: support opens these.
    const ours = `${process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? ''}/storage/v1/object/public/products/`;
    if (photos.some(p => !p.startsWith(ours))) throw badRequest('Upload the pictures again');

    // 1. Verify Ownership & Eligibility
    const { data: order } = await supabase.from('orders').select('*').eq('id', orderId).single();
    if (!order) throw notFound('Order not found');
    if (order.buyer_id !== userId && order.seller_id !== userId) throw forbidden('Not authorized for this order');
    // Disputes only make sense while money/goods are in flight.
    if (!isInFlight(order.status)) throw badRequest(`Order cannot be disputed in status "${order.status}"`);

    const { data: existingDispute } = await supabase
        .from('disputes').select('id').eq('order_id', orderId).in('status', ['open', 'resolving']).maybeSingle();
    if (existingDispute) throw conflict('An open dispute already exists for this order');

    // 2. Create Dispute
    const { data: dispute, error: disputeError } = await supabase
        .from('disputes')
        .insert({ order_id: orderId, status: 'open', reason, description, created_by: userId, photos })
        .select()
        .single();
    if (disputeError) throw disputeError;

    // 3. Update Order Status — conditional on the status we validated, so a confirm
    //    that finished in between cannot be flipped back to 'disputed'.
    const flagged = await transitionOrder({
        orderId,
        from: order.status,
        to: 'disputed',
        patch: { closes_at: null, reminded_at: null, cancel_asked_at: null },
        timeline: { event_type: 'dispute_opened', description: reason, created_by: userId, metadata: { dispute_id: dispute.id } },
        select: 'id',
    });
    if (!flagged.ok) {
        await supabase.from('disputes').update({ status: 'dismissed', admin_note: 'Order changed state while the dispute was being opened' }).eq('id', dispute.id);
        throw new HttpError(flagged.code, flagged.error);
    }

    tellOrderEvent(orderId, 'disputed', {}, userId);
    res.json({ success: true, disputeId: dispute.id });
});

// Get User Orders (Buyer or Seller)
const ORDER_PRODUCT_COLUMNS = 'products(id, title, title_es, title_en, title_zh, images, price, currency, status)';

/** An order that waits for a card, or that ended without one, was never news for the seller. */
const concerns = (o: ViewableOrder & { payment_method?: string | null; payment_captured?: boolean | null; escrow_status?: string | null }, userId: string): boolean =>
    o.seller_id !== userId || o.payment_method !== 'online' || !['pending_payment', 'cancelled'].includes(o.status) || isPaymentSettled(o);

/** GET /api/orders?role=buyer|seller — `hasAccount`: whether a seller said where their money goes (null for somebody who sells nothing). */
export const getUserOrders = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { role, limit, offset } = parseQuery(ListOrdersQuerySchema, req.query);

    let query = supabase.from('orders').select(`*, ${ORDER_PRODUCT_COLUMNS}`);
    if (role === 'seller') query = query.eq('seller_id', userId);
    else if (role === 'buyer') query = query.eq('buyer_id', userId);
    else query = query.or(`buyer_id.eq.${userId},seller_id.eq.${userId}`);

    const { data: orders, error } = await query
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);
    if (error) throw error;

    // buyer_id/seller_id reference auth.users, so the names come from a second query.
    const rows = ((orders ?? []) as unknown as ViewableOrder[]).filter(o => concerns(o, userId)).map(o => orderFor(o, userId));
    const ids = [...new Set(rows.flatMap(o => [o.buyer_id, o.seller_id]))];
    const { data: people } = ids.length > 0 ? await supabase.from('users').select('id, name, avatar_url').in('id', ids) : { data: [] };
    const byId = new Map((people ?? []).map(u => [u.id, { ...u, avatar: u.avatar_url ?? '' }]));
    // Whether this person said where their money should go; asked only when they sell something here.
    const sells = rows.some(o => o.seller_id === userId);
    const { data: account, error: accountError } = sells ? await supabase.from('sellers').select('bank_clabe, stripe_connect_id').eq('user_id', userId).maybeSingle() : { data: null, error: null };
    res.json({
        orders: rows.map(o => ({ ...o, buyer: byId.get(o.buyer_id) ?? null, seller: byId.get(o.seller_id) ?? null })),
        hasAccount: !sells || accountError ? null : !!(account?.bank_clabe || account?.stripe_connect_id),
    });
});

/**
 * Verify a Stripe webhook signature. Answers 400 itself on failure (Stripe expects a
 * non-2xx so it retries) and returns null so the caller can bail out.
 */
export const verifyStripeSignature = (req: Request, res: Response, tag: string) => {
    const sig = req.headers['stripe-signature'];
    const secrets = stripeWebhookSecrets();

    if (secrets.length === 0 || typeof sig !== 'string') {
        // Fail closed: an unsigned payload must never be able to mark orders as paid.
        console.error(`[${tag}] Webhook rejected: missing STRIPE_WEBHOOK_SECRET or stripe-signature header`);
        res.status(400).json({ error: 'Webhook signature required' });
        return null;
    }
    // Each Stripe endpoint signs with its own secret: accept the event if any configured secret verifies it.
    let lastError = 'no secret matched';
    for (const secret of secrets) {
        try {
            return getStripe().webhooks.constructEvent(req.body, sig, secret);
        } catch (err: any) {
            lastError = err?.message ?? String(err);
        }
    }
    console.error(`[${tag}] Signature verification failed: ${lastError}`);
    res.status(400).json({ error: 'Webhook signature verification failed' });
    return null;
};

/** Legacy webhook URL (POST /api/payment/webhook). Processing errors → 500 via asyncHandler so Stripe retries. */
export const handleStripeWebhook = asyncHandler(async (req, res) => {
    const event = verifyStripeSignature(req, res, 'Webhook');
    if (!event) return;
    const outcome = await processStripeEvent(event, 'legacy');
    res.json({ received: true, outcome });
});
