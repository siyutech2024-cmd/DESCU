import { supabase } from '../db/supabase.js';
import { currentStripeProblems, getStripe, stripePublishableKey, stripeWebhookSecrets } from '../lib/stripe.js';
import { asyncHandler } from '../lib/http.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import { stripeAccountFromKey, stripeKeyMode } from '../domain/stripePublic.js';

/**
 * GET /api/admin/stripe-status — read-only health report for payments.
 *
 * Answers, without exposing any secret: which Stripe account the server charges, whether
 * the app's publishable key belongs to that same account, whether the account can take
 * payments and pay out, and whether Stripe is set up to tell us about payments (webhook).
 * Every Stripe call here is a read.
 */
export const PAYMENT_EVENT = 'payment_intent.succeeded';
const OUR_WEBHOOK_PATHS = ['/api/stripe/v2/webhook', '/api/payment/webhook'];

export interface StripeCheck { id: 'secret_key' | 'same_account' | 'live_mode' | 'charges' | 'payouts' | 'webhook_secret' | 'payment_webhook'; ok: boolean }

/** Pass/fail per requirement; the admin page words them (so they follow the admin's language). */
export const summarizeChecks = (r: {
    secretKeySet: boolean; accountId: string | null; chargesEnabled: boolean | null; payoutsEnabled: boolean | null;
    publishableAccount: string | null; secretMode: string | null; publishableMode: string | null;
    webhookSecrets: number; paymentWebhook: boolean | null; problems?: readonly string[];
}): StripeCheck[] => [
    { id: 'secret_key', ok: r.secretKeySet && !!r.accountId },
    { id: 'same_account', ok: !!r.accountId && r.accountId === r.publishableAccount },
    { id: 'live_mode', ok: r.secretMode === 'live' && r.publishableMode === 'live' },
    { id: 'charges', ok: r.chargesEnabled === true },
    { id: 'payouts', ok: r.payoutsEnabled === true },
    // Configured AND a signing secret (an API key pasted here would count as "configured").
    { id: 'webhook_secret', ok: r.webhookSecrets > 0 && !(r.problems ?? []).some(p => p.startsWith('webhook_secret')) },
    { id: 'payment_webhook', ok: r.paymentWebhook === true },
];

export const getStripeStatus = asyncHandler<AdminRequest>(async (_req, res) => {
    const secretKey = process.env.STRIPE_SECRET_KEY?.trim() ?? '';
    const problems = currentStripeProblems();
    const publishableKey = stripePublishableKey();
    const publishableAccount = stripeAccountFromKey(publishableKey);

    let account: Record<string, unknown> | null = null;
    let accountError: string | null = null;
    let balance: { currency: string; available: number; pending: number }[] = [];
    let endpoints: { url: string; status: string; events: string[]; pointsHere: boolean; coversPayments: boolean; connect: boolean }[] = [];
    let webhookError: string | null = null;

    if (secretKey) {
        try {
            const a = await getStripe().accounts.retrieve();
            account = {
                id: a.id, country: a.country, defaultCurrency: a.default_currency,
                chargesEnabled: a.charges_enabled, payoutsEnabled: a.payouts_enabled, detailsSubmitted: a.details_submitted,
                name: a.business_profile?.name ?? a.settings?.dashboard?.display_name ?? null,
            };
        } catch (err: any) {
            accountError = err?.message ?? String(err);
            // A restricted key may not read the account object; the key itself still names its account.
            const fromKey = stripeAccountFromKey(secretKey);
            if (fromKey) account = { id: fromKey, country: null, defaultCurrency: null, chargesEnabled: null, payoutsEnabled: null, detailsSubmitted: null, name: null };
        }
        try {
            const b = await getStripe().balance.retrieve();
            const byCurrency = new Map<string, { available: number; pending: number }>();
            for (const x of b.available) byCurrency.set(x.currency, { available: x.amount / 100, pending: 0 });
            for (const x of b.pending) byCurrency.set(x.currency, { available: byCurrency.get(x.currency)?.available ?? 0, pending: x.amount / 100 });
            balance = [...byCurrency].map(([currency, v]) => ({ currency: currency.toUpperCase(), ...v }));
        } catch { /* balance is informational */ }
        try {
            const list = await getStripe().webhookEndpoints.list({ limit: 100 });
            endpoints = list.data.map(e => {
                const pointsHere = OUR_WEBHOOK_PATHS.some(p => e.url.includes('descu.ai') && e.url.endsWith(p));
                const events = e.enabled_events ?? [];
                return {
                    url: e.url, status: e.status, events: events.slice(0, 30), pointsHere,
                    coversPayments: events.includes('*') || events.includes(PAYMENT_EVENT),
                    connect: !!e.application,
                };
            });
        } catch (err: any) {
            webhookError = err?.message ?? String(err);
        }
    }

    const { count: eventsProcessed } = await supabase.from('stripe_events').select('event_id', { count: 'exact', head: true });
    const { data: lastEvent } = await supabase.from('stripe_events').select('event_type, created_at').order('created_at', { ascending: false }).limit(1).maybeSingle();

    const paymentWebhook = webhookError ? null : endpoints.some(e => e.pointsHere && e.status === 'enabled' && e.coversPayments && !e.connect);
    const checks = summarizeChecks({
        secretKeySet: !!secretKey, accountId: (account?.id as string) ?? null,
        chargesEnabled: (account?.chargesEnabled as boolean | null) ?? null, payoutsEnabled: (account?.payoutsEnabled as boolean | null) ?? null,
        publishableAccount, secretMode: stripeKeyMode(secretKey), publishableMode: stripeKeyMode(publishableKey),
        webhookSecrets: stripeWebhookSecrets().length, paymentWebhook, problems,
    });

    res.json({
        ok: checks.every(c => c.ok),
        checks,
        problems,
        mode: { secret: stripeKeyMode(secretKey), publishable: stripeKeyMode(publishableKey) },
        webhookSecrets: stripeWebhookSecrets().length,
        account, accountError,
        publishableKeyAccount: publishableAccount,
        balance,
        webhook: { endpoints, error: webhookError, eventsProcessed: eventsProcessed ?? 0, lastEvent: lastEvent ?? null },
    });
});
