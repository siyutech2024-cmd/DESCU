import { generateJson, isGeminiConfigured } from '../lib/gemini.js';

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
    if (!isGeminiConfigured()) return null;
    const prompt = `Translate the following second-hand marketplace listing into Chinese (simplified), English and Spanish (Mexico).
Keep brand and model names as they are. Return ONLY JSON in exactly this shape:
{"zh":{"title":"","description":""},"en":{"title":"","description":""},"es":{"title":"","description":""}}

Title: ${title}
Description: ${description}`;
    try {
        const result = await generateJson<ProductTranslations>({ contents: prompt, config: { temperature: 0.2 } });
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
