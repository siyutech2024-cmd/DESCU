import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { getStripe } from '../lib/stripe.js';
import { asyncHandler, badRequest, forbidden, notFound, parseBody } from '../lib/http.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import { PROMOTION_CURRENCIES, activatePromotion, computeWindow, findPlan, promotionPlans } from '../services/promotionService.js';
import { notify } from '../services/notificationService.js';
import { toCents } from '../domain/orders.js';

const isStripeConfigured = () => !!process.env.STRIPE_SECRET_KEY;

/** GET /api/promotions/plans — public price list; `available` false where sellers cannot pay. */
export const getPlans = asyncHandler(async (_req, res) => {
    res.json({ plans: promotionPlans(), available: isStripeConfigured() });
});

const CreateIntentSchema = z.object({ productId: z.guid(), plan: z.enum(['d1', 'd3', 'd7']) });

/** POST /api/promotions/intent — the seller starts paying for a promotion of their own live listing. */
export const createPromotionIntent = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { productId, plan: planId } = parseBody(CreateIntentSchema, req.body);
    const userId = req.user!.id;
    const plan = findPlan(planId)!;
    if (!isStripeConfigured()) throw badRequest('Promotions are not available yet');

    const { data: product } = await supabase.from('products')
        .select('id, seller_id, status, title, currency, deleted_at').eq('id', productId).maybeSingle();
    if (!product || product.deleted_at) throw notFound('Product not found');
    if (product.seller_id !== userId) throw forbidden('Only the seller can promote this listing');
    if (product.status !== 'active') throw badRequest('Only published listings can be promoted');
    if (!PROMOTION_CURRENCIES.has(String(product.currency || 'MXN').toUpperCase())) {
        throw badRequest('Promotions are not available in this market yet');
    }

    const { data: promo, error } = await supabase.from('promotions').insert({
        product_id: productId, seller_id: userId, plan: plan.id, hours: plan.hours,
        amount: plan.amount, currency: plan.currency, status: 'pending',
    }).select().single();
    if (error) throw error;

    const intent = await getStripe().paymentIntents.create({
        amount: toCents(plan.amount),
        currency: plan.currency.toLowerCase(),
        payment_method_types: ['card'],
        metadata: { type: 'promotion', promotion_id: promo.id, product_id: productId, seller_id: userId },
        description: `Destacar ${plan.id} · ${product.title}`.slice(0, 200),
    });
    await supabase.from('promotions').update({ stripe_payment_intent_id: intent.id }).eq('id', promo.id);

    res.json({ promotionId: promo.id, clientSecret: intent.client_secret, amount: plan.amount, currency: plan.currency, hours: plan.hours });
});

const ConfirmSchema = z.object({ promotionId: z.guid() });

/** POST /api/promotions/confirm — the client's fast path after Stripe confirms; the webhook is the safety net. */
export const confirmPromotion = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { promotionId } = parseBody(ConfirmSchema, req.body);
    const { data: promo } = await supabase.from('promotions').select('*').eq('id', promotionId).maybeSingle();
    if (!promo) throw notFound('Promotion not found');
    if (promo.seller_id !== req.user!.id) throw forbidden('Unauthorized');
    if (promo.status !== 'pending') return res.json({ status: promo.status, endsAt: promo.ends_at });
    if (!promo.stripe_payment_intent_id) throw badRequest('Payment not started');

    const intent = await getStripe().paymentIntents.retrieve(promo.stripe_payment_intent_id);
    const paid = intent.status === 'succeeded'
        && intent.metadata?.promotion_id === promo.id
        && intent.amount_received >= toCents(Number(promo.amount))
        && intent.currency.toLowerCase() === String(promo.currency).toLowerCase();
    if (!paid) throw badRequest('Payment not completed');

    await activatePromotion(promo.id, intent.id);
    const { data: fresh } = await supabase.from('promotions').select('status, ends_at').eq('id', promo.id).maybeSingle();
    res.json({ status: fresh?.status ?? 'active', endsAt: fresh?.ends_at ?? null });
});

/** GET /api/promotions/mine — the seller's promotions (newest first). */
export const myPromotions = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { data, error } = await supabase.from('promotions')
        .select('id, product_id, plan, hours, amount, currency, status, starts_at, ends_at, created_at')
        .eq('seller_id', req.user!.id).neq('status', 'cancelled')
        .order('created_at', { ascending: false }).limit(50);
    if (error) throw error;
    res.json({ promotions: data ?? [] });
});

const GrantSchema = z.object({ productId: z.guid(), hours: z.number().int().min(1).max(24 * 60) });

/** POST /api/admin/promotions/grant — free promotion (support, goodwill, launches). */
export const grantPromotion = asyncHandler<AdminRequest>(async (req, res) => {
    const { productId, hours } = parseBody(GrantSchema, req.body);
    const { data: product } = await supabase.from('products')
        .select('id, seller_id, title, promoted_until, status').eq('id', productId).maybeSingle();
    if (!product) throw notFound('Product not found');
    if (product.status !== 'active') throw badRequest('Only published listings can be promoted');

    const { startsAt, endsAt } = computeWindow(new Date(), product.promoted_until, hours);
    const { data: promo, error } = await supabase.from('promotions').insert({
        product_id: productId, seller_id: product.seller_id, plan: 'admin', hours, amount: 0, currency: 'MXN',
        status: 'active', starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), granted_by: req.admin!.id,
    }).select().single();
    if (error) throw error;
    const { error: productError } = await supabase.from('products')
        .update({ is_promoted: true, promoted_until: endsAt.toISOString() }).eq('id', productId);
    if (productError) throw productError;

    notify({
        userId: product.seller_id, type: 'promotion_event', title: 'Tu anuncio está destacado',
        body: product.title, productId, data: { event: 'active', productTitle: product.title, endsAt: endsAt.toISOString() },
    });
    res.json({ promotion: promo });
});
