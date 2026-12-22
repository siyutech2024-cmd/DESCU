import { loadStripe, type Stripe } from '@stripe/stripe-js';
import { DEFAULT_STRIPE_PUBLISHABLE_KEY } from '../../api/_lib/domain/stripePublic';
import { api } from '@/lib/api/client';

/**
 * One Stripe.js instance for checkout and promotions, loaded only when a payment form opens.
 *
 * The publishable key comes from the API (GET /api/stripe/config), i.e. from the same
 * deployment that holds the secret key, so the two can never point at different Stripe
 * accounts. The key baked into the build is only the fallback when that call fails.
 */
const BUILD_KEY = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || DEFAULT_STRIPE_PUBLISHABLE_KEY;

let promise: Promise<Stripe | null> | null = null;
export const getStripePromise = (): Promise<Stripe | null> =>
    (promise ??= api.get<{ publishableKey?: string }>('/api/stripe/config')
        .then(cfg => (cfg?.publishableKey && /^pk_(live|test)_/.test(cfg.publishableKey) ? cfg.publishableKey : BUILD_KEY))
        .catch(() => BUILD_KEY)
        .then(key => loadStripe(key)));

export const STRIPE_APPEARANCE = {
    theme: 'stripe' as const,
    variables: { colorPrimary: '#16131a', colorText: '#16131a', colorDanger: '#b91c1c', borderRadius: '16px', fontFamily: 'system-ui, sans-serif', fontSizeBase: '16px' },
};
