process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import { resetDb } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));

import { analyzeImage } from '../controllers/aiController';
import { cleanAnalysis } from '../domain/listingAnalysis';
import { __resetGeminiForTests, finishedFields } from '../lib/gemini';

/** What the model writes about a bike, in the order it is asked for. */
const NAME = { photo: true, clues: 'two wheels, frame reads Trek', title: 'Bici Trek', said: 'Es una bici Trek', maybe: [], category: 'sports', suggestedDeliveryType: 'meetup', conditionGrade: 'good', ask: ' ¿Qué rodada es? ' };
const WORTH = { itemName: 'Trek Marlin 5', usedPriceLow: 2800, usedPriceMid: 3200, usedPriceHigh: 3600, newPrice: 9900, suggestedPrice: 3200, priceFactors: [{ label: 'Raspón', percent: -5, seen: true }], missingPhotos: [] };
const TEXT = { description: 'Roja, con frenos de disco.' };
const BIKE = { ...NAME, ...WORTH, ...TEXT };

const env = { ...process.env }, realFetch = globalThis.fetch;
type Asked = { model: string; stream?: boolean; messages: { content: any }[]; reasoning_effort?: string; signal?: AbortSignal };
const asked: Asked[] = [];
const userWords = (n: number) => asked[n].messages[asked[n].messages.length - 1].content as { text?: string; image_url?: { url: string } }[];
const question = (n = 0) => userWords(n).find(p => p.text)!.text!;
type Answer = (body: Asked, signal: AbortSignal) => unknown;
const model = (...answers: Answer[]) => {
    globalThis.fetch = (async (_url: string, init: { body: string; signal: AbortSignal }) => {
        const body = { ...JSON.parse(init.body), signal: init.signal } as Asked;
        asked.push(body);
        return answers[Math.min(asked.length, answers.length) - 1](body, init.signal);
    }) as any;
};
const sse = (words: string) => new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: words } }] })}\n\n`);
const flowing = (body: ReadableStream) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'text/event-stream; charset=utf-8' }), body });
/** Written in pieces of a few letters, cut anywhere. */
const written = (answer: unknown, piece = 7): Answer => () => flowing(new ReadableStream({
    start(c) {
        const text = typeof answer === 'string' ? answer : JSON.stringify(answer);
        c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"role":"assistant","content":""}}]}\n\n: keep-alive\n\n'));
        for (let i = 0; i < text.length; i += piece) c.enqueue(sse(text.slice(i, i + piece)));
        c.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
        c.close();
    },
}));
const atOnce = (answer: unknown): Answer => () => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ choices: [{ message: { content: JSON.stringify(answer) } }] }) });

interface Run { code: number; body?: any; lines: any[] }
const start = (body: Record<string, unknown>) => {
    const seen: Run = { code: 200, lines: [] };
    const done = new Promise<Run>((resolve, reject) => {
        const res: any = {
            headersSent: false,
            status(c: number) { seen.code = c; return this; }, set() { return this; }, flushHeaders() { this.headersSent = true; },
            write(s: string) { seen.lines.push(...s.trim().split('\n').map(l => JSON.parse(l))); }, end() { resolve(seen); },
            json(b: any) { seen.body = b; resolve(seen); },
        };
        analyzeImage({ body: { image: 'data:image/jpeg;base64,AAA', language: 'es', ...body }, query: {}, params: {}, headers: {}, user: { id: 'u' } } as any, res, (e: any) => (e?.status ? resolve({ ...seen, code: e.status }) : reject(e)));
    });
    return { seen, done };
};
const run = (body: Record<string, unknown>) => start(body).done;
const part = (r: Run, name: string) => r.lines.filter(l => l.part === name);
/** The name always comes first; the price is compared with others before it goes out. */
const inOrder = (r: Run) => [r.lines[0]?.part, ...r.lines.slice(1).map(l => l.part).sort()];

let quiet: jest.SpyInstance[];
beforeEach(() => {
    resetDb({ products: [], orders: [] });
    __resetGeminiForTests();
    asked.length = 0;
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_FAST_MODEL;
    Object.assign(process.env, { OPENAI_API_KEY: 'k', OPENAI_MODEL: 'one, two' });
    model(written(BIKE));
    quiet = (['error', 'warn'] as const).map(kind => jest.spyOn(console, kind).mockImplementation(() => undefined));
});
afterEach(() => quiet.forEach(q => q.mockRestore()));
afterAll(() => { process.env = env; globalThis.fetch = realFetch; });

describe('reading the photos of a listing', () => {
    it('looks once and hands over name, price and text', async () => {
        const r = await run({ stream: true });
        expect(inOrder(r)).toEqual(['name', 'text', 'worth']);
        expect(part(r, 'name')[0]).toEqual({ part: 'name', title: 'Bici Trek', said: 'Es una bici Trek', maybe: [], category: 'sports', suggestedDeliveryType: 'meetup', conditionGrade: 'good', ask: '¿Qué rodada es?' });
        expect(part(r, 'worth')[0]).toMatchObject({ suggestedPrice: 3200, newPrice: 9900, pricing: { basis: 'estimate', mid: 3200 }, priceFactors: [{ label: 'Raspón' }] });
        expect(part(r, 'text')[0]).toEqual({ part: 'text', description: 'Roja, con frenos de disco.' });
        expect(asked).toHaveLength(1);
        expect(asked[0]).toMatchObject({ model: 'one', stream: true });
    });
    it('hands over the name while the rest is still being written', async () => {
        let pen!: ReadableStreamDefaultController;
        model(() => flowing(new ReadableStream({ start(c) { pen = c; } })));
        const { seen, done } = start({ stream: true });
        const text = JSON.stringify(BIKE), cut = text.indexOf('"itemName"') + 14;
        const settle = () => new Promise(r => setTimeout(r, 20));
        await settle();
        pen.enqueue(sse(text.slice(0, cut)));
        await settle();
        expect(seen.lines.map(l => l.part)).toEqual(['name']);
        pen.enqueue(sse(text.slice(cut)));
        pen.close();
        expect(inOrder(await done)).toEqual(['name', 'text', 'worth']);
    });
    it('answers older app versions with everything at once', async () => {
        const { code, body } = await run({});
        expect(code).toBe(200);
        expect(body).toMatchObject({ title: 'Bici Trek', description: 'Roja, con frenos de disco.', category: 'sports', suggestedPrice: 3200, suggestedDeliveryType: 'meetup', conditionGrade: 'good', newPrice: 9900, pricing: { basis: 'estimate', mid: 3200 } });
        model(written({}));
        expect((await run({})).code).toBe(500);
    });
    it('works with an endpoint that does not stream', async () => {
        model(atOnce(BIKE));
        expect(inOrder(await run({ stream: true }))).toEqual(['name', 'text', 'worth']);
        expect(asked).toHaveLength(1);
    });
    it('asks for it in one piece when the answer breaks off, and says nothing twice', async () => {
        const broken: Answer = () => flowing(new ReadableStream({
            start(c) { c.enqueue(sse(JSON.stringify(BIKE).slice(0, 330))); setTimeout(() => c.error(new Error('connection lost')), 5); },
        }));
        model(broken, atOnce({ ...BIKE, title: 'Bicicleta', description: 'Completa.' }));
        const r = await run({ stream: true });
        expect(inOrder(r)).toEqual(['name', 'text', 'worth']);
        expect(part(r, 'name')[0].title).toBe('Bici Trek');
        expect(part(r, 'text')[0].description).toBe('Completa.');
        expect(asked.map(a => !!a.stream)).toEqual([true, false]);
    });
    it('says which part never came', async () => {
        const { description: _d, ...rest } = BIKE;
        model(written(rest));
        const r = await run({ stream: true });
        expect(part(r, 'name')).toHaveLength(1);
        expect(part(r, 'text')).toEqual([{ part: 'text', failed: true }]);
        model(() => ({ ok: false, status: 429, headers: new Headers(), json: async () => ({ error: { message: 'busy' } }) }));
        expect((await run({ stream: true })).lines).toEqual(['name', 'worth', 'text'].map(p => ({ part: p, failed: true })));
    });
    it('gives the question to a second model when the first one does not begin', async () => {
        jest.useFakeTimers();
        model(() => new Promise(() => undefined), written(BIKE));
        const { done } = start({ stream: true });
        await jest.advanceTimersByTimeAsync(8000);
        expect(asked).toHaveLength(1);
        await jest.advanceTimersByTimeAsync(1500);
        jest.useRealTimers();
        expect(part(await done, 'name')[0].title).toBe('Bici Trek');
        expect(asked.map(a => a.model)).toEqual(['one', 'two']);
        // The one that did not begin is told to stop, the one that is writing is not.
        expect(asked.map(a => a.signal!.aborted)).toEqual([true, false]);
    });

    it('passes over a model that never got the picture', async () => {
        const blind = { ...BIKE, photo: false, title: '无法识别商品', description: '没有收到照片。' };
        model(written(blind), written(BIKE));
        const r = await run({ stream: true });
        expect(part(r, 'name')).toEqual([expect.objectContaining({ title: 'Bici Trek' })]);
        expect(part(r, 'text')[0].description).toBe('Roja, con frenos de disco.');
        expect(asked.map(a => a.model)).toEqual(['one', 'two']);
        // One that sees it but cannot tell what it is: another one may.
        asked.length = 0;
        model(written({ ...BIKE, title: '', description: 'Algo de metal.' }), written(BIKE));
        const second = await run({ stream: true });
        expect([part(second, 'name')[0].title, part(second, 'text')[0].description, asked.length]).toEqual(['Bici Trek', 'Roja, con frenos de disco.', 2]);
        // Nobody saw it: the seller fills it in, instead of a listing called "cannot tell".
        asked.length = 0;
        model(written(blind));
        expect((await run({ stream: true })).lines).toEqual(['name', 'worth', 'text'].map(p => ({ part: p, failed: true })));
        // One that skips the question has seen it, as far as anybody can tell.
        const { photo: _p, ...rest } = BIKE;
        model(written(rest));
        expect(part(await run({ stream: true }), 'name')[0].title).toBe('Bici Trek');
    });
    it('is told to look before it names, and that the first photo decides', async () => {
        await run({ stream: true, language: 'zh', otherImages: ['data:image/webp;base64,BBB'] });
        const [cover, other] = userWords(0);
        expect([cover.image_url?.url, other.image_url?.url]).toEqual(['data:image/jpeg;base64,AAA', 'data:image/webp;base64,BBB']);
        expect(question()).toContain('every text MUST be in Chinese');
        // Examples in another language would pull the answer into it.
        expect(question()).toContain('这是一张丝绒单人沙发');
        expect(question()).not.toMatch(/sillón|armchair/);
        expect(question()).toContain('the item is the one in the FIRST photo');
        const schema = asked[0].messages[0].content as string;
        const at = (field: string) => schema.indexOf(`"${field}":{`);
        expect(at('clues')).toBeGreaterThan(0);
        expect([at('photo') < at('clues') && at('clues') < at('title'), at('title') < at('usedPriceMid'), at('usedPriceMid') < at('description')]).toEqual([true, true, true]);
        expect(question()).not.toContain('seller called it');
    });
    it('takes the name the seller gives', async () => {
        await run({ stream: true, named: 'Pantalón "Zara"' });
        expect(question()).toContain('Before taking these photos the seller called it: "Pantalón \\"Zara\\"".');
        await run({ stream: true, named: 'Pantalón', sure: true });
        expect(question(1)).toContain('The seller has it at hand and says it is: "Pantalón". It IS that');
    });
    it('keeps the price the seller says in the note', async () => {
        model(written({ ...BIKE, suggestedPrice: 2500 }));
        expect((await run({ note: 'la dejo en 2500' })).body.suggestedPrice).toBe(2500);
        expect((await run({ note: 'poco uso' })).body.suggestedPrice).toBe(3200);
    });
});

describe('what the model says is cleaned up', () => {
    it('other names are other names', () => {
        expect(cleanAnalysis({ title: 'Cobija de retazos', maybe: ['cobija de retazos.', ' Pantalón con cordón ', '', 'Pantalón con cordón', 'Cortina', 'Mantel'] })!.maybe).toEqual(['Pantalón con cordón', 'Cortina']);
        expect(cleanAnalysis({ title: 'Bici', maybe: 'Moto' })!.maybe).toEqual([]);
        expect(cleanAnalysis({ title: 'Bici' })!.maybe).toEqual([]);
    });
    it('reads the finished fields of an object that is still being written', () => {
        expect(finishedFields('')).toEqual({});
        expect(finishedFields('```json\n{"a":1')).toEqual({});
        expect(finishedFields('```json\n{"a":1,"b":"x')).toEqual({ a: 1 });
        // Commas, quotes and brackets inside a text are just text.
        expect(finishedFields('{"a":"1, {2} \\"3\\", [4","b":[{"c":1,"d":2},{"c":3')).toEqual({ a: '1, {2} "3", [4' });
        expect(finishedFields('{"a":"\\\\","b":[1,2],')).toEqual({ a: '\\', b: [1, 2] });
        expect(finishedFields('{"a":{"b":[]}} and that is it, {"a":2}')).toEqual({ a: { b: [] } });
        expect(finishedFields('no, sorry')).toEqual({});
        const text = JSON.stringify(BIKE);
        for (let i = 0; i <= text.length; i++) for (const [k, v] of Object.entries(finishedFields(text.slice(0, i)))) expect(v).toEqual((BIKE as any)[k]);
        expect(finishedFields(text)).toEqual(BIKE);
    });
});
