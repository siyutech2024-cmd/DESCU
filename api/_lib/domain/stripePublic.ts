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

/**
 * Which kind of Stripe value a string is, judged by its public prefix alone — enough to tell
 * "the wrong thing was pasted into this setting" without ever looking at the secret part.
 */
export type StripeValueKind = 'api_key' | 'publishable_key' | 'webhook_secret' | 'missing' | 'other';
export const stripeValueKind = (value: string | null | undefined): StripeValueKind => {
    const v = String(value ?? '').trim();
    if (!v) return 'missing';
    if (/^(sk|rk)_/.test(v)) return 'api_key';
    if (/^pk_/.test(v)) return 'publishable_key';
    if (/^whsec_/.test(v)) return 'webhook_secret';
    return 'other';
};

export type StripeConfigProblem =
    | 'secret_key_missing' | 'secret_key_is_webhook_secret' | 'secret_key_is_publishable_key' | 'secret_key_unrecognized'
    | 'webhook_secret_missing' | 'webhook_secret_is_api_key' | 'webhook_secret_unrecognized';

/**
 * What is wrong with the Stripe settings, as codes (never values). The classic mistake this
 * catches: the webhook signing secret (whsec_…) pasted into STRIPE_SECRET_KEY, which silently
 * breaks every payment while "a key is configured" still looks true.
 */
export const stripeConfigProblems = (secretKey: string | null | undefined, webhookSecrets: readonly string[]): StripeConfigProblem[] => {
    const problems: StripeConfigProblem[] = [];
    const kind = stripeValueKind(secretKey);
    if (kind === 'missing') problems.push('secret_key_missing');
    else if (kind === 'webhook_secret') problems.push('secret_key_is_webhook_secret');
    else if (kind === 'publishable_key') problems.push('secret_key_is_publishable_key');
    else if (kind === 'other') problems.push('secret_key_unrecognized');

    const kinds = webhookSecrets.map(stripeValueKind);
    if (kinds.length === 0) problems.push('webhook_secret_missing');
    else if (kinds.some(k => k === 'api_key' || k === 'publishable_key')) problems.push('webhook_secret_is_api_key');
    else if (kinds.some(k => k !== 'webhook_secret')) problems.push('webhook_secret_unrecognized');
    return problems;
};
