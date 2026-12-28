import { piecesOf, type Pieces } from './answerPieces.js';
import type { Effort } from './gemini.js';

/**
 * Claude, asked at Anthropic itself and not through the gateway, which loses some photos on the way
 * (docs/ops/marketplace-ux.md). Paid from the monthly credit of the owner's plan: when that is used up,
 * or anything else goes wrong, the caller asks its next model.
 *   ANTHROPIC_API_KEY   lets the back office try it (系统设置 → AI 状态); sellers and buyers notice nothing yet
 *   ANTHROPIC_MODEL     the switch: which models look at people's photos from now on, the best first, comma-separated
 */
const ADDRESS = 'https://api.anthropic.com/v1/messages';
const VERSION = '2026-10-21';
/** The current ones, to be tried from the back office. */
const FAMILY = ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-fable-5-2', 'claude-haiku-5-5'];

/** Trimmed: a key pasted with a trailing newline or quotes is a common cause of 401. */
const claudeKey = (env: NodeJS.ProcessEnv = process.env): string | undefined => env.ANTHROPIC_API_KEY?.trim().replace(/^['"]|['"]$/g, '') || undefined;
export const isClaudeConfigured = (env: NodeJS.ProcessEnv = process.env): boolean => !!claudeKey(env);
/** The ones that look at people's photos; none until somebody has decided so. */
export const claudeModels = (env: NodeJS.ProcessEnv = process.env): string[] =>
    (isClaudeConfigured(env) ? [...new Set((env.ANTHROPIC_MODEL ?? '').split(',').map(s => s.trim()).filter(Boolean))] : []);
export const claudeFamily = (): string[] => (isClaudeConfigured() ? [...new Set([...claudeModels(), ...FAMILY])] : []);
/** Goes to Anthropic. A gateway may serve Claude too, under the same names: with a key of its own it is asked directly. */
export const isClaude = (model: string): boolean => isClaudeConfigured() && model.startsWith('claude-');

interface GeminiSchema { type?: string; properties?: Record<string, GeminiSchema>; items?: GeminiSchema; enum?: string[]; required?: string[] }
/** Gemini's way to write a schema → JSON Schema as Anthropic takes it: every object closed, and nothing it does not know. Fields come in this order. */
export const jsonSchema = (schema: GeminiSchema): Record<string, unknown> => ({
    type: schema.type?.toLowerCase(),
    ...(schema.enum && { enum: schema.enum }),
    ...(schema.items && { items: jsonSchema(schema.items) }),
    ...(schema.properties && {
        properties: Object.fromEntries(Object.entries(schema.properties).map(([name, field]) => [name, jsonSchema(field)])),
        required: schema.required ?? Object.keys(schema.properties),
        additionalProperties: false,
    }),
});

/** What a picture really is, by its first bytes: Anthropic turns down one that is called something else. */
const kindOf = (data: string, said?: string): string =>
    data.startsWith('/9j/') ? 'image/jpeg' : data.startsWith('iVBOR') ? 'image/png' : data.startsWith('UklGR') ? 'image/webp' : data.startsWith('R0lGOD') ? 'image/gif' : said || 'image/jpeg';

type Block = { type: 'text'; text: string } | { type: 'image'; source: { type: 'url'; url: string } | { type: 'base64'; media_type: string; data: string } };
/** Gemini-style `contents` → the blocks of one message. */
export const toClaudeContent = (contents: unknown): Block[] => {
    if (typeof contents === 'string') return [{ type: 'text', text: contents }];
    return ((contents as { parts?: unknown[] } | null)?.parts ?? []).flatMap((part): Block[] => {
        const p = part as { text?: string; inlineData?: { mimeType?: string; data?: string }; fileData?: { fileUri?: string } };
        if (typeof p.text === 'string') return [{ type: 'text', text: p.text }];
        if (p.fileData?.fileUri) return [{ type: 'image', source: { type: 'url', url: p.fileData.fileUri } }];
        if (p.inlineData?.data) return [{ type: 'image', source: { type: 'base64', media_type: kindOf(p.inlineData.data, p.inlineData.mimeType), data: p.inlineData.data } }];
        return [];
    });
};

/** These models always think a little; how much is all that can be asked for. */
const THINKING: Record<Effort, string | undefined> = { quick: 'low', light: 'medium', normal: undefined };
/** Thinking counts too. What is not used costs nothing. */
const MAX_TOKENS = 8000;

type Answer = { content?: { type: string; text?: string }[]; stop_reason?: string; error?: { type?: string; message?: string } };
export interface ClaudeQuestion { contents: unknown; json: boolean; schema?: unknown; effort: Effort }

/**
 * One question to one model. Every error says `tryNext`; `gone` when asking this model again soon is no use:
 * the credit is used up, the key is wrong, the model is retired.
 */
export const askClaude = async (model: string, { contents, json, schema, effort }: ClaudeQuestion, signal?: AbortSignal, stream?: true): Promise<{ text: string; pieces?: Pieces }> => {
    const settings = { effort: THINKING[effort], format: json && schema ? { type: 'json_schema', schema: jsonSchema(schema as GeminiSchema) } : undefined };
    const response = await fetch(ADDRESS, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'anthropic-version': VERSION, 'x-api-key': claudeKey()! },
        body: JSON.stringify({
            model,
            stream,
            max_tokens: MAX_TOKENS,
            system: json && !schema ? 'Respond with a single JSON object only, written compactly: no line breaks, no indentation, nothing around it.' : undefined,
            messages: [{ role: 'user', content: toClaudeContent(contents) }],
            output_config: settings.effort || settings.format ? settings : undefined,
        }),
        signal,
    }).catch(error => { throw signal?.aborted ? error : Object.assign(error as Error, { tryNext: true }); });
    if (response.ok && stream && response.body) return { text: '', pieces: piecesOf(response.body) };
    const body = await response.json().catch(() => ({})) as Answer;
    const problem = !response.ok ? body.error?.message ?? 'request failed' : body.stop_reason === 'refusal' ? 'The model declined to answer' : '';
    if (problem) {
        const gone = [401, 402, 403, 404].includes(response.status) || /credit balance|usage limits|usage threshold/i.test(problem);
        throw Object.assign(new Error(`Anthropic ${response.status} (${model}): ${problem}`), { status: response.status, tryNext: true, gone });
    }
    return { text: (body.content ?? []).map(block => (block.type === 'text' ? block.text ?? '' : '')).join('') };
};
