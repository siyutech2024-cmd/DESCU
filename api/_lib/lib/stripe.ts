import Stripe from 'stripe';
import { DEFAULT_STRIPE_PUBLISHABLE_KEY, stripeConfigProblems, stripeValueKind, type StripeConfigProblem } from '../domain/stripePublic.js';

/** Pinned API version shared by every Stripe call in the backend. */
export const STRIPE_API_VERSION = '2024-12-18.acacia';

let instance: Stripe | null = null;

/**
 * Lazily construct the shared Stripe client.
 * Throws a clear error at call time (not at import time) when the secret key
 * is missing, so the API can boot locally without Stripe configured.
 */
export const getStripe = (): Stripe => {
    if (!instance) {
        const key = process.env.STRIPE_SECRET_KEY?.trim();
        if (!key) {
            throw new Error('Stripe not configured: set STRIPE_SECRET_KEY');
        }
        // Fail with the real reason instead of Stripe's generic "Invalid API Key".
        const kind = stripeValueKind(key);
        if (kind === 'webhook_secret' || kind === 'publishable_key') {
            throw new Error(`Stripe not configured: STRIPE_SECRET_KEY holds a ${kind === 'webhook_secret' ? 'webhook signing secret (whsec_…)' : 'publishable key (pk_…)'}, not the secret API key (sk_… or rk_…)`);
        }
        instance = new Stripe(key, { apiVersion: STRIPE_API_VERSION as any });
    }
    return instance;
};

/**
 * The publishable key that belongs with STRIPE_SECRET_KEY. The app asks the API for it at
 * runtime (GET /api/stripe/config), so switching Stripe accounts is an env change only.
 */
export const stripePublishableKey = (): string =>
    (process.env.STRIPE_PUBLISHABLE_KEY || process.env.VITE_STRIPE_PUBLISHABLE_KEY || '').trim() || DEFAULT_STRIPE_PUBLISHABLE_KEY;

/**
 * Signing secrets accepted for webhooks. STRIPE_WEBHOOK_SECRET may hold several secrets
 * separated by commas or spaces (one per Stripe endpoint: "your account" events and
 * "connected accounts" events each have their own).
 */
export const stripeWebhookSecrets = (): string[] =>
    [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_WEBHOOK_SECRET_2]
        .flatMap(v => String(v ?? '').split(/[\s,]+/))
        .map(v => v.trim())
        .filter(Boolean);

/** Problems with the Stripe settings of this deployment, as codes (see stripeConfigProblems). */
export const currentStripeProblems = (): StripeConfigProblem[] =>
    stripeConfigProblems(process.env.STRIPE_SECRET_KEY, stripeWebhookSecrets());
