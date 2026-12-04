import { GoogleGenAI } from '@google/genai';

/**
 * The one place the API talks to Gemini.
 *
 * Model ids are retired on a schedule (gemini-2.0-flash was shut down on 2026-06-01 and
 * silently stopped the hourly product review). So the id is configuration, not code:
 *   GEMINI_MODEL            preferred model (default below)
 *   GEMINI_FALLBACK_MODELS  comma-separated ids tried in order when a model is not found
 * A "model not found / not supported" answer moves on to the next id; any other error
 * (quota, safety block, bad JSON) is returned to the caller unchanged.
 */
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const DEFAULT_GEMINI_FALLBACKS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite'];

let client: GoogleGenAI | null = null;

export const geminiApiKey = (): string | undefined =>
    process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || undefined;

export const isGeminiConfigured = (): boolean => !!geminiApiKey();

export const getGemini = (): GoogleGenAI | null => {
    const apiKey = geminiApiKey();
    if (!apiKey) return null;
    if (!client) client = new GoogleGenAI({ apiKey });
    return client;
};

/** Ordered, de-duplicated list of model ids to try. */
export const geminiModelChain = (env: NodeJS.ProcessEnv = process.env): string[] => {
    const primary = env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
    const fallbacks = env.GEMINI_FALLBACK_MODELS !== undefined
        ? env.GEMINI_FALLBACK_MODELS.split(',').map(s => s.trim()).filter(Boolean)
        : DEFAULT_GEMINI_FALLBACKS;
    return [...new Set([primary, ...fallbacks])];
};

/** True when the API says the model id itself is unknown, retired or unsupported. */
export const isModelUnavailable = (error: unknown): boolean => {
    const e = error as { status?: number; code?: number; message?: string } | null;
    const status = e?.status ?? e?.code;
    const message = String(e?.message ?? '').toLowerCase();
    if (status === 404) return true;
    return /not found|is not supported|no longer available|has been (shut ?down|deprecated|retired)|unknown model/.test(message)
        && message.includes('model');
};

let lastWorkingModel: string | null = null;

/** Which model answered last (for /api/health and the admin AI status). */
export const lastGeminiModel = (): string | null => lastWorkingModel;

type GenerateParams = Parameters<GoogleGenAI['models']['generateContent']>[0];

/**
 * generateContent with the model chain. Returns the response text (code fences stripped).
 * Throws when Gemini is not configured, every model is unavailable, or the call fails.
 */
export const generateText = async (params: Omit<GenerateParams, 'model'>): Promise<string> => {
    const ai = getGemini();
    if (!ai) throw new Error('Gemini is not configured (GEMINI_API_KEY)');

    const chain = lastWorkingModel ? [lastWorkingModel, ...geminiModelChain().filter(m => m !== lastWorkingModel)] : geminiModelChain();
    let lastError: unknown = null;
    for (const model of chain) {
        try {
            const response = await ai.models.generateContent({ ...params, model } as GenerateParams);
            const text = response.text;
            if (!text) throw new Error(`Empty response from ${model}`);
            lastWorkingModel = model;
            return stripCodeFence(text);
        } catch (error) {
            lastError = error;
            if (!isModelUnavailable(error)) throw error;
            console.warn(`[Gemini] model ${model} unavailable, trying the next one`);
            if (lastWorkingModel === model) lastWorkingModel = null;
        }
    }
    throw lastError ?? new Error('No Gemini model available');
};

/** generateText + JSON.parse; asks for application/json output. */
export const generateJson = async <T>(params: Omit<GenerateParams, 'model'>): Promise<T> => {
    const text = await generateText({
        ...params,
        config: { responseMimeType: 'application/json', ...(params.config ?? {}) },
    });
    return JSON.parse(text) as T;
};

export const stripCodeFence = (text: string): string =>
    text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

/** Test hook. */
export const __resetGeminiForTests = () => {
    client = null;
    lastWorkingModel = null;
};
