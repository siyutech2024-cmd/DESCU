import { GoogleGenAI } from '@google/genai';

/**
 * The one place the API talks to an LLM (Gemini first, OpenAI as the fallback provider).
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
    (process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY)?.trim().replace(/^['"]|['"]$/g, '') || undefined;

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

// ---------------------------------------------------------------- OpenAI fallback
export const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
/**
 * OpenAI-compatible endpoint. Official OpenAI by default; set OPENAI_BASE_URL for a gateway
 * (e.g. https://pulseaify.com/v1). OPENAI_MODEL may list several ids, comma-separated:
 * a "model not found" answer moves on to the next one.
 */
export const openAiBaseUrl = (env: NodeJS.ProcessEnv = process.env): string =>
    (env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '');
export const openAiModels = (env: NodeJS.ProcessEnv = process.env): string[] => {
    const list = (env.OPENAI_MODEL ?? '').split(',').map(s => s.trim()).filter(Boolean);
    return list.length ? [...new Set(list)] : [DEFAULT_OPENAI_MODEL];
};
/** Trimmed: a key pasted with a trailing newline or quotes is a common cause of 401. */
export const openAiKey = (): string | undefined => process.env.OPENAI_API_KEY?.trim().replace(/^['"]|['"]$/g, '') || undefined;
export const isOpenAiConfigured = (): boolean => !!openAiKey();
/** Any provider usable. */
export const isAiConfigured = (): boolean => isGeminiConfigured() || isOpenAiConfigured();

type OpenAiPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

/** Gemini-style `contents` → one OpenAI user message. */
export const toOpenAiContent = (contents: unknown): OpenAiPart[] => {
    if (typeof contents === 'string') return [{ type: 'text', text: contents }];
    const parts = (contents as { parts?: unknown[] } | null)?.parts ?? [];
    return parts.flatMap((part): OpenAiPart[] => {
        const p = part as { text?: string; inlineData?: { mimeType?: string; data?: string } };
        if (typeof p.text === 'string') return [{ type: 'text', text: p.text }];
        if (p.inlineData?.data) {
            return [{ type: 'image_url', image_url: { url: `data:${p.inlineData.mimeType || 'image/jpeg'};base64,${p.inlineData.data}` } }];
        }
        return [];
    });
};

/** Cheap vision-capable chat models, best first. Matched against the endpoint's /models list. */
export const PREFERRED_OPENAI_MODELS = [
    'gpt-4o-mini', 'gpt-4.1-mini', 'gpt-5-mini', 'gpt-5.1-mini', 'gpt-4o', 'gpt-4.1',
    'gemini-2.5-flash', 'gemini-3.5-flash', 'gemini-3.6-flash', 'claude-haiku', 'qwen-vl', 'gpt-5',
];

/** Picks the first preferred model the endpoint offers (exact id, else an id that contains it). */
export const pickModel = (available: string[], preferred: string[] = PREFERRED_OPENAI_MODELS): string | null => {
    const ids = available.map(m => m.toLowerCase());
    for (const want of preferred) {
        const exact = ids.indexOf(want);
        if (exact >= 0) return available[exact];
    }
    for (const want of preferred) {
        const i = ids.findIndex(id => id.includes(want) && !/(audio|realtime|tts|transcribe|embedding|image|search|instruct)/.test(id));
        if (i >= 0) return available[i];
    }
    return null;
};

let discoveredModel: string | null = null;
let discoveredModels: string[] = [];
/** Ids the endpoint listed last time we asked (for the admin AI status page). */
export const discoveredOpenAiModels = (): string[] => discoveredModels;

const discoverOpenAiModel = async (key: string): Promise<string | null> => {
    try {
        const r = await fetch(`${openAiBaseUrl()}/models`, { headers: { Authorization: `Bearer ${key}` } });
        if (!r.ok) return null;
        const body = await r.json() as { data?: { id?: string }[] };
        discoveredModels = (body.data ?? []).map(m => String(m.id ?? '')).filter(Boolean);
        return pickModel(discoveredModels);
    } catch {
        return null;
    }
};

const generateWithOpenAi = async (params: Omit<GenerateParams, 'model'>): Promise<string> => {
    const key = openAiKey();
    if (!key) throw new Error('OpenAI is not configured (OPENAI_API_KEY)');
    const config = (params.config ?? {}) as { responseMimeType?: string; responseSchema?: unknown; temperature?: number };
    const wantsJson = config.responseMimeType === 'application/json';
    const system = wantsJson
        ? `Respond with a single JSON object only.${config.responseSchema ? ` It must match this schema: ${JSON.stringify(config.responseSchema)}` : ''}`
        : undefined;
    let lastError: unknown = null;
    const tried = new Set<string>();
    const candidates = discoveredModel ? [discoveredModel, ...openAiModels()] : openAiModels();
    for (let i = 0; i < candidates.length; i++) {
        const model = candidates[i];
        if (tried.has(model)) continue;
        tried.add(model);
        const response = await fetch(`${openAiBaseUrl()}/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
            body: JSON.stringify({
                model,
                messages: [
                    ...(system ? [{ role: 'system', content: system }] : []),
                    { role: 'user', content: toOpenAiContent(params.contents) },
                ],
                ...(wantsJson ? { response_format: { type: 'json_object' } } : {}),
                ...(typeof config.temperature === 'number' ? { temperature: config.temperature } : {}),
            }),
        });
        const body = await response.json().catch(() => ({})) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
        if (!response.ok) {
            const error = Object.assign(new Error(`OpenAI-compatible ${response.status} (${model}): ${body.error?.message ?? 'request failed'}`), { status: response.status });
            if (isModelUnavailable(error) || /model/i.test(body.error?.message ?? '') && response.status !== 401) {
                lastError = error;
                if (discoveredModel === model) discoveredModel = null;
                // Configured ids exhausted: ask the endpoint which models it actually serves.
                if (i === candidates.length - 1 && !discoveredModel) {
                    const found = await discoverOpenAiModel(key);
                    if (found && !tried.has(found)) { discoveredModel = found; candidates.push(found); }
                }
                continue;
            }
            throw error;
        }
        const text = body.choices?.[0]?.message?.content;
        if (!text) { lastError = new Error(`Empty response from ${model}`); continue; }
        lastWorkingModel = `openai:${model}`;
        if (!openAiModels().includes(model)) discoveredModel = model;
        return stripCodeFence(text);
    }
    throw lastError ?? new Error('No OpenAI-compatible model answered');
};

/**
 * generateContent with the model chain. Returns the response text (code fences stripped).
 * Gemini first (model chain); if Gemini is not configured or fails for any reason (bad key,
 * quota, every model retired) and OPENAI_API_KEY is set, the same request goes to OpenAI.
 */
export const generateText = async (params: Omit<GenerateParams, 'model'>): Promise<string> => {
    let geminiError: unknown = null;
    if (isGeminiConfigured()) {
        try {
            return await generateWithGemini(params);
        } catch (error) {
            geminiError = error;
            if (!isOpenAiConfigured()) throw error;
            console.warn('[AI] Gemini failed, falling back to OpenAI:', (error as Error)?.message ?? error);
        }
    }
    if (isOpenAiConfigured()) return generateWithOpenAi(params);
    throw geminiError ?? new Error('No AI provider configured (GEMINI_API_KEY or OPENAI_API_KEY)');
};

const generateWithGemini = async (params: Omit<GenerateParams, 'model'>): Promise<string> => {
    const ai = getGemini();
    if (!ai) throw new Error('Gemini is not configured (GEMINI_API_KEY)');

    const chain = lastWorkingModel && !lastWorkingModel.startsWith('openai:')
        ? [lastWorkingModel, ...geminiModelChain().filter(m => m !== lastWorkingModel)]
        : geminiModelChain();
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
