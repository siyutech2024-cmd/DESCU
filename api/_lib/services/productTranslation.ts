import { supabase } from '../db/supabase.js';
import { generateJson, isAiConfigured } from '../lib/gemini.js';

/** A listing's title/description in the three app languages. */
export interface ProductTranslations {
    zh: { title: string; description: string };
    en: { title: string; description: string };
    es: { title: string; description: string };
}

const LANGS = ['zh', 'en', 'es'] as const;

const isValid = (value: unknown): value is ProductTranslations =>
    !!value && typeof value === 'object'
    && LANGS.every(l => {
        const v = (value as Record<string, { title?: unknown }>)[l];
        return !!v && typeof v.title === 'string' && v.title.trim() !== '';
    });

/**
 * Translate one listing into zh/en/es. Used by the hourly AI review and the admin
 * batch-translate endpoint. Returns null (never throws) when Gemini is unavailable
 * or the answer is malformed, so a translation failure never blocks a review.
 */
export const translateProductContent = async (title: string, description: string): Promise<ProductTranslations | null> => {
    if (!isAiConfigured()) return null;
    const prompt = `Translate the following second-hand marketplace listing into Chinese (simplified), English and Spanish (Mexico).
Keep brand and model names as they are. Return ONLY JSON in exactly this shape:
{"zh":{"title":"","description":""},"en":{"title":"","description":""},"es":{"title":"","description":""}}

Title: ${title}
Description: ${description}`;
    try {
        const result = await generateJson<ProductTranslations>({ contents: prompt, config: { temperature: 0.2 } }, 'quick');
        if (!isValid(result)) {
            console.error('[Translation] Malformed translation result');
            return null;
        }
        for (const l of LANGS) result[l].description = typeof result[l].description === 'string' ? result[l].description : '';
        return result;
    } catch (error) {
        console.error('[Translation] Failed:', (error as Error)?.message ?? error);
        return null;
    }
};

const MISSING_ANY = 'title_es.is.null,title_en.is.null,title_zh.is.null';
const AT_ONCE = 4;

interface Untranslated {
    id: string; title: string; description: string | null;
    title_es: string | null; title_en: string | null; title_zh: string | null;
    description_es: string | null; description_en: string | null; description_zh: string | null;
}

/** Live listings that are still missing a language. */
export const countMissingTranslations = async (): Promise<number> => {
    const { count, error } = await supabase.from('products').select('id', { count: 'exact', head: true })
        .eq('status', 'active').is('deleted_at', null).or(MISSING_ANY);
    if (error) throw error;
    return count ?? 0;
};

/**
 * Translate live listings that went up while the AI was away. Only empty fields are filled: the
 * seller's own text and earlier translations stay as they are. Runs hourly and from the back office.
 */
export const fillMissingTranslations = async (limit: number): Promise<{ translated: number; failed: number }> => {
    const done = { translated: 0, failed: 0 };
    if (!isAiConfigured()) return done;
    const { data, error } = await supabase.from('products')
        .select('id, title, description, title_es, title_en, title_zh, description_es, description_en, description_zh')
        .eq('status', 'active').is('deleted_at', null).or(MISSING_ANY)
        .order('created_at', { ascending: false }).limit(limit);
    if (error) throw error;
    const queue = (data ?? []) as Untranslated[];
    const work = async () => {
        for (let p = queue.shift(); p; p = queue.shift()) {
            const texts = await translateProductContent(p.title, p.description ?? '');
            if (!texts) { done.failed++; continue; }
            const patch: Record<string, string> = {};
            for (const l of LANGS) {
                if (!p[`title_${l}`]) patch[`title_${l}`] = texts[l].title;
                if (!p[`description_${l}`] && texts[l].description) patch[`description_${l}`] = texts[l].description;
            }
            // Nothing is written if the seller changed the text in the meantime.
            const { error: failed } = await supabase.from('products').update(patch).eq('id', p.id).eq('title', p.title);
            if (failed) { console.error('[Translation] could not save', p.id, failed.message); done.failed++; } else done.translated++;
        }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    return done;
};
