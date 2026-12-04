import { loadStripe } from '@stripe/stripe-js';

/** Publishable key (safe to ship); one Stripe.js instance for checkout and promotions. */
const STRIPE_KEY = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || 'pk_live_51Sq0FTQ21K2ZcCkTeSAIFszExSoxuA6L5qGSn20wjF1MIyYECOM2O8zZU0YSTFVCQs8RAMiuTeLyyWmr4wv4gtkL00eEWCifnz';

let promise: ReturnType<typeof loadStripe> | null = null;
/** Lazy: Stripe.js is only fetched when a payment form is actually opened. */
export const getStripePromise = () => (promise ??= loadStripe(STRIPE_KEY));

export const STRIPE_APPEARANCE = {
    theme: 'stripe' as const,
    variables: { colorPrimary: '#db2777', borderRadius: '12px', fontFamily: 'Inter, system-ui, sans-serif' },
};
