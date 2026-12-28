import { __resetGeminiForTests, generateJson, lastGeminiModel, photoModels, streamJson } from '../lib/gemini';
import { claudeFamily, claudeModels, jsonSchema, toClaudeContent } from '../lib/claude';
import { analysisSchema, knowsIt } from '../domain/listingAnalysis';

const JPEG = '/9j/4AAQ', PNG = 'iVBORw0KGgo';
const photo = (data = JPEG) => ({ parts: [{ inlineData: { mimeType: 'image/jpeg', data } }, { text: 'what is it' }] }) as any;

describe('Claude for the photos', () => {
    const env = { ...process.env }, realFetch = globalThis.fetch;
    const asked: { url: string; headers: Record<string, string>; body: any }[] = [];
    /** One answer for each model, by what its name begins with. */
    const answers = (by: Record<string, () => unknown>) => {
        asked.length = 0;
        globalThis.fetch = (async (url: string, init: { body: string; headers: Record<string, string> }) => {
            const body = JSON.parse(init.body);
            asked.push({ url, headers: init.headers, body });
            return by[Object.keys(by).find(name => body.model.startsWith(name))!]();
        }) as any;
    };
    const json = (body: unknown, status = 200) => () => ({ ok: status < 400, status, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body });
    const said = (text: string) => json({ content: [{ type: 'thinking', thinking: 'hm' }, { type: 'text', text }], stop_reason: 'end_turn' });
    const gateway = json({ choices: [{ message: { content: '{"from":"gateway"}' } }] });
    const streamed = (...lines: unknown[]) => () => ({
        ok: true, status: 200, headers: new Headers({ 'content-type': 'text/event-stream' }),
        body: new Blob(lines.map(l => `event: x\ndata: ${JSON.stringify(l)}\n\n`)).stream(),
    });
    const text = (words: string) => ({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: words } });

    beforeEach(() => {
        __resetGeminiForTests();
        for (const name of ['GEMINI_API_KEY', 'OPENAI_VISION_MODEL', 'OPENAI_FAST_MODEL', 'OPENAI_MODEL']) delete process.env[name];
        Object.assign(process.env, { OPENAI_API_KEY: 'gateway-key', OPENAI_BASE_URL: 'https://gateway.example/v1', ANTHROPIC_API_KEY: ' "claude-key"\n', ANTHROPIC_MODEL: 'claude-opus-5-6, claude-sonnet-5-6' });
        jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => jest.restoreAllMocks());
    afterAll(() => { process.env = env; globalThis.fetch = realFetch; });

    it('comes first once it is switched on', () => {
        expect(photoModels().slice(0, 3)).toEqual(['claude-opus-5-6', 'claude-sonnet-5-6', 'gpt-6.3-astra']);
        delete process.env.ANTHROPIC_API_KEY;
        expect([claudeModels(), claudeFamily(), photoModels()[0]]).toEqual([[], [], 'gpt-6.3-astra']);
    });
    it('can be tried with a key alone, while everybody else keeps the models they have', async () => {
        delete process.env.ANTHROPIC_MODEL;
        expect([claudeModels(), photoModels()[0]]).toEqual([[], 'gpt-6.3-astra']);
        expect(claudeFamily()).toHaveLength(4);
        answers({ claude: said('{"from":"claude"}'), gpt: gateway });
        expect(await generateJson({ contents: photo() }, 'quick')).toEqual({ from: 'gateway' });
        expect(await generateJson({ contents: photo() }, 'quick', 'claude-sonnet-5-6')).toEqual({ from: 'claude' });
        expect(asked.map(a => a.body.model)).toEqual(['gpt-6.3-astra', 'claude-sonnet-5-6']);
    });
    it('asks Anthropic itself, with the picture first and the fields in their order', async () => {
        answers({ claude: said('{"a":1}') });
        expect(await generateJson({ contents: photo(PNG), config: { temperature: 0.2, responseSchema: analysisSchema } } as any, 'quick', 'claude-opus-5-6')).toEqual({ a: 1 });
        const { url, headers, body } = asked[0];
        expect([url, headers['x-api-key'], headers['anthropic-version']]).toEqual(['https://api.anthropic.com/v1/messages', 'claude-key', '2026-10-21']);
        expect(body.messages[0].content).toEqual([{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }, { type: 'text', text: 'what is it' }]);
        expect([body.temperature, body.output_config.effort, body.system]).toEqual([undefined, 'low', undefined]);
        const schema = body.output_config.format.schema;
        expect(Object.keys(schema.properties).slice(0, 5)).toEqual(['photo', 'clues', 'title', 'said', 'certain']);
        expect([schema.type, schema.additionalProperties, schema.properties.priceFactors.items.additionalProperties, schema.properties.certain.type]).toEqual(['object', false, false, 'boolean']);
        expect(lastGeminiModel()).toBe('anthropic:claude-opus-5-6');
    });
    it('writes pictures by address and plain questions as they are', () => {
        expect(toClaudeContent({ parts: [{ fileData: { fileUri: 'https://x/y.jpg' } }] })).toEqual([{ type: 'image', source: { type: 'url', url: 'https://x/y.jpg' } }]);
        expect(toClaudeContent('hola')).toEqual([{ type: 'text', text: 'hola' }]);
        expect(jsonSchema({ type: 'OBJECT', properties: { a: { type: 'STRING', enum: ['x'] }, b: { type: 'NUMBER' } }, required: ['a'] })).toEqual({
            type: 'object', properties: { a: { type: 'string', enum: ['x'] }, b: { type: 'number' } }, required: ['a'], additionalProperties: false,
        });
    });
    it('goes back to the gateway when the credit is used up, and does not ask again for a while', async () => {
        const empty = json({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.' } }, 400);
        answers({ claude: empty, gpt: gateway });
        for (let i = 0; i < 2; i++) expect(await generateJson({ contents: photo() }, 'quick')).toEqual({ from: 'gateway' });
        expect(asked.map(a => a.body.model)).toEqual([...claudeModels(), 'gpt-6.3-astra', 'gpt-6.3-astra']);
    });
    it('asks the next one when it is busy, and is asked again the next time', async () => {
        answers({ claude: json({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, 529), gpt: gateway });
        for (let i = 0; i < 2; i++) await generateJson({ contents: photo() }, 'light');
        expect(asked.map(a => a.body.model)).toEqual([...claudeModels(), 'gpt-6.3-astra', ...claudeModels(), 'gpt-6.3-astra']);
        // No connection at all is no reason to give up either.
        answers({ claude: () => { throw new TypeError('fetch failed'); }, gpt: gateway });
        expect(await generateJson({ contents: photo() }, 'light')).toEqual({ from: 'gateway' });
    });
    it('leaves words, and many small pictures, to the gateway', async () => {
        answers({ claude: said('{"a":1}'), gpt: gateway });
        await generateJson({ contents: 'x' }, 'quick');
        await generateJson({ contents: photo(), config: { mediaResolution: 'MEDIA_RESOLUTION_LOW' } } as any, 'quick');
        expect(asked.map(a => a.body.model)).toEqual(['gpt-6.2-sol', 'gpt-6.3-astra']);
    });
    it('hands over the fields as they are written, without what it thinks', async () => {
        answers({
            claude: streamed(
                { type: 'message_start', message: {} }, { type: 'ping' },
                { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'a cord, two legs' } },
                text('{"photo":true,"title":"Pantalón",'), text('"certain":true,"price":'), text('150}'),
                { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } }, { type: 'message_stop' },
            ),
        });
        const heard: string[] = [];
        expect(await streamJson({ contents: photo() }, 'quick', soFar => heard.push(soFar), { only: 'claude-opus-5-6', verdict: knowsIt('title', 2) })).toEqual({ photo: true, title: 'Pantalón', certain: true, price: 150 });
        expect(asked).toHaveLength(1);
        expect(asked[0].body.stream).toBe(true);
        expect(heard.length).toBeGreaterThan(1);
        expect(heard.join('')).not.toMatch(/cord/);
    });
    it('asks one model at a time, and believes it when it is not sure', async () => {
        const unsure = streamed(text('{"photo":true,"title":"Short","certain":false,"maybe":["Pantalón"]}'));
        answers({ claude: unsure, gpt: gateway });
        expect(await streamJson({ contents: photo() }, 'quick', () => undefined, { verdict: knowsIt('title', 2), secondOpinion: true })).toEqual({ photo: true, title: 'Short', certain: false, maybe: ['Pantalón'] });
        expect(asked.map(a => a.body.model)).toEqual(['claude-opus-5-6']);
    });
    it('does not take a refusal or a broken answer for an answer', async () => {
        answers({ 'claude-opus': json({ content: [], stop_reason: 'refusal' }), claude: json({ content: [], stop_reason: 'end_turn' }), gpt: gateway });
        expect(await generateJson({ contents: photo() }, 'light')).toEqual({ from: 'gateway' });
        answers({ 'claude-opus': streamed({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }), claude: streamed(text('{"title":"Correa","certain":true}')) });
        expect(await streamJson({ contents: photo() }, 'quick', () => undefined, { verdict: knowsIt('title', 2) })).toEqual({ title: 'Correa', certain: true });
    });
});
