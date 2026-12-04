import { Router } from 'express';
import { FALLBACK_RATES, MARKETS, type MarketCurrency } from '../domain/markets.js';

/** Markets + daily exchange rates (cached in memory and at the CDN for a day). */
export const marketsRouter = Router();

const DAY_MS = 86_400_000;
let cache: { rates: Record<MarketCurrency, number>; fetchedAt: number; source: string } | null = null;

export const loadRates = async (fetchImpl: typeof fetch = fetch) => {
    if (cache && Date.now() - cache.fetchedAt < DAY_MS) return cache;
    try {
        const res = await fetchImpl('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(4000) });
        const body: any = await res.json();
        const r = body?.rates ?? {};
        const rates = Object.fromEntries((Object.keys(FALLBACK_RATES) as MarketCurrency[])
            .map(c => [c, Number(r[c]) > 0 ? Number(r[c]) : FALLBACK_RATES[c]])) as Record<MarketCurrency, number>;
        cache = { rates, fetchedAt: Date.now(), source: 'open.er-api.com' };
    } catch (err) {
        console.error('[FX] rate fetch failed, using fallback:', (err as Error).message);
        cache = cache ?? { rates: FALLBACK_RATES, fetchedAt: Date.now() - DAY_MS + 3_600_000, source: 'fallback' };
    }
    return cache;
};

marketsRouter.get('/api/markets', async (_req, res) => {
    const fx = await loadRates();
    res.set('Cache-Control', 'public, s-maxage=21600, stale-while-revalidate=86400');
    res.json({ markets: Object.values(MARKETS), fx: { base: 'USD', rates: fx.rates, updatedAt: new Date(fx.fetchedAt).toISOString(), source: fx.source } });
});
