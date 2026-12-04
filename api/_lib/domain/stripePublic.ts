/**
 * Stripe values that are public by design (shipped to every browser).
 * Shared by the API and the app so both always talk about the same Stripe account.
 */

/** Publishable key used when no STRIPE_PUBLISHABLE_KEY / VITE_STRIPE_PUBLISHABLE_KEY is configured. */
export const DEFAULT_STRIPE_PUBLISHABLE_KEY = 'pk_live_51Sq0FTQ21K2ZcCkTeSAIFszExSoxuA6L5qGSn20wjF1MIyYECOM2O8zZU0YSTFVCQs8RAMiuTeLyyWmr4wv4gtkL00eEWCifnz';

/**
 * Stripe API keys carry their account: `pk_live_5` + the 16 characters that follow `acct_`.
 * Returns e.g. `acct_1Sq0FTQ21K2ZcCkT`, or null when the key does not have that shape.
 */
export const stripeAccountFromKey = (key: string | null | undefined): string | null => {
    const m = /^(?:pk|sk|rk)_(?:live|test)_5([A-Za-z0-9]{16})/.exec(String(key ?? '').trim());
    return m ? `acct_${m[1]}` : null;
};

export const stripeKeyMode = (key: string | null | undefined): 'live' | 'test' | null => {
    const m = /^(?:pk|sk|rk)_(live|test)_/.exec(String(key ?? '').trim());
    return m ? (m[1] as 'live' | 'test') : null;
};
