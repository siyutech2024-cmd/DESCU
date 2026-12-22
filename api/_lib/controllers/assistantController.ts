import type { Request } from 'express';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { HttpError, asyncHandler, badRequest, forbidden, notFound, parseBody, parseParams, parseQuery } from '../lib/http.js';
import { isAiConfigured } from '../lib/gemini.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';
import { PRODUCT_LANGUAGES, PRODUCT_MAX_PRICE, ProductIdParamSchema } from '../schemas/products.js';
import { isMissingTable, loadAssistant, type AssistantSettings } from '../services/sellerAssistantService.js';
import { askAboutListing, listingInsights, type InsightProduct } from '../services/listingInsightsService.js';

/** Seller's assistant settings, and what the product page tells buyers about a listing. */

const INSIGHT_COLUMNS = 'id, seller_id, title, title_es, title_en, title_zh, description, price, currency, condition, delivery_type, city, images, status, deleted_at';

const loadPublicListing = async (id: string): Promise<InsightProduct> => {
    const { data, error } = await supabase.from('products').select(INSIGHT_COLUMNS).eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data || data.deleted_at || !['active', 'sold'].includes(data.status)) throw notFound('Product not found');
    return data as InsightProduct;
};

const LanguageQuery = z.object({ lang: z.enum(PRODUCT_LANGUAGES).catch('es') });

/** GET /api/products/:id/insights?lang= — public; stored per listing version, cached at the CDN. */
export const getInsights = asyncHandler<Request>(async (req, res) => {
    const { id } = parseParams(ProductIdParamSchema, req.params);
    const { lang } = parseQuery(LanguageQuery, req.query);
    const insights = await listingInsights(await loadPublicListing(id), lang);
    // Without answers (AI down, first deploy) check again soon; otherwise the listing rarely changes.
    res.set('Cache-Control', insights.answers.length
        ? 'public, s-maxage=3600, stale-while-revalidate=86400'
        : 'public, s-maxage=60');
    res.json(insights);
});

const AskSchema = z.object({ question: z.string().trim().min(3).max(200), language: z.enum(PRODUCT_LANGUAGES).catch('es') });

/** A few questions per person and quarter of an hour, per server instance: enough for a buyer, dull for a bot. */
const ASK_LIMIT = 15;
const ASK_WINDOW_MS = 15 * 60_000;
const asked = new Map<string, number[]>();
export const withinAskLimit = (userId: string, now = Date.now()): boolean => {
    const recent = (asked.get(userId) ?? []).filter(at => now - at < ASK_WINDOW_MS);
    if (recent.length >= ASK_LIMIT) return false;
    if (asked.size > 5000) asked.clear();
    asked.set(userId, [...recent, now]);
    return true;
};

/** POST /api/products/:id/ask { question } — answered from the listing, or `known: false`. */
export const askListing = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { id } = parseParams(ProductIdParamSchema, req.params);
    const { question, language } = parseBody(AskSchema, req.body);
    if (!isAiConfigured()) throw new HttpError(503, 'AI unavailable');
    if (!withinAskLimit(req.user!.id)) throw new HttpError(429, 'Too many questions, try again later');
    res.json(await askAboutListing(await loadPublicListing(id), question, language));
});

const ownListing = async (productId: string, userId: string) => {
    const { data, error } = await supabase.from('products').select('id, seller_id, price, deleted_at').eq('id', productId).maybeSingle();
    if (error) throw error;
    if (!data || data.deleted_at) throw notFound('Product not found');
    if (data.seller_id !== userId) throw forbidden('Only the seller can change the assistant');
    return data;
};

const publicSettings = (s: AssistantSettings) => ({
    enabled: s.enabled, floorPrice: s.floor_price === null ? null : Number(s.floor_price),
    answerQuestions: s.answer_questions, negotiate: s.negotiate, meetupNote: s.meetup_note ?? '',
});

/** GET /api/products/:id/assistant — owner only: the minimum price is private. */
export const getAssistantSettings = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { id } = parseParams(ProductIdParamSchema, req.params);
    await ownListing(id, req.user!.id);
    const { available, settings } = await loadAssistant(id);
    res.json({ available, assistant: settings ? publicSettings(settings) : null });
});

const SettingsSchema = z.object({
    enabled: z.boolean(),
    floorPrice: z.number().positive().max(PRODUCT_MAX_PRICE).nullable(),
    answerQuestions: z.boolean(),
    negotiate: z.boolean(),
    meetupNote: z.string().trim().max(200).default(''),
});

/** PUT /api/products/:id/assistant — owner only. */
export const saveAssistantSettings = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { id } = parseParams(ProductIdParamSchema, req.params);
    const input = parseBody(SettingsSchema, req.body);
    const product = await ownListing(id, req.user!.id);
    if (input.negotiate && input.floorPrice === null) throw badRequest('A minimum price is required to negotiate');
    if (input.floorPrice !== null && input.floorPrice > Number(product.price)) throw badRequest('The minimum cannot be above the asking price');
    const row: AssistantSettings = {
        product_id: id, seller_id: req.user!.id, enabled: input.enabled, floor_price: input.floorPrice,
        answer_questions: input.answerQuestions, negotiate: input.negotiate, meetup_note: input.meetupNote || null,
    };
    const { error } = await supabase.from('listing_assistants')
        .upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: 'product_id' });
    if (isMissingTable(error)) throw new HttpError(503, 'Assistant not available yet');
    if (error) throw error;
    res.json({ available: true, assistant: publicSettings(row) });
});

/** GET /api/assistants — the caller's listings with an assistant: { [productId]: settings }. */
export const listAssistants = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { data, error } = await supabase.from('listing_assistants').select('*').eq('seller_id', req.user!.id).limit(500);
    if (isMissingTable(error)) return res.json({ available: false, assistants: {} });
    if (error) throw error;
    res.json({ available: true, assistants: Object.fromEntries((data ?? []).map(s => [s.product_id, publicSettings(s as AssistantSettings)])) });
});

/** POST /api/products/:id/view — one more view (the app sends it once per visit, never for the owner). */
export const countView = asyncHandler<Request>(async (req, res) => {
    const { id } = parseParams(ProductIdParamSchema, req.params);
    const { error } = await supabase.rpc('bump_product_views', { p_id: id });
    if (error && !isMissingTable(error)) console.error('[Views] failed:', error.message);
    res.status(204).end();
});
