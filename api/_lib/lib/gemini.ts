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
    process.env.GEMINI_API_KEY?.trim().replace(/^['"]|['"]$/g, '') || undefined;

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
/** Nobody chose a model: gateways carry the current flagships, not the small official models. */
const GATEWAY_MODELS = ['gpt-5.6-sol', 'gpt-5.6-terra'];
const isGateway = (env: NodeJS.ProcessEnv): boolean => !!env.OPENAI_BASE_URL?.trim() && !/api\.openai\.com/.test(env.OPENAI_BASE_URL);
export const openAiModels = (env: NodeJS.ProcessEnv = process.env): string[] => {
    const list = (env.OPENAI_MODEL ?? '').split(',').map(s => s.trim()).filter(Boolean);
    return list.length ? [...new Set(list)] : isGateway(env) ? GATEWAY_MODELS : [DEFAULT_OPENAI_MODEL];
};
/** Trimmed: a key pasted with a trailing newline or quotes is a common cause of 401. */
export const openAiKey = (): string | undefined => process.env.OPENAI_API_KEY?.trim().replace(/^['"]|['"]$/g, '') || undefined;
export const isOpenAiConfigured = (): boolean => !!openAiKey();
/** Any provider usable. */
export const isAiConfigured = (): boolean => isGeminiConfigured() || isOpenAiConfigured();

type OpenAiPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail?: 'low' } };

/** Gemini-style `contents` → one OpenAI user message. `coarse`: a small version of each photo is enough. */
export const toOpenAiContent = (contents: unknown, coarse = false): OpenAiPart[] => {
    if (typeof contents === 'string') return [{ type: 'text', text: contents }];
    const parts = (contents as { parts?: unknown[] } | null)?.parts ?? [];
    return parts.flatMap((part): OpenAiPart[] => {
        const p = part as { text?: string; inlineData?: { mimeType?: string; data?: string }; fileData?: { fileUri?: string } };
        if (typeof p.text === 'string') return [{ type: 'text', text: p.text }];
        if (p.fileData?.fileUri) return [{ type: 'image_url', image_url: { url: p.fileData.fileUri, ...(coarse ? { detail: 'low' as const } : {}) } }];
        if (p.inlineData?.data) {
            return [{ type: 'image_url', image_url: { url: `data:${p.inlineData.mimeType || 'image/jpeg'};base64,${p.inlineData.data}`, ...(coarse ? { detail: 'low' as const } : {}) } }];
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
    // None we know by name: any model that answers in words is better than no assistant at all.
    return available.find(id => !/audio|realtime|tts|whisper|transcribe|embed|image|dall|video|sora|moderation|rerank|search|instruct/i.test(id)) ?? null;
};

let discoveredModel: string | null = null;
let discoveredModels: string[] = [];
/** Ids the endpoint listed last time we asked (for the admin AI status page). */
export const discoveredOpenAiModels = (): string[] => discoveredModels;

const discoverOpenAiModel = async (key: string): Promise<string | null> => {
    try {
        const r = await fetch(`${openAiBaseUrl()}/models`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(6000) });
        if (!r.ok) return null;
        const body = await r.json() as { data?: { id?: string }[] };
        discoveredModels = (body.data ?? []).map(m => String(m.id ?? '')).filter(Boolean);
        return pickModel(discoveredModels);
    } catch {
        return null;
    }
};

/** Ids the endpoint serves, asked now (for the admin AI status). */
export const servedModels = async (): Promise<string[]> => {
    const key = openAiKey();
    if (key) await discoverOpenAiModel(key);
    return discoveredModels;
};

/**
 * How much thinking a task deserves.
 *   quick   somebody is waiting and the task is small (what a sentence means, a translation)
 *   light   worth a little thought (describing a photo, answering for a seller)
 *   normal  the provider's own default (safety reviews)
 */
export type Effort = 'quick' | 'light' | 'normal';

/**
 * Models for quick tasks: OPENAI_FAST_MODEL, else the small sibling of the configured one (…-luna).
 * Gateways have no small ones, and there the flagship without thinking answers first (measured from
 * the back office: 2.9 s against 3.5 to 6 s for the others).
 */
export const quickModels = (env: NodeJS.ProcessEnv = process.env): string[] => {
    const own = (env.OPENAI_FAST_MODEL ?? '').split(',').map(s => s.trim()).filter(Boolean);
    const configured = openAiModels(env);
    const small = isGateway(env) ? [] : configured.map(m => m.replace(/-(?:sol|terra)$/, '-luna'));
    return [...new Set([...own, ...small, ...configured])];
};

/** The model's own word for it; undefined when it has no such setting. */
export const reasoningFor = (model: string, effort: Effort): string | undefined => {
    const family = /(?:^|\/)gpt-(\d+)(?:\.(\d+))?/.exec(model);
    if (effort === 'normal' || !family || Number(family[1]) < 5) return undefined;
    return effort === 'light' ? 'low' : Number(family[1]) > 5 || Number(family[2] ?? 0) >= 1 ? 'none' : 'minimal';
};

/** Settings an endpoint turned down, and models it does not serve: not tried again for a while. */
const refused = new Map<string, Set<string>>();
const missingUntil = new Map<string, number>();
const MISSING_MS = 30 * 60_000;

type ChatAnswer = { choices?: { message?: { content?: string } }[]; error?: { message?: string } };

const chat = async (key: string, model: string, messages: unknown[], settings: Record<string, unknown>, signal?: AbortSignal): Promise<{ response: Response; body: ChatAnswer }> => {
    const turnedDown = refused.get(model);
    const allowed = Object.fromEntries(Object.entries(settings).filter(([name, value]) => value !== undefined && !turnedDown?.has(name)));
    const response = await fetch(`${openAiBaseUrl()}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, messages, ...allowed }),
        signal,
    });
    const body = await response.json().catch(() => ({})) as ChatAnswer;
    // "Unsupported parameter: 'reasoning_effort'" → the same question without it.
    const culprit = response.status === 400 ? Object.keys(allowed).find(name => name !== 'response_format' && (body.error?.message ?? '').includes(name)) : undefined;
    if (!culprit) return { response, body };
    refused.set(model, new Set([...(turnedDown ?? []), culprit]));
    return chat(key, model, messages, settings, signal);
};

type Ask = (model: string, signal?: AbortSignal) => Promise<string>;
/** Quick answers normally take about 3 s here; when one drags on, the next model gets the same question. */
const HEDGE_MS = 3500;
/** The first good answer of several models: the next one starts when the last one fails or takes too long. */
const firstAnswer = (models: string[], ask: Ask): Promise<string> => new Promise((resolve, reject) => {
    const stop = new AbortController();
    let next = 0, running = 0, over = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = (reason?: unknown) => {
        clearTimeout(timer);
        if (over) return;
        if (next >= models.length) {
            if (running === 0) { over = true; reject(reason); }
            return;
        }
        running++;
        ask(models[next++], stop.signal).then(text => {
            if (over) return;
            over = true;
            clearTimeout(timer);
            resolve(text);
            stop.abort();
        }, error => { running--; start(error); });
        timer = setTimeout(() => start(new Error('Every model is taking too long')), HEDGE_MS);
    };
    start();
});

const generateWithOpenAi = async (params: Omit<GenerateParams, 'model'>, effort: Effort, only?: string): Promise<string> => {
    const key = openAiKey();
    if (!key) throw new Error('OpenAI is not configured (OPENAI_API_KEY)');
    const config = (params.config ?? {}) as { responseMimeType?: string; responseSchema?: unknown; temperature?: number; mediaResolution?: string };
    const wantsJson = config.responseMimeType === 'application/json';
    const system = wantsJson
        ? `Respond with a single JSON object only, written compactly: no line breaks or indentation.${config.responseSchema ? ` It must match this schema: ${JSON.stringify(config.responseSchema)}` : ''}`
        : undefined;
    const messages = [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: toOpenAiContent(params.contents, config.mediaResolution === 'MEDIA_RESOLUTION_LOW') }];

    /** Throws with `tryNext` when another model may do better. */
    const ask: Ask = async (model, signal) => {
        const { response, body } = await chat(key, model, messages, {
            response_format: wantsJson ? { type: 'json_object' } : undefined,
            temperature: typeof config.temperature === 'number' ? config.temperature : undefined,
            reasoning_effort: reasoningFor(model, effort),
        }, signal);
        if (!response.ok) {
            const message = body.error?.message ?? 'request failed';
            const error = Object.assign(new Error(`OpenAI-compatible ${response.status} (${model}): ${message}`), { status: response.status, tryNext: false });
            if (isModelUnavailable(error) || (response.status !== 401 && response.status !== 429 && /model|channel|\u6a21\u578b|\u6e20\u9053/i.test(message))) {
                error.tryNext = true;
                missingUntil.set(model, Date.now() + MISSING_MS);
                if (discoveredModel === model) discoveredModel = null;
            }
            throw error;
        }
        const text = body.choices?.[0]?.message?.content;
        if (!text) throw Object.assign(new Error(`Empty response from ${model}`), { tryNext: true });
        lastWorkingModel = `openai:${model}`;
        if (!only && !openAiModels().includes(model) && !quickModels().includes(model)) discoveredModel = model;
        return stripCodeFence(text);
    };

    const wanted = only ? [only] : effort === 'quick' ? quickModels() : openAiModels();
    const served = wanted.filter(m => (missingUntil.get(m) ?? 0) < Date.now());
    const candidates = [...new Set([...(discoveredModel && !only ? [discoveredModel] : []), ...(served.length ? served : wanted)])];
    let lastError: unknown = null;
    if (effort === 'quick' && candidates.length > 1) {
        try {
            return await firstAnswer(candidates.slice(0, 2), ask);
        } catch (error) {
            if (!(error as { tryNext?: boolean })?.tryNext) throw error;
            lastError = error;
            candidates.splice(0, 2);
        }
    }
    for (const model of candidates) {
        try {
            return await ask(model);
        } catch (error) {
            if (!(error as { tryNext?: boolean })?.tryNext) throw error;
            lastError = error;
        }
    }
    // Every id we know is gone: ask the endpoint which models it actually serves.
    if (!only) {
        const found = await discoverOpenAiModel(key);
        if (found && !wanted.includes(found)) { discoveredModel = found; return ask(found); }
    }
    throw lastError ?? new Error('No OpenAI-compatible model answered');
};

/**
 * generateContent with the model chain. Returns the response text (code fences stripped).
 * Gemini first (model chain); if Gemini is not configured or fails for any reason (bad key,
 * quota, every model retired) and OPENAI_API_KEY is set, the same request goes to OpenAI.
 */
/** `only`: this model or nothing (the admin's speed test). */
export const generateText = async (params: Omit<GenerateParams, 'model'>, effort: Effort = 'normal', only?: string): Promise<string> => {
    let geminiError: unknown = null;
    if (isGeminiConfigured() && !only) {
        try {
            return await generateWithGemini(params);
        } catch (error) {
            geminiError = error;
            if (!isOpenAiConfigured()) throw error;
            console.warn('[AI] Gemini failed, falling back to OpenAI:', (error as Error)?.message ?? error);
        }
    }
    if (isOpenAiConfigured()) return generateWithOpenAi(params, effort, only);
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
export const generateJson = async <T>(params: Omit<GenerateParams, 'model'>, effort: Effort = 'normal', only?: string): Promise<T> => {
    const text = await generateText({
        ...params,
        config: { responseMimeType: 'application/json', ...(params.config ?? {}) },
    }, effort, only);
    return JSON.parse(text) as T;
};

export const stripCodeFence = (text: string): string =>
    text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

/** Test hook. */
export const __resetGeminiForTests = () => {
    client = null;
    lastWorkingModel = null;
    discoveredModel = null;
    refused.clear();
    missingUntil.clear();
};
