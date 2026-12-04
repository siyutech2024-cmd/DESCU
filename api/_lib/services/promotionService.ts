import { supabase } from '../db/supabase.js';
import { notify } from './notificationService.js';

/**
 * Paid promotion ("Destacar"): a seller pays once to pin a listing to the top of the feed
 * for a fixed window. Payment runs through a Stripe PaymentIntent tagged
 * metadata.type = 'promotion'; activation is idempotent and reachable from both the
 * webhook and the client's confirm call, whichever lands first.
 *
 * Only listings that carry promoted_until are ever expired automatically, so legacy
 * admin-flagged listings (is_promoted without an end date) are left exactly as they are.
 */
export type PromotionPlanId = 'd1' | 'd3' | 'd7';

export interface PromotionPlan {
    id: PromotionPlanId;
    hours: number;
    amount: number;   // major units (MXN pesos)
    currency: 'MXN';
}

const DEFAULT_PRICES: Record<PromotionPlanId, number> = { d1: 19, d3: 39, d7: 69 };
const PLAN_HOURS: Record<PromotionPlanId, number> = { d1: 24, d3: 72, d7: 168 };

/** Markets where sellers can pay (Stripe MX). Elsewhere the button is hidden. */
export const PROMOTION_CURRENCIES = new Set(['MXN']);

/** PROMOTION_PRICES_MXN="19,39,69" overrides the placeholder prices without a deploy of code. */
export const promotionPlans = (): PromotionPlan[] => {
    const override = (process.env.PROMOTION_PRICES_MXN ?? '').split(',').map(v => Number(v.trim()));
    return (['d1', 'd3', 'd7'] as PromotionPlanId[]).map((id, i) => {
        const custom = override[i];
        return {
            id,
            hours: PLAN_HOURS[id],
            amount: Number.isFinite(custom) && custom > 0 ? custom : DEFAULT_PRICES[id],
            currency: 'MXN' as const,
        };
    });
};

export const findPlan = (id: string): PromotionPlan | undefined => promotionPlans().find(p => p.id === id);

/** New window: extends a still-running promotion instead of overlapping it. */
export const computeWindow = (now: Date, currentUntil: string | null | undefined, hours: number) => {
    const current = currentUntil ? new Date(currentUntil) : null;
    const start = current && current > now ? current : now;
    return { startsAt: now, endsAt: new Date(start.getTime() + hours * 3600_000) };
};

/**
 * Turn a pending promotion on. Safe to call repeatedly: only the first caller flips
 * pending → active (conditional update), later callers see `already`.
 */
export const activatePromotion = async (promotionId: string, paymentIntentId?: string | null)
    : Promise<'activated' | 'already' | 'missing'> => {
    const { data: promo } = await supabase.from('promotions').select('*').eq('id', promotionId).maybeSingle();
    if (!promo) return 'missing';
    if (promo.status !== 'pending') return 'already';

    const { data: product } = await supabase.from('products').select('id, title, promoted_until').eq('id', promo.product_id).maybeSingle();
    if (!product) return 'missing';

    const now = new Date();
    const { startsAt, endsAt } = computeWindow(now, product.promoted_until, promo.hours);

    const { data: claimed, error } = await supabase.from('promotions')
        .update({
            status: 'active', starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(),
            stripe_payment_intent_id: paymentIntentId ?? promo.stripe_payment_intent_id, updated_at: now.toISOString(),
        })
        .eq('id', promotionId).eq('status', 'pending').select('id');
    if (error) throw error;
    if (!claimed || claimed.length === 0) return 'already';

    const { error: productError } = await supabase.from('products')
        .update({ is_promoted: true, promoted_until: endsAt.toISOString() })
        .eq('id', product.id);
    if (productError) throw productError;

    notify({
        userId: promo.seller_id, type: 'promotion_event', title: 'Tu anuncio está destacado',
        body: product.title, productId: product.id,
        data: { event: 'active', productTitle: product.title, endsAt: endsAt.toISOString() },
    });
    return 'activated';
};

/** Cron: end promotions whose window has passed and un-pin their listings. */
export const expirePromotions = async (): Promise<{ products: number; promotions: number }> => {
    const nowIso = new Date().toISOString();
    const { data: ended, error } = await supabase.from('products')
        .update({ is_promoted: false })
        .eq('is_promoted', true).not('promoted_until', 'is', null).lt('promoted_until', nowIso)
        .select('id, title, seller_id');
    if (error) console.error('[Promotions] expire products failed:', error.message);

    const { data: promos, error: promoError } = await supabase.from('promotions')
        .update({ status: 'expired', updated_at: nowIso })
        .eq('status', 'active').lt('ends_at', nowIso).select('id');
    if (promoError && promoError.code !== '42P01') console.error('[Promotions] expire rows failed:', promoError.message);

    for (const p of ended ?? []) {
        if (!p.seller_id) continue;
        notify({
            userId: p.seller_id, type: 'promotion_event', title: 'Terminó el destacado de tu anuncio',
            body: p.title, productId: p.id, data: { event: 'ended', productTitle: p.title },
        });
    }
    // Abandoned checkouts: pending for more than a day never charged anyone.
    await supabase.from('promotions').update({ status: 'cancelled', updated_at: nowIso })
        .eq('status', 'pending').lt('created_at', new Date(Date.now() - 24 * 3600_000).toISOString());

    return { products: ended?.length ?? 0, promotions: promos?.length ?? 0 };
};
