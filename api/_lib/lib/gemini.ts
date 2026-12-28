import { GoogleGenAI } from '@google/genai';
import { piecesOf, type Pieces } from './answerPieces.js';
import { askClaude, claudeModels, isClaude } from './claude.js';

/**
 * The one place the API talks to an LLM (Gemini first, OpenAI as the fallback provider; photos go to Claude
 * once that is switched on, see claude.ts).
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
/**
 * Nobody chose a model: gateways carry the current flagships, not the small official models. These two
 * understood a real question fastest and most evenly (tried from the back office on 25 December 2026:
 * 2.7 to 3.5 s and 3.4 to 3.8 s; gpt-6.1-sol took 4.3 to 7.3 s, past HEDGE_MS, so each question was paid for twice).
 */
const GATEWAY_MODELS = ['gpt-6.2-sol', 'gpt-5.6-terra'];
const isGateway = (env: NodeJS.ProcessEnv): boolean => !!env.OPENAI_BASE_URL?.trim() && !/api\.openai\.com/.test(env.OPENAI_BASE_URL);
export const openAiModels = (env: NodeJS.ProcessEnv = process.env): string[] => {
    const list = (env.OPENAI_MODEL ?? '').split(',').map(s => s.trim()).filter(Boolean);
    return list.length ? [...new Set(list)] : isGateway(env) ? GATEWAY_MODELS : [DEFAULT_OPENAI_MODEL];
};
/**
 * Models that are shown pictures: OPENAI_VISION_MODEL, else on a gateway the ones that named the photos of
 * real listings best (tried from the back office on 25 December 2026), the best first.
 */
const GATEWAY_EYES = ['gpt-6.3-astra', 'gpt-6.1-terra', 'gpt-6.2-astra'];
/** The ones that take many small pictures cheaply: Claude reads every picture in full. */
const manyPhotosModels = (env: NodeJS.ProcessEnv = process.env): string[] => {
    const own = (env.OPENAI_VISION_MODEL ?? '').split(',').map(s => s.trim()).filter(Boolean);
    return [...new Set([...(own.length ? own : isGateway(env) ? GATEWAY_EYES : []), ...openAiModels(env)])];
};
/** Claude first once it is switched on (ANTHROPIC_MODEL): its pictures do not go through the gateway. */
export const photoModels = (env: NodeJS.ProcessEnv = process.env): string[] => [...new Set([...claudeModels(env), ...manyPhotosModels(env)])];
/** Trimmed: a key pasted with a trailing newline or quotes is a common cause of 401. */
export const openAiKey = (): string | undefined => process.env.OPENAI_API_KEY?.trim().replace(/^['"]|['"]$/g, '') || undefined;
export const isOpenAiConfigured = (): boolean => !!openAiKey();
/** Any provider usable. */
export const isAiConfigured = (): boolean => isGeminiConfigured() || isOpenAiConfigured();

type OpenAiPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail: 'low' | 'high' } };

/** Gemini-style `contents` → one OpenAI user message. `coarse`: a small version of each photo is enough; otherwise it is said that it is not, since gateways save on that when nobody asks. */
export const toOpenAiContent = (contents: unknown, coarse = false): OpenAiPart[] => {
    const detail = coarse ? 'low' : 'high';
    if (typeof contents === 'string') return [{ type: 'text', text: contents }];
    const parts = (contents as { parts?: unknown[] } | null)?.parts ?? [];
    return parts.flatMap((part): OpenAiPart[] => {
        const p = part as { text?: string; inlineData?: { mimeType?: string; data?: string }; fileData?: { fileUri?: string } };
        if (typeof p.text === 'string') return [{ type: 'text', text: p.text }];
        if (p.fileData?.fileUri) return [{ type: 'image_url', image_url: { url: p.fileData.fileUri, detail } }];
        if (p.inlineData?.data) {
            return [{ type: 'image_url', image_url: { url: `data:${p.inlineData.mimeType || 'image/jpeg'};base64,${p.inlineData.data}`, detail } }];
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

/** The model's own word for it; undefined when it has no such setting. The big ones since 6.1 cannot do without thinking. */
export const reasoningFor = (model: string, effort: Effort): string | undefined => {
    const family = /(?:^|\/)gpt-(\d+)(?:\.(\d+))?(-(?:sol|astra))?/.exec(model);
    if (effort === 'normal' || !family || Number(family[1]) < 5) return undefined;
    const version = Number(family[1]) + Number(family[2] ?? 0) / 10;
    return effort === 'light' || (version > 6 && family[3]) ? 'low' : version > 5 ? 'none' : 'minimal';
};

/** A model that thinks takes no temperature; without thinking it does. */
const takesTemperature = (model: string, effort: Effort): boolean =>
    reasoningFor(model, effort) === 'none' || !/(?:^|\/)gpt-(?:[5-9]|\d{2,})/.test(model);

/** What to send instead of settings an endpoint turned down (nothing, or thinking "low"), and models it does not serve: not tried again for a while. */
const refused = new Map<string, Record<string, unknown>>();
const missingUntil = new Map<string, number>();
const MISSING_MS = 30 * 60_000;

type ChatAnswer = { choices?: { message?: { content?: string } }[]; error?: { message?: string } };

const chat = async (key: string, model: string, messages: unknown[], settings: Record<string, unknown>, signal?: AbortSignal): Promise<{ response: Response; body: ChatAnswer; pieces?: Pieces }> => {
    const allowed = Object.fromEntries(Object.entries({ ...settings, ...refused.get(model) }).filter(([name, value]) => value !== undefined && settings[name] !== undefined));
    const response = await fetch(`${openAiBaseUrl()}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, messages, ...allowed }),
        signal,
    });
    if (response.ok && response.body && /event-stream/.test(response.headers?.get('content-type') ?? '')) return { response, body: {}, pieces: piecesOf(response.body) };
    const body = await response.json().catch(() => ({})) as ChatAnswer;
    // "Unsupported parameter: 'reasoning_effort'" → the same question without it. Without thinking it may only
    // be too little: a model left to itself would think longer than the lowest it offers.
    const culprit = response.status === 400 ? Object.keys(allowed).find(name => name !== 'response_format' && (body.error?.message ?? '').includes(name)) : undefined;
    if (!culprit) return { response, body };
    refused.set(model, { ...refused.get(model), [culprit]: /^(?:none|minimal)$/.test(String(allowed[culprit])) ? 'low' : undefined });
    return chat(key, model, messages, settings, signal);
};

/** Quick answers normally take about 3 s here; when one drags on, the next model gets the same question. */
const HEDGE_MS = 3500;
/** Looking at a picture takes 4 to 6 s, and the second model sees less than the first: it is worth the wait. */
const LOOKING_MS = 9000;
/** Claude begins after 2 to 3 s. Opus knew 26 of 27 photos of real listings (28 December 2026), so nobody else is asked along with it. */
const CLAUDE_MS = 6000;
interface Race<T> {
    /** How long the last one asked may take before another one is. */
    patience: number;
    /** How many are asked at once. */
    together?: number;
    /** An answer its own model is not sure of waits for the others, until so long after the start. */
    unsure?: (answer: T) => boolean;
    settle?: number;
}
/** The first good answer of several models: another one is asked when one fails or takes too long. */
const firstAnswer = <T>(models: string[], ask: (model: string, signal: AbortSignal) => Promise<T>, { patience, together = 1, unsure = () => false, settle = 0 }: Race<T>): Promise<T> => new Promise((resolve, reject) => {
    const stops: AbortController[] = [];
    let running = 0, over = false, late = false;
    let kept: { answer: T; stop: AbortController } | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined, limit: ReturnType<typeof setTimeout> | undefined;
    const end = () => { over = true; clearTimeout(timer); clearTimeout(limit); };
    const take = ({ answer, stop }: { answer: T; stop: AbortController }) => {
        if (over) return;
        end();
        resolve(answer);
        // Not the one that answered: it may still be writing.
        for (const other of stops) if (other !== stop) other.abort();
    };
    const start = (reason?: unknown) => {
        clearTimeout(timer);
        if (over) return;
        const model = models[stops.length];
        if (model === undefined) {
            if (running > 0) return;
            if (kept) take(kept);
            else { end(); reject(reason); }
            return;
        }
        const stop = new AbortController();
        stops.push(stop);
        running++;
        ask(model, stop.signal).then(answer => {
            running--;
            if (over) return;
            if (!unsure(answer)) { take({ answer, stop }); return; }
            // The second opinion counts for more than the first.
            const second = !!kept;
            kept?.stop.abort();
            kept = { answer, stop };
            if (second || !running || late) take(kept);
        }, error => { running--; start(error); });
        timer = setTimeout(() => start(new Error('Every model is taking too long')), patience);
    };
    if (settle) limit = setTimeout(() => { late = true; if (kept) take(kept); }, settle);
    for (let i = 0; i < Math.max(1, Math.min(together, models.length)); i++) start();
});

type Params = Omit<GenerateParams, 'model'>;
const emptyAnswer = (model: string) => Object.assign(new Error(`Empty response from ${model}`), { tryNext: true });
const hasPictures = (contents: unknown): boolean =>
    ((contents as { parts?: { inlineData?: unknown; fileData?: unknown }[] } | null)?.parts ?? []).some(p => p.inlineData || p.fileData);

/**
 * Judges the first finished fields of an answer: "useless" when, say, the picture never reached the model,
 * which happens on gateways; "unsure" when the model itself is; undefined while it cannot be told yet.
 */
export type Verdict = (fields: Record<string, unknown>) => 'good' | 'unsure' | 'useless' | undefined;

/** A question in the endpoint's words, and the models to put it to. The errors say `tryNext` when another model may do better. */
const openAiQuestion = (key: string, params: Params, effort: Effort, only?: string) => {
    const config = (params.config ?? {}) as { responseMimeType?: string; responseSchema?: unknown; temperature?: number; mediaResolution?: string };
    const wantsJson = config.responseMimeType === 'application/json', coarse = config.mediaResolution === 'MEDIA_RESOLUTION_LOW';
    const system = wantsJson
        ? `Respond with a single JSON object only, written compactly: no line breaks or indentation.${config.responseSchema ? ` It must match this schema: ${JSON.stringify(config.responseSchema)}` : ''}`
        : undefined;
    const messages = [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: toOpenAiContent(params.contents, coarse) }];

    const put = async (model: string, signal?: AbortSignal, stream?: true): Promise<{ text: string; pieces?: Pieces }> => {
        if (isClaude(model)) {
            return askClaude(model, { contents: params.contents, json: wantsJson, schema: config.responseSchema, effort }, signal, stream).catch(error => {
                if ((error as { gone?: boolean }).gone) missingUntil.set(model, Date.now() + MISSING_MS);
                throw error;
            });
        }
        const { response, body, pieces } = await chat(key, model, messages, {
            response_format: wantsJson ? { type: 'json_object' } : undefined,
            temperature: takesTemperature(model, effort) ? config.temperature : undefined,
            reasoning_effort: reasoningFor(model, effort),
            stream,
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
        return { text: body.choices?.[0]?.message?.content ?? '', pieces };
    };
    const answered = (model: string) => {
        lastWorkingModel = `${isClaude(model) ? 'anthropic' : 'openai'}:${model}`;
        if (!only && ![...openAiModels(), ...quickModels(), ...photoModels()].includes(model)) discoveredModel = model;
    };
    const pictures = hasPictures(params.contents);
    const wanted = only ? [only] : pictures ? (coarse ? manyPhotosModels() : photoModels()) : effort === 'quick' ? quickModels() : openAiModels();
    const served = wanted.filter(m => (missingUntil.get(m) ?? 0) < Date.now());
    const candidates = [...new Set([...(discoveredModel && !only ? [discoveredModel] : []), ...(served.length ? served : wanted)])];
    return {
        wanted,
        patience: !pictures ? HEDGE_MS : isClaude(candidates[0]) ? CLAUDE_MS : LOOKING_MS,
        candidates,
        /** The whole answer. */
        ask: async (model: string, signal?: AbortSignal): Promise<string> => {
            const { text } = await put(model, signal);
            if (!text) throw emptyAnswer(model);
            answered(model);
            return stripCodeFence(text);
        },
        /** Resolves once the answer has begun well, so that the quicker of two models can be told; `pieces` brings the rest. */
        begin: async (model: string, signal: AbortSignal, verdict: Verdict = () => 'good'): Promise<{ text: string; pieces?: Pieces; unsure: boolean }> => {
            const { text: whole, pieces } = await put(model, signal, true);
            let text = whole;
            while (pieces && (!text || !verdict(finishedFields(text)))) {
                const next = await pieces.next();
                if (next.done) break;
                text += next.value;
            }
            if (!text) throw emptyAnswer(model);
            // Still nothing to judge at the end is no use either.
            const found = verdict(finishedFields(text)) ?? 'useless';
            if (found === 'useless') throw Object.assign(new Error(`${model} gave an answer that is no use: ${text.slice(0, 120)}`), { tryNext: true });
            answered(model);
            return { text, pieces, unsure: found === 'unsure' };
        },
    };
};

const generateWithOpenAi = async (params: Params, effort: Effort, only?: string): Promise<string> => {
    const key = openAiKey();
    if (!key) throw new Error('OpenAI is not configured (OPENAI_API_KEY)');
    const { ask, wanted, candidates, patience } = openAiQuestion(key, params, effort, only);
    let lastError: unknown = null;
    if (effort === 'quick' && candidates.length > 1) {
        try {
            return await firstAnswer(candidates.slice(0, 2), ask, { patience });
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
export const generateText = async (params: Params, effort: Effort = 'normal', only?: string): Promise<string> => {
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

const generateWithGemini = async (params: Params): Promise<string> => {
    const ai = getGemini();
    if (!ai) throw new Error('Gemini is not configured (GEMINI_API_KEY)');

    const chain = lastWorkingModel && !lastWorkingModel.includes(':')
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

const asJson = (params: Params): Params => ({ ...params, config: { responseMimeType: 'application/json', ...(params.config ?? {}) } });

/** generateText + JSON.parse; asks for application/json output. */
export const generateJson = async <T>(params: Params, effort: Effort = 'normal', only?: string): Promise<T> =>
    JSON.parse(await generateText(asJson(params), effort, only)) as T;

export interface Watched {
    /** This model or nothing. */
    only?: string;
    verdict?: Verdict;
    /** Ask two models at once: the first that is sure is taken; when it is not, the other one is waited for. Claude is asked alone. */
    secondOpinion?: boolean;
}
/** A second look takes 7 to 12 s; nobody waits longer than this for it. */
const SETTLE_MS = 14_000;
/**
 * generateJson for somebody who is watching: `onText` gets the text so far after every piece, so that
 * its first fields can be shown while the last ones are written (see finishedFields). When the first
 * model fails, has not begun after a while, or begins badly (`verdict`), the next one gets the question.
 */
export const streamJson = async <T>(params: Params, effort: Effort, onText: (soFar: string) => void, { only, verdict, secondOpinion = false }: Watched = {}): Promise<T> => {
    const key = openAiKey();
    const whole = async (): Promise<T> => {
        const text = await generateText(asJson(params), effort, only);
        const fields = finishedFields(text);
        if (!Object.keys(fields).length || (verdict && (verdict(fields) ?? 'useless') === 'useless')) throw new Error(`An answer that is no use: ${text.slice(0, 120)}`);
        onText(text);
        return fields as T;
    };
    if (!key || (isGeminiConfigured() && !only)) return whole();
    let begun = false;
    try {
        const { begin, candidates, patience } = openAiQuestion(key, asJson(params), effort, only);
        const { text: first, pieces } = await firstAnswer(candidates.slice(0, 3), (model, signal) => begin(model, signal, verdict), secondOpinion && !isClaude(candidates[0])
            ? { patience: SETTLE_MS, together: 2, unsure: a => a.unsure, settle: SETTLE_MS }
            : { patience });
        begun = true;
        let text = first;
        onText(text);
        for await (const words of pieces ?? []) onText(text += words);
        const fields = finishedFields(text);
        if (!Object.keys(fields).length) throw new Error('No JSON in the answer');
        return fields as T;
    } catch (error) {
        console.warn(`[AI] ${begun ? 'The answer broke off' : 'No model began well'}, asking for it in one piece:`, (error as Error)?.message ?? error);
        return whole();
    }
};

/** The finished fields of a JSON object that is still being written. */
export const finishedFields = (text: string): Record<string, unknown> => {
    const from = text.indexOf('{');
    let depth = 0, quoted = false, end = 0;
    for (let i = from; i >= 0 && i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch === '\\') i++;
            else if (ch === '"') quoted = false;
        } else if (ch === '"') quoted = true;
        else if (ch === '{' || ch === '[') depth++;
        else if (ch === '}' || ch === ']') depth--;
        if (!quoted && depth === 0 && i > from) { end = i + 1; break; }
        if (!quoted && depth === 1 && ch === ',') end = i;
    }
    if (!end) return {};
    const done = text.slice(from, end);
    try { return JSON.parse(depth ? done + '}' : done) as Record<string, unknown>; } catch { return {}; }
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
