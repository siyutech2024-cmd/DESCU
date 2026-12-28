import { supabase } from '../db/supabase.js';
import { SYSTEM_SENDER } from '../domain/chatMessages.js';
import type { ListingAnalysis } from '../domain/listingAnalysis.js';
import { asyncHandler, notFound, parseBody, parseParams } from '../lib/http.js';
import { later } from '../lib/later.js';
import { isUuid } from '../lib/uuid.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import { AdminMessageSchema, AiTestSchema, ConversationIdParamSchema } from '../schemas/admin.js';
import { autoReviewPendingProducts } from '../services/auditService.js';
import { deliver } from '../services/noticeDelivery.js';
import { readListingPhotos } from '../services/photoReading.js';
import { understandWith } from '../services/searchUnderstanding.js';
import { claudeFamily } from '../lib/claude.js';
import { isAiConfigured as isAnyAiConfigured, lastGeminiModel, geminiModelChain, openAiModels, photoModels, quickModels, servedModels } from '../lib/gemini.js';
import { logAdminAction } from './adminController.js';

/**
 * Admin system endpoints: manual AI review trigger, AI/cron configuration status,
 * and posting a system message into any conversation (admins are not participants,
 * so they cannot go through /api/messages).
 */

const AI_REVIEW_BATCH_SIZE = 50;

const isAiConfigured = isAnyAiConfigured;

/** POST /api/admin/trigger-review — run one batch of the AI product review now. */
export const triggerAiReview = asyncHandler<AdminRequest>(async (req, res) => {
    console.log('[Admin] Manual AI review triggered by admin:', req.admin?.id);
    const stats = await autoReviewPendingProducts(AI_REVIEW_BATCH_SIZE);
    console.log('[Admin] Manual AI review completed:', stats);

    res.json({ success: true, message: 'AI review completed', stats, timestamp: new Date().toISOString() });
});

/** GET /api/admin/ai-status */
export const getAiStatus = asyncHandler<AdminRequest>(async (_req, res) => {
    const aiConfigured = isAiConfigured();
    const cronConfigured = !!process.env.CRON_SECRET;

    const { count, error } = await supabase
        .from('products')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'pending_review').is('deleted_at', null);
    if (error) throw error;

    res.json({
        aiConfigured,
        cronConfigured,
        pendingReviewCount: count || 0,
        models: geminiModelChain(),
        lastWorkingModel: lastGeminiModel(),
        openAiModels: openAiModels(),
        quickModels: quickModels(),
        photoModels: photoModels(),
        openAiAvailableModels: [...claudeFamily(), ...(await servedModels()).slice(0, 200)],
        message: aiConfigured
            ? 'AI service is configured and ready'
            : 'GEMINI_API_KEY is not configured - AI review will not work',
    });
});

/** POST /api/admin/ai-test — one real question to one model: does it answer, how fast, what does it say. */
export const testAiModel = asyncHandler<AdminRequest>(async (req, res) => {
    const { model, photo, think } = parseBody(AiTestSchema, req.body);
    const start = Date.now();
    const problemOf = (error: unknown) => String((error as Error)?.message ?? error).slice(0, 200);
    if (photo) {
        let nameMs = 0, seen: ListingAnalysis | null = null;
        const problem = await readListingPhotos({ photos: [photo], language: 'zh', currency: 'MXN' }, (part, read) => {
            if (part === 'name') nameMs = Date.now() - start;
            seen = read ?? seen;
        }, { model, effort: think ? 'light' : 'quick' });
        res.json({ model, ms: Date.now() - start, nameMs, ok: !!seen, seen, problem: problem ? problemOf(problem) : undefined });
        return;
    }
    try {
        const answer = await understandWith(model, '想给八岁的女儿买个生日礼物，她喜欢画画，五百块以内', 'zh');
        res.json({ model, ms: Date.now() - start, ok: !!answer, answer });
    } catch (error) {
        res.json({ model, ms: Date.now() - start, ok: false, problem: problemOf(error) });
    }
});

/** POST /api/admin/conversations/:id/messages — admin posts a system message into a conversation. */
export const sendAdminMessage = asyncHandler<AdminRequest>(async (req, res) => {
    const { id } = parseParams(ConversationIdParamSchema, req.params);
    const { text } = parseBody(AdminMessageSchema, req.body);

    const { data: conversation, error: convError } = await supabase
        .from('conversations').select('id, product_id, user1_id, user2_id').eq('id', id).maybeSingle();
    if (convError) throw convError;
    if (!conversation) throw notFound('Conversation not found');

    const { data: message, error } = await supabase
        .from('messages')
        // From DESCU, not from the person who typed it: it waits for both people.
        .insert([{ conversation_id: id, sender_id: SYSTEM_SENDER, message_type: 'system', text, is_read: false }])
        .select()
        .single();
    if (error) throw error;

    await supabase.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', id);
    later('Note from support', () => deliver([conversation.user1_id, conversation.user2_id].filter(isUuid).map(userId => ({
        userId, kind: 'support', path: `/chat/${id}`, tag: `chat:${id}`, mail: true,
        say: {
            es: { title: 'DESCU te escribió', text: text.slice(0, 300), button: 'Abrir el chat' },
            en: { title: 'DESCU wrote to you', text: text.slice(0, 300), button: 'Open the chat' },
            zh: { title: 'DESCU 给你发了消息', text: text.slice(0, 300), button: '打开聊天' },
        },
    }))));
    if (req.admin) await logAdminAction(req.admin.id, req.admin.email, 'message', 'conversation', id, { text: text.slice(0, 500) });

    res.status(201).json(message);
});
