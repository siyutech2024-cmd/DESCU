import { Router } from 'express';
import { supabase, isSupabaseConfigured } from '../db/supabase.js';
import { isGeminiConfigured, isOpenAiConfigured, lastGeminiModel } from '../lib/gemini.js';

/** Diagnostics / health endpoints. */
export const systemRouter = Router();
const router = systemRouter;

/**
 * Build/deploy identifier, cheaply: the commit Vercel deployed, else the npm
 * package version when started via `npm run server`, else 'dev'.
 */
const resolveVersion = (): string =>
    process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7)
    || process.env.npm_package_version
    || 'dev';

/**
 * Liveness + configuration check. Reports only whether each integration's
 * env var is present — never values, never filesystem contents.
 */
router.get('/api/health', async (_req, res) => {
    res.json({
        ok: true,
        version: resolveVersion(),
        services: {
            supabase: isSupabaseConfigured(),
            stripe: !!process.env.STRIPE_SECRET_KEY,
            gemini: isGeminiConfigured(),
            openai: isOpenAiConfigured(),
            cron: !!process.env.CRON_SECRET,
        },
        review: await reviewBacklog(),
        geminiModel: lastGeminiModel(),
    });
});

/**
 * How stale the AI review queue is. A stopped scheduler shows up here as a growing
 * oldestPendingMinutes instead of going unnoticed for months.
 */
const reviewBacklog = async (): Promise<{ pending: number; oldestPendingMinutes: number | null } | null> => {
    if (!isSupabaseConfigured()) return null;
    try {
        const { data, count, error } = await supabase
            .from('products')
            .select('created_at', { count: 'exact' })
            .eq('status', 'pending_review')
            .is('deleted_at', null)
            .order('created_at', { ascending: true })
            .limit(1);
        if (error) return null;
        const oldest = data?.[0]?.created_at ? Date.parse(data[0].created_at) : NaN;
        return { pending: count ?? 0, oldestPendingMinutes: Number.isFinite(oldest) ? Math.round((Date.now() - oldest) / 60000) : null };
    } catch {
        return null;
    }
};

router.get('/', (_req, res) => {
    res.send('DESCU API');
});
