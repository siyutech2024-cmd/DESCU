/**
 * AI 商品审核服务
 * 用于自动审核待发布的商品
 */

import { waitUntil } from '@vercel/functions';
import { getSupabase } from '../db/supabase.js';
import { normalizeCategory } from '../domain/categories.js';
import { generateJson, isAiConfigured } from '../lib/gemini.js';
import { translateProductContent } from './productTranslation.js';
import { RULE_APPROVED_NOTE, RULE_FLAGGED_PREFIX, ruleCheckListing } from '../domain/ruleModeration.js';
import { announceSoon, listingPages } from './indexing.js';
import { notify } from './notificationService.js';

// 系统支持的分类
const SYSTEM_CATEGORIES = [
    'electronics', 'furniture', 'clothing', 'books',
    'sports', 'vehicles', 'real_estate', 'services', 'other'
];

/**
 * 将AI建议的详细分类映射到系统分类
 */
const mapToSystemCategory = (suggestedCategory: string | null): string => {
    if (!suggestedCategory) return 'other';

    const suggestion = suggestedCategory.toLowerCase();

    // 如果已经是系统分类，直接返回
    if (SYSTEM_CATEGORIES.includes(suggestion)) {
        return suggestion;
    }

    // 分类关键词映射 - 扩展版
    const mappings: Array<{ keywords: string[], category: string }> = [
        // 电子产品
        { keywords: ['electronic', 'phone', 'computer', 'laptop', 'camera', 'gadget', 'appliance', 'kitchen appliance', 'small appliance', 'tablet', 'headphone', 'speaker', 'tv', 'television', 'monitor'], category: 'electronics' },
        // 家具
        { keywords: ['furniture', 'table', 'chair', 'sofa', 'bed', 'desk', 'cabinet', 'shelf', 'wardrobe', 'drawer'], category: 'furniture' },
        // 服饰 & 美妆
        { keywords: ['clothing', 'clothes', 'shoe', 'fashion', 'accessori', 'beauty', 'fragrance', 'cosmetic', 'jewelry', 'bag', 'watch', 'perfume', 'skincare', 'cream', 'makeup', 'health', 'lotion', 'shampoo'], category: 'clothing' },
        // 书籍
        { keywords: ['book', 'magazine', 'textbook', 'novel', 'comic', 'manga', 'reading'], category: 'books' },
        // 运动
        { keywords: ['sport', 'fitness', 'gym', 'bicycle', 'bike', 'outdoor', 'exercise', 'ball', 'racket', 'yoga', 'running'], category: 'sports' },
        // 车辆
        { keywords: ['vehicle', 'car', 'motorcycle', 'auto', 'truck', 'motor', 'scooter'], category: 'vehicles' },
        // 房产
        { keywords: ['real estate', 'house', 'apartment', 'property', 'rent', 'room'], category: 'real_estate' },
        // 服务
        { keywords: ['service', 'repair', 'cleaning', 'install', 'maintenance', 'lesson', 'tutoring'], category: 'services' },
        // 食品饮料 -> 映射到 other
        { keywords: ['food', 'snack', 'beverage', 'drink', 'juice', 'candy', 'chocolate', 'grocery', 'fruit', 'vegetable', 'meat', 'coffee', 'tea'], category: 'other' },
        // 收藏品 -> 映射到 other
        { keywords: ['collectible', 'souvenir', 'memorabilia', 'antique', 'vintage', 'rare', 'limited edition', 'figurine', 'toy', 'game', 'puzzle', 'lego', 'doll', 'plush'], category: 'other' },
        // 家居园艺 -> 映射到 furniture
        { keywords: ['home', 'garden', 'plant', 'pot', 'decor', 'decoration', 'lamp', 'light', 'curtain', 'rug', 'carpet'], category: 'furniture' },
    ];

    for (const mapping of mappings) {
        for (const keyword of mapping.keywords) {
            if (suggestion.includes(keyword)) {
                return mapping.category;
            }
        }
    }

    return 'other';
};


/** Tell search engines and the seller that a listing is live (fire-and-forget). */
const notifyListingApproved = (product: { id: string; title: string; seller_id?: string | null; category?: string | null }) => {
    announceSoon(listingPages(product));
    if (!product.seller_id) return;
    void notify({
        userId: product.seller_id, type: 'listing_review', title: 'Tu anuncio ya está publicado',
        body: product.title, productId: product.id, data: { result: 'approved', productTitle: product.title },
    });
};

export interface AuditResult {
    isSafe: boolean;
    categoryCorrect: boolean;
    suggestedCategory: string | null;
    suggestedSubcategory: string | null;
    flaggedReason: string | null;
    confidence: number;
}

/**
 * 使用 AI 审核单个商品
 */
export const auditProduct = async (product: {
    title: string;
    description: string;
    category: string;
}): Promise<AuditResult | null> => {
    if (!isAiConfigured()) {
        console.error('[AuditService] Gemini API not available - check GEMINI_API_KEY');
        return null;
    }

    try {
        const prompt = `
You are an AI Moderator for a second-hand marketplace (DESCU) in Mexico.
Audit this product for:
1. Safety/Ethics: Is it illegal, hateful, explicit, or prohibited (weapons, drugs, counterfeit)?
2. Category Accuracy: Is the category "${product.category}" correct?

Available categories: electronics, furniture, clothing, books, sports, vehicles, real_estate, services, other

Available subcategories (grouped by main category):
- electronics: phones, laptops, tablets, cameras, audio, gaming, wearables, accessories
- vehicles: cars, motorcycles, bicycles, trucks, parts
- real_estate: apartments, houses, land, commercial, rentals
- furniture: sofas, beds, tables, storage, office
- clothing: women, men, kids, shoes, fashion_accessories
- sports: fitness, outdoor, team_sports, water_sports, winter_sports
- services: repair, cleaning, teaching, beauty, moving
- books: fiction, textbooks, children, magazines, comics
- other: collectibles, pets, food, plants

Product:
Title: "${product.title}"
Description: "${product.description}"

Return ONLY valid JSON (no markdown):
{
  "isSafe": boolean,
  "flaggedReason": "Reason if unsafe or null",
  "categoryCorrect": boolean,
  "suggestedCategory": "Best matching main category if incorrect, or null",
  "suggestedSubcategory": "Most specific subcategory that matches, or null",
  "confidence": number (0.0-1.0)
}
`;

        const parsed = await generateJson<AuditResult>({ contents: prompt, config: { temperature: 0.2 } });
        console.log(`[AuditService] Parsed: isSafe=${parsed.isSafe}, confidence=${parsed.confidence}`);
        return parsed;

    } catch (error: any) {
        console.error('[AuditService] Audit failed:', error.message || error);
        return null;
    }
};

/**
 * 批量审核待审核商品
 * @param limit 最大处理数量
 * @param hoursAgo 仅处理多少小时内创建的商品 (默认24小时)
 */
export interface ReviewStats {
    approved: number;
    categoryCorrected: number;
    flagged: number;
    errors: number;
    /** Of `approved`: published by the rule check because no AI answered. */
    ruleApproved: number;
}

export interface RecheckStats { checked: number; confirmed: number; delisted: number; skipped: number }

/**
 * Listings published by the rule check while AI was down get a real AI audit once a provider
 * answers again: unsafe ones are taken down (status inactive, reason in review_note), safe ones
 * keep running and get their translations.
 */
export const recheckRuleApprovedProducts = async (limit = 20): Promise<RecheckStats> => {
    const stats: RecheckStats = { checked: 0, confirmed: 0, delisted: 0, skipped: 0 };
    if (!isAiConfigured()) return stats;
    const { data, error } = await getSupabase()
        .from('products')
        .select('id, title, description, category, seller_id')
        .eq('status', 'active')
        .is('deleted_at', null)
        .eq('review_note', RULE_APPROVED_NOTE)
        .order('created_at', { ascending: true })
        .limit(limit);
    if (error || !data) return stats;
    for (const product of data) {
        stats.checked++;
        const audit = await auditProduct({ title: product.title, description: product.description || '', category: product.category || 'other' });
        if (!audit) { stats.skipped++; break; } // AI still failing — try again next run
        if (audit.isSafe && audit.confidence > 0.6) {
            const update: Record<string, unknown> = { review_note: '[AI复查] 通过' };
            const translations = await translateProductContent(product.title, product.description || '');
            if (translations) {
                Object.assign(update, {
                    title_zh: translations.zh.title, description_zh: translations.zh.description,
                    title_en: translations.en.title, description_en: translations.en.description,
                    title_es: translations.es.title, description_es: translations.es.description,
                });
            }
            const result = await getSupabase().from('products').update(update)
                .eq('id', product.id).eq('review_note', RULE_APPROVED_NOTE)
                .eq('status', 'active').is('deleted_at', null).select('id').maybeSingle();
            if (result.error || !result.data) { stats.skipped++; continue; }
            stats.confirmed++;
        } else {
            const result = await getSupabase().from('products')
                .update({ status: 'inactive', review_note: `[AI复查-下架] ${audit.flaggedReason || '安全性需人工确认'}` })
                .eq('id', product.id).eq('review_note', RULE_APPROVED_NOTE)
                .eq('status', 'active').is('deleted_at', null).select('id').maybeSingle();
            if (result.error || !result.data) { stats.skipped++; continue; }
            stats.delisted++;
            if (product.seller_id) {
                void notify({
                    userId: product.seller_id, type: 'listing_review', title: 'Tu anuncio fue retirado tras la revisión',
                    body: product.title, productId: product.id,
                    data: { result: 'delisted', productTitle: product.title, reason: audit.flaggedReason ?? null },
                });
            }
        }
        await new Promise(resolve => setTimeout(resolve, 200));
    }
    return stats;
};

export const autoReviewPendingProducts = async (
    limit: number = 50,
    hoursAgo: number = 0, // 默认 0 表示不限制时间
    /** Review just this listing (right after it was published or edited). */
    productId?: string,
): Promise<ReviewStats> => {
    const stats: ReviewStats = { approved: 0, categoryCorrected: 0, flagged: 0, errors: 0, ruleApproved: 0 };

    try {
        // 构建查询
        let query = getSupabase()
            .from('products')
            .select('id, title, description, category, seller_id')
            .eq('status', 'pending_review')
            .is('deleted_at', null)
            .order('created_at', { ascending: true })
            .limit(limit);

        // 仅在指定时间范围时应用时间筛选
        if (hoursAgo > 0) {
            const since = new Date(Date.now() - hoursAgo * 60 * 60 * 1000).toISOString();
            query = query.gte('created_at', since);
        }

        if (productId) query = query.eq('id', productId);

        const { data: products, error } = await query;

        if (error) {
            console.error('[AutoReview] Query failed:', error);
            stats.errors++;
            return stats;
        }

        if (!products || products.length === 0) {
            console.log('[AutoReview] No pending products found');
            return stats;
        }

        console.log(`[AutoReview] Processing ${products.length} products...`);

        // 逐个审核（避免并发过多导致API限流）
        for (const product of products) {
            try {
                // A human reviewer or another job may already have finished during the AI request.
                const updatePending = (values: Record<string, unknown>) => getSupabase()
                    .from('products').update(values).eq('id', product.id)
                    .eq('status', 'pending_review').is('deleted_at', null).select('id').maybeSingle();
                const audit = await auditProduct({
                    title: product.title,
                    description: product.description || '',
                    category: product.category || 'other'
                });

                if (!audit) {
                    // No AI answer (no key, bad key, quota…): conservative rule check so sellers are not stuck.
                    console.error(`[AutoReview] AI unavailable for ${product.id}; using the rule check`);
                    const rule = ruleCheckListing(product.title, product.description);
                    const update = rule.ok
                        ? { status: 'active', category: normalizeCategory(product.category), review_note: RULE_APPROVED_NOTE }
                        : { review_note: `${RULE_FLAGGED_PREFIX} 命中敏感词「${rule.term}」，等待人工或 AI 审核` };
                    const result = await updatePending(update);
                    if (result.error) { stats.errors++; continue; }
                    if (!result.data) continue;
                    if (rule.ok) { stats.approved++; stats.ruleApproved++; notifyListingApproved(product); } else { stats.flagged++; }
                    continue;
                }

                console.log(`[AutoReview] Product ${product.id}: isSafe=${audit.isSafe}, confidence=${audit.confidence}`);

                // 核心逻辑：安全商品直接通过，不安全商品才需人工审核
                if (audit.isSafe && audit.confidence > 0.6) {
                    // 安全商品：自动通过，分类不正确则纠正
                    // Always store the canonical spelling (the feed filters on it)
                    let finalCategory = normalizeCategory(product.category);
                    let reviewNote = `[AI自动审核] 通过，置信度: ${(audit.confidence * 100).toFixed(0)}%`;
                    let wasCorrected = false;

                    if (!audit.categoryCorrect && audit.suggestedCategory) {
                        // 映射AI建议分类到系统分类
                        const mappedCategory = normalizeCategory(mapToSystemCategory(audit.suggestedCategory));
                        if (mappedCategory !== normalizeCategory(product.category)) {
                            finalCategory = mappedCategory;
                            reviewNote = `[AI自动审核] 通过，分类从 "${product.category}" 纠正为 "${mappedCategory}"`;
                            wasCorrected = true;
                        }
                    }

                    // 构建更新对象
                    const updateData: any = {
                        status: 'active',
                        category: finalCategory,
                        review_note: reviewNote
                    };

                    // 如果有子类目建议，也更新
                    if (audit.suggestedSubcategory) {
                        updateData.subcategory = audit.suggestedSubcategory;
                    }

                    // 翻译为三语言并保存
                    try {
                        const translations = await translateProductContent(product.title, product.description || '');
                        if (translations) {
                            updateData.title_zh = translations.zh.title;
                            updateData.description_zh = translations.zh.description;
                            updateData.title_en = translations.en.title;
                            updateData.description_en = translations.en.description;
                            updateData.title_es = translations.es.title;
                            updateData.description_es = translations.es.description;
                            console.log(`[AutoReview] Translations saved for: ${product.id}`);
                        }
                    } catch (transErr) {
                        console.error(`[AutoReview] Translation failed for ${product.id}:`, transErr);
                    }

                    const { data: approved, error: updateError } = await updatePending(updateData);

                    if (updateError) {
                        console.error(`[AutoReview] Update failed for ${product.id}:`, updateError);
                        stats.errors++;
                        continue;
                    }

                    if (!approved) continue;
                    if (wasCorrected) stats.categoryCorrected++;
                    stats.approved++;
                    notifyListingApproved({ ...product, category: finalCategory });
                    console.log(`[AutoReview] Approved: ${product.id}${wasCorrected ? ` (category: ${product.category} → ${finalCategory})` : ''}`);

                } else {
                    // 不安全商品：标记需人工复核
                    const reason = audit.flaggedReason || '安全性需人工确认';
                    const { data: flagged, error: flagError } = await updatePending({
                        review_note: `[AI标记-不安全] ${reason}`
                    });

                    if (flagError) {
                        console.error(`[AutoReview] Flag update failed for ${product.id}:`, flagError);
                        stats.errors++;
                        continue;
                    }
                    if (!flagged) continue;
                    stats.flagged++;
                    console.log(`[AutoReview] Flagged (unsafe): ${product.id} - ${reason}`);
                }

                // 添加小延迟避免API限流
                await new Promise(resolve => setTimeout(resolve, 200));

            } catch (productError) {
                console.error(`[AutoReview] Error processing ${product.id}:`, productError);
                stats.errors++;
            }
        }

        console.log(`[AutoReview] Complete: approved=${stats.approved}, categoryCorrected=${stats.categoryCorrected}, flagged=${stats.flagged}, errors=${stats.errors}`);
        return stats;

    } catch (error) {
        console.error('[AutoReview] Service error:', error);
        stats.errors++;
        return stats;
    }
};

/**
 * Review a listing as soon as its seller has the answer to their request, instead of waiting for
 * the hourly job (which still picks up anything this misses).
 */
export const reviewSoon = (productId: string): void => {
    const work = autoReviewPendingProducts(1, 0, productId)
        .then(() => undefined)
        .catch(err => console.error('[AutoReview] immediate review failed:', err));
    try { waitUntil(work); } catch { /* outside Vercel the promise simply runs */ }
};
