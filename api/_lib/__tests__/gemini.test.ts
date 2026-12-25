import { __resetGeminiForTests, geminiModelChain, generateJson, isModelUnavailable, openAiModels, photoModels, pickModel, quickModels, reasoningFor, stripCodeFence } from '../lib/gemini';

describe('gemini helper', () => {
    it('builds the model chain from env, de-duplicated', () => {
        expect(geminiModelChain({} as NodeJS.ProcessEnv)[0]).toBe('gemini-2.5-flash');
        expect(geminiModelChain({ GEMINI_MODEL: 'a', GEMINI_FALLBACK_MODELS: 'b, a ,c' } as NodeJS.ProcessEnv)).toEqual(['a', 'b', 'c']);
        expect(geminiModelChain({ GEMINI_MODEL: 'a', GEMINI_FALLBACK_MODELS: '' } as NodeJS.ProcessEnv)).toEqual(['a']);
    });

    it('treats retired / unknown models as unavailable, other errors not', () => {
        expect(isModelUnavailable({ status: 404, message: 'x' })).toBe(true);
        expect(isModelUnavailable({ message: 'models/gemini-2.0-flash is not found for API version v1beta' })).toBe(true);
        expect(isModelUnavailable({ status: 429, message: 'quota exceeded' })).toBe(false);
        expect(isModelUnavailable({ status: 400, message: 'invalid argument' })).toBe(false);
    });

    it('strips markdown code fences', () => {
        expect(stripCodeFence('```json\n{"a":1}\n```')).toBe('{"a":1}');
        expect(stripCodeFence('{"a":1}')).toBe('{"a":1}');
    });
});

describe('how much a task may think', () => {
    const env = { ...process.env };
    const realFetch = globalThis.fetch;
    const asked: any[] = [];
    const answers = (...list: { status?: number; body: unknown }[]) => {
        asked.length = 0;
        globalThis.fetch = (async (_url: string, init: { body: string }) => {
            asked.push(JSON.parse(init.body));
            const { status = 200, body } = list[Math.min(asked.length, list.length) - 1];
            return { ok: status < 400, status, json: async () => body };
        }) as any;
    };
    const ok = { body: { choices: [{ message: { content: '{"a":1}' } }] } };
    beforeEach(() => {
        __resetGeminiForTests();
        delete process.env.GEMINI_API_KEY;
        delete process.env.OPENAI_FAST_MODEL;
        Object.assign(process.env, { OPENAI_API_KEY: 'k', OPENAI_MODEL: 'gpt-5.6-sol' });
    });
    afterAll(() => { process.env = env; globalThis.fetch = realFetch; });

    it('knows the small sibling and each model\'s words for it', () => {
        expect(quickModels()).toEqual(['gpt-5.6-luna', 'gpt-5.6-sol']);
        expect(quickModels({ OPENAI_FAST_MODEL: 'x', OPENAI_MODEL: 'gpt-4o-mini' } as any)).toEqual(['x', 'gpt-4o-mini']);
        const gateway = { OPENAI_BASE_URL: 'https://gateway.example/v1' } as any;
        expect([openAiModels(gateway), quickModels(gateway)]).toEqual([['gpt-5.6-sol', 'gpt-5.6-terra'], ['gpt-5.6-sol', 'gpt-5.6-terra']]);
        expect(openAiModels({} as any)).toEqual(['gpt-4o-mini']);
        expect(pickModel(['text-embedding-3', 'gpt-7-nova'])).toBe('gpt-7-nova');
        expect(['gpt-5.6-sol', 'gpt-5-mini', 'gpt-4o-mini'].map(m => reasoningFor(m, 'quick'))).toEqual(['none', 'minimal', undefined]);
        expect(['gpt-6-sol', 'gpt-6.1-terra', 'gpt-6.1-sol', 'gpt-6.2-astra', 'x/gpt-7-luna'].map(m => reasoningFor(m, 'quick'))).toEqual(['none', 'none', 'low', 'low', 'none']);
        expect(reasoningFor('gpt-5.6-sol', 'light')).toBe('low');
        expect(reasoningFor('gpt-5.6-sol', 'normal')).toBeUndefined();
    });
    it('asks the small model without thinking, and the main one as before', async () => {
        answers(ok);
        await generateJson({ contents: 'x' }, 'quick');
        await generateJson({ contents: 'x' });
        expect(asked.map(a => [a.model, a.reasoning_effort])).toEqual([['gpt-5.6-luna', 'none'], ['gpt-5.6-sol', undefined]]);
    });
    it('shows pictures to the models that see them best', async () => {
        const gateway = { OPENAI_BASE_URL: 'https://gateway.example/v1' } as any;
        expect(photoModels(gateway)).toEqual(['gpt-6.3-astra', 'gpt-6.1-terra', 'gpt-6.2-astra', 'gpt-5.6-sol', 'gpt-5.6-terra']);
        expect(photoModels({ ...gateway, OPENAI_VISION_MODEL: 'eye-1, eye-2', OPENAI_MODEL: 'x' })).toEqual(['eye-1', 'eye-2', 'x']);
        expect(photoModels({ OPENAI_MODEL: 'gpt-5.6-sol' } as any)).toEqual(['gpt-5.6-sol']);
        process.env.OPENAI_VISION_MODEL = 'eye';
        answers(ok);
        await generateJson({ contents: { parts: [{ inlineData: { mimeType: 'image/jpeg', data: 'AAA' } }, { text: 'x' }] } as any }, 'quick');
        await generateJson({ contents: { parts: [{ fileData: { fileUri: 'https://x/y.jpg' } }, { text: 'x' }] } as any }, 'light');
        await generateJson({ contents: { parts: [{ text: 'x' }] } as any }, 'quick');
        delete process.env.OPENAI_VISION_MODEL;
        expect(asked.map(a => a.model)).toEqual(['eye', 'eye', 'gpt-5.6-luna']);
    });
    it('moves on when the endpoint does not serve it, and remembers', async () => {
        answers({ status: 503, body: { error: { message: '当前分组下对于模型 gpt-5.6-luna 无可用渠道' } } }, ok);
        expect(await generateJson({ contents: 'x' }, 'quick')).toEqual({ a: 1 });
        await generateJson({ contents: 'x' }, 'quick');
        expect(asked.map(a => a.model)).toEqual(['gpt-5.6-luna', 'gpt-5.6-sol', 'gpt-5.6-sol']);
    });
    it('asks a second model when the first one drags on, and takes the first answer', async () => {
        jest.useFakeTimers();
        const signals: AbortSignal[] = [];
        asked.length = 0;
        globalThis.fetch = ((_url: string, init: { body: string; signal: AbortSignal }) => {
            asked.push(JSON.parse(init.body));
            signals.push(init.signal);
            return asked.length === 1 ? new Promise(() => undefined) : Promise.resolve({ ok: true, status: 200, json: async () => ok.body });
        }) as any;
        const answer = generateJson({ contents: 'x' }, 'quick');
        await jest.advanceTimersByTimeAsync(3000);
        expect(asked).toHaveLength(1);
        await jest.advanceTimersByTimeAsync(1000);
        expect(await answer).toEqual({ a: 1 });
        expect(asked.map(a => a.model)).toEqual(['gpt-5.6-luna', 'gpt-5.6-sol']);
        expect(signals[0].aborted).toBe(true);
        jest.useRealTimers();
    });
    it('asks the endpoint what it serves when every known model is gone', async () => {
        const gone = { ok: false, status: 404, json: async () => ({ error: { message: 'model not found' } }) };
        asked.length = 0;
        globalThis.fetch = (async (url: string, init?: { body: string }) => {
            if (url.endsWith('/models')) return { ok: true, json: async () => ({ data: [{ id: 'text-embedding-9' }, { id: 'nova-1' }] }) };
            const body = JSON.parse(init!.body);
            asked.push(body.model);
            return body.model === 'nova-1' ? { ok: true, status: 200, json: async () => ok.body } : gone;
        }) as any;
        expect(await generateJson({ contents: 'x' }, 'quick')).toEqual({ a: 1 });
        expect(await generateJson({ contents: 'x' })).toEqual({ a: 1 });
        expect(asked).toEqual(['gpt-5.6-luna', 'gpt-5.6-sol', 'nova-1', 'nova-1']);
    });
    it('sends a temperature only where it is taken', async () => {
        answers(ok);
        const ask = (model: string, effort: 'quick' | 'light' | 'normal') => generateJson({ contents: 'x', config: { temperature: 0 } }, effort, model);
        for (const [model, effort] of [['gpt-5.6-sol', 'quick'], ['gpt-6.1-sol', 'quick'], ['gpt-5.6-sol', 'light'], ['gpt-5.6-sol', 'normal'], ['gpt-4o-mini', 'normal'], ['qwen-vl', 'quick']] as const) await ask(model, effort);
        expect(asked.map(a => a.temperature)).toEqual([0, undefined, undefined, undefined, 0, 0]);
    });
    it('lets a model think a little when it cannot do without', async () => {
        answers({ status: 400, body: { error: { message: "Unsupported value: 'reasoning_effort' does not support 'none' with this model." } } }, ok);
        await generateJson({ contents: 'x' }, 'quick');
        await generateJson({ contents: 'x' }, 'quick');
        // Tasks that leave it to the model still do.
        await generateJson({ contents: 'x' }, 'normal', 'gpt-5.6-luna');
        expect(asked.map(a => a.reasoning_effort)).toEqual(['none', 'low', 'low', undefined]);
    });
    it('drops a setting the endpoint turns down', async () => {
        const no = { status: 400, body: { error: { message: "Unsupported parameter: 'reasoning_effort'" } } };
        answers(no, no, ok);
        await generateJson({ contents: 'x' }, 'quick');
        await generateJson({ contents: 'x' }, 'quick');
        // Too little thinking for it, perhaps; no such setting, then.
        expect(asked.map(a => a.reasoning_effort)).toEqual(['none', 'low', undefined, undefined]);
    });
});
