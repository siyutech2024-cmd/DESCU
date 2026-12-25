import type { NextFunction, Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { supabase } from '../db/supabase.js';
import { asyncHandler, unauthorized } from '../lib/http.js';
import { autoReviewPendingProducts, recheckRuleApprovedProducts } from '../services/auditService.js';
import { expireUnpaidOrders } from '../services/orderTransitionService.js';
import { autoCompleteOrders } from '../services/autoCompleteService.js';
import { expirePromotions } from '../services/promotionService.js';
import { purgeReviewedIdentityFiles } from '../services/verificationService.js';
import { reconcilePendingPayments } from '../services/paymentReconcileService.js';
import { fillMissingTranslations } from '../services/productTranslation.js';
import { announceChanged, announceNewTexts } from '../services/indexing.js';
import { collectHotWords } from '../services/hotService.js';
import { dailyDraft } from '../services/dailyDraft.js';
import { runDeadlines } from '../services/deadlineService.js';
import { mailWaiting } from '../services/messageNotices.js';
import { recheckRefunds, retryRefunds } from '../services/refundService.js';
import { getReady } from '../services/wholesaleCatalogue.js';

/**
 * Cron job handlers — triggered by an external scheduler holding CRON_SECRET
 * (Vercel Cron in vercel.json sends `Authorization: Bearer $CRON_SECRET`).
 */

const isAuthorizedCron = (req: Request): boolean => {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) return false;
    const authHeader = req.headers.authorization ?? '';
    const expected = `Bearer ${cronSecret}`;
    if (authHeader.length !== expected.length) return false;
    return timingSafeEqual(Buffer.from(authHeader), Buffer.from(expected));
};

/**
 * Only a caller holding CRON_SECRET may run a job. The `x-vercel-cron` header is
 * NOT trusted: any client can set it. Vercel Cron itself sends the secret as a Bearer token.
 */
export const requireCronSecret = (req: Request, _res: Response, next: NextFunction) => {
    if (!isAuthorizedCron(req)) {
        console.warn(`[Cron] Unauthorized access attempt to ${req.path}`);
        return next(unauthorized());
    }
    next();
};

/** Keeps one cron run well inside the function time limit (each item is 1–2 Gemini calls). */
const CRON_REVIEW_BATCH = 25;

/** Auto-review newly listed products (hourly, vercel.json crons). */
export const runAutoReview = asyncHandler(async (req, res) => {
    console.log(`[Cron] Starting auto-review job (${req.method})...`);
    const stats = await autoReviewPendingProducts(CRON_REVIEW_BATCH);
    // Listings the rule check published while AI was down get their real AI audit now.
    const recheck = await recheckRuleApprovedProducts(10);
    // Listings that went live without their translations get them now.
    const translations = await fillMissingTranslations(12).catch(err => { console.error('[Cron] translations failed:', err); return null; });
    // Same payment safety net as the :30 job, so a missed payment is booked within half an hour.
    const reconcile = await reconcilePendingPayments(20).catch(err => { console.error('[Cron] reconcile failed:', err); return null; });
    console.log('[Cron] Auto-review completed:', stats, 'recheck:', recheck, 'translations:', translations, 'reconcile:', reconcile);

    res.json({ success: true, message: 'Auto-review completed', stats, recheck, translations, reconcile, timestamp: new Date().toISOString() });
});

/** What was sent is kept for two months, addresses nobody has used for half a year not at all. */
const tidyNotices = async (): Promise<void> => {
    await supabase.from('notice_log').delete().lt('created_at', new Date(Date.now() - 60 * 86_400_000).toISOString());
    await supabase.from('push_devices').delete().lt('seen_at', new Date(Date.now() - 180 * 86_400_000).toISOString());
};

/**
 * The hourly look at every order that is waiting for something: what ends by itself, what people are reminded of,
 * and refunds that did not go through (domain/deadlines.ts).
 */
export const runExpireOrders = asyncHandler(async (_req, res) => {
    // First ask Stripe about every payment still marked pending, so a paid order is never expired as unpaid.
    const reconcile = await reconcilePendingPayments(40).catch(err => { console.error('[Cron] reconcile failed:', err); return null; });
    const result = await expireUnpaidOrders(200);
    // Same hourly slot: one-sided confirmations past 48 h complete themselves, then everything whose time is up.
    const autoComplete = await autoCompleteOrders(50);
    const deadlines = await runDeadlines().catch(err => { console.error('[Cron] deadlines failed:', err); return null; });
    const refunds = await retryRefunds().catch(err => { console.error('[Cron] refunds failed:', err); return null; });
    const bounced = await recheckRefunds().catch(err => { console.error('[Cron] sent refunds not checked:', err); return null; });
    await tidyNotices().catch(err => console.error('[Cron] notices not tidied:', err));
    // Paid promotions whose window ended are un-pinned in the same run; identity photos past retention are deleted.
    const promotions = await expirePromotions();
    const identityFiles = await purgeReviewedIdentityFiles(20);
    console.log('[Cron] expire-orders:', result, 'reconcile:', reconcile, 'auto-complete:', autoComplete, 'deadlines:', deadlines, 'refunds:', refunds, 'came back:', bounced, 'promotions:', promotions, 'identity:', identityFiles);

    res.json({ success: true, ...result, reconcile, autoComplete, deadlines, refunds, bounced, promotions, identityFiles, timestamp: new Date().toISOString() });
});

/** Every ten minutes: e-mails to people with messages nobody has read. */
export const runNotices = asyncHandler(async (_req, res) => {
    res.json({ success: true, ...await mailWaiting(), timestamp: new Date().toISOString() });
});

/** Tells search engines about every page that changed since the last run, whoever or whatever changed it. */
export const runAnnounce = asyncHandler(async (_req, res) => {
    const announced = await announceChanged(70);
    const texts = await announceNewTexts().catch(err => { console.error('[Cron] new texts:', (err as Error).message); return 0; });
    res.json({ success: true, announced, texts, timestamp: new Date().toISOString() });
});

/** What Mexico searches now, from the public feed of Google Trends (services/hotService.ts). */
export const runHotWords = asyncHandler(async (_req, res) => {
    res.json({ success: true, words: await collectHotWords(), timestamp: new Date().toISOString() });
});

/** One first text a day, kept as a draft (services/dailyDraft.ts). */
export const runDailyDraft = asyncHandler(async (_req, res) => {
    res.json({ success: true, ...await dailyDraft(), timestamp: new Date().toISOString() });
});

/** Adds up what visitors did, puts the goods in order by it, reads the words of new names for the search, and works out the answers that take longest. */
export const runRank = asyncHandler(async (_req, res) => {
    const did: Record<string, unknown> = {};
    // One after the other: each stands on what the one before wrote. One that fails does not stop the others.
    for (const [name, args] of [['events_digest', { p_days: 2 }], ['rank_goods', {}], ['wholesale_learn_words', {}]] as const) {
        const { data, error } = await supabase.rpc(name, args);
        if (error) console.error(`[Cron] ${name}:`, error.message);
        did[name] = error ? 'failed' : data;
    }
    did.ready = await getReady().catch(err => { console.error('[Cron] answers that stand ready:', (err as Error).message); return 'failed'; });
    res.json({ success: true, ...did, timestamp: new Date().toISOString() });
});
