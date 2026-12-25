process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import { resetDb } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));

import { analyzeImage } from '../controllers/aiController';
import { cleanAnalysis, knowsIt } from '../domain/listingAnalysis';
import { __resetGeminiForTests, finishedFields } from '../lib/gemini';

/** What the model writes about a bike, in the order it is asked for. */
const NAME = { photo: true, clues: 'two wheels, frame reads Trek', title: 'Bici Trek', said: 'Es una bici Trek', certain: true, maybe: [], category: 'sports', suggestedDeliveryType: 'meetup', conditionGrade: 'good', ask: ' ¿Qué rodada es? ' };
const WORTH = { itemName: 'Trek Marlin 5', usedPriceLow: 2800, usedPriceMid: 3200, usedPriceHigh: 3600, newPrice: 9900, suggestedPrice: 3200, priceFactors: [{ label: 'Raspón', percent: -5, seen: true }], missingPhotos: [] };
const TEXT = { description: 'Roja, con frenos de disco.' };
const BIKE = { ...NAME, ...WORTH, ...TEXT };

const env = { ...process.env }, realFetch = globalThis.fetch;
type Asked = { model: string; stream?: boolean; messages: { content: any }[]; reasoning_effort?: string; signal?: AbortSignal };
const asked: Asked[] = [];
const userWords = (n: number) => asked[n].messages[asked[n].messages.length - 1].content as { text?: string; image_url?: { url: string } }[];
const question = (n = 0) => userWords(n).find(p => p.text)!.text!;
type Answer = (body: Asked, signal: AbortSignal) => unknown;
/** What each model answers: "one" is asked together with "two", "three" when one of them fails. */
const models = (answers: Record<string, Answer>) => {
    globalThis.fetch = (async (_url: string, init: { body: string; signal: AbortSignal }) => {
        const body = { ...JSON.parse(init.body), signal: init.signal } as Asked;
        asked.push(body);
        return (answers[body.model] ?? never)(body, init.signal);
    }) as any;
};
const never: Answer = (_body, signal) => new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted'))));
/** The same answer from every model. */
const model = (answer: Answer) => models({ one: answer, two: answer, three: answer });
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

const parts = ['name', 'text', 'worth'];
const failed = ['name', 'worth', 'text'].map(p => ({ part: p, failed: true }));
/** A stream that is written by hand. */
const byHand = () => {
    let pen!: ReadableStreamDefaultController;
    const answer: Answer = () => flowing(new ReadableStream({ start(c) { pen = c; } }));
    return { answer, write: (text: string) => pen.enqueue(sse(text)), end: () => pen.close(), breakOff: () => pen.error(new Error('connection lost')) };
};
const settle = () => new Promise(r => setTimeout(r, 20));
const nameOf = async (r: Promise<Run> | Run) => part(await r, 'name')[0];

describe('reading the photos of a listing', () => {
    it('hands over name, price and text of one reading', async () => {
        const r = await run({ stream: true });
        expect(inOrder(r)).toEqual(parts);
        expect(part(r, 'name')[0]).toEqual({ part: 'name', title: 'Bici Trek', said: 'Es una bici Trek', maybe: [], category: 'sports', suggestedDeliveryType: 'meetup', conditionGrade: 'good', ask: '¿Qué rodada es?' });
        expect(part(r, 'worth')[0]).toMatchObject({ suggestedPrice: 3200, newPrice: 9900, pricing: { basis: 'estimate', mid: 3200 }, priceFactors: [{ label: 'Raspón' }] });
        expect(part(r, 'text')[0]).toEqual({ part: 'text', description: 'Roja, con frenos de disco.' });
        expect(asked[0]).toMatchObject({ model: 'one', stream: true });
    });
    it('hands over the name while the rest is still being written', async () => {
        const hand = byHand();
        models({ one: hand.answer });
        const { seen, done } = start({ stream: true });
        const text = JSON.stringify(BIKE), cut = text.indexOf('"itemName"') + 14;
        await settle();
        hand.write(text.slice(0, cut));
        await settle();
        expect(seen.lines.map(l => l.part)).toEqual(['name']);
        hand.write(text.slice(cut));
        hand.end();
        expect(inOrder(await done)).toEqual(parts);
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
        expect(inOrder(await run({ stream: true }))).toEqual(parts);
        expect(asked.every(a => a.stream)).toBe(true);
    });
    it('asks for it in one piece when the answer breaks off, and says nothing twice', async () => {
        const hand = byHand();
        const whole = atOnce({ ...BIKE, title: 'Bicicleta', description: 'Completa.' });
        models({ one: (body, signal) => (body.stream ? hand.answer(body, signal) : whole(body, signal)) });
        const { done } = start({ stream: true });
        await settle();
        hand.write(JSON.stringify(BIKE).slice(0, 330));
        await settle();
        hand.breakOff();
        const r = await done;
        expect(inOrder(r)).toEqual(parts);
        expect(part(r, 'name')[0].title).toBe('Bici Trek');
        expect(part(r, 'text')[0].description).toBe('Completa.');
        expect(asked.filter(a => a.model === 'one').map(a => !!a.stream)).toEqual([true, false]);
    });
    it('says which part never came', async () => {
        const { description: _d, ...rest } = BIKE;
        model(written(rest));
        const r = await run({ stream: true });
        expect(part(r, 'name')).toHaveLength(1);
        expect(part(r, 'text')).toEqual([{ part: 'text', failed: true }]);
        model(() => ({ ok: false, status: 429, headers: new Headers(), json: async () => ({ error: { message: 'busy' } }) }));
        expect((await run({ stream: true })).lines).toEqual(failed);
    });

    describe('two models look at once', () => {
        const blind = { ...BIKE, photo: false, title: '无法识别商品', description: '没有收到照片。' };
        const blanket = { ...BIKE, title: 'Cobija de retazos', certain: false, maybe: ['Pantalón con cordón'], description: 'Tela con cuadros.' };
        const trousers = { ...BIKE, title: 'Pantalón de retazos', description: 'Con cordón en la cintura.' };
        const wait = (ms: number, then: Answer): Answer => (body, signal) => new Promise(r => setTimeout(() => r(then(body, signal)), ms));

        it('and the first that is sure is taken', async () => {
            models({ one: written(BIKE) });
            expect((await nameOf(run({ stream: true }))).title).toBe('Bici Trek');
            // The other one is told to stop, the one that is writing is not.
            expect(asked.map(a => [a.model, a.signal!.aborted])).toEqual([['one', false], ['two', true]]);
        });
        it('one that is not sure waits for the other', async () => {
            models({ one: written(blanket), two: wait(30, written(trousers)) });
            const r = await run({ stream: true });
            expect([part(r, 'name').map(n => n.title), part(r, 'text')[0].description]).toEqual([['Pantalón de retazos'], 'Con cordón en la cintura.']);
            // Neither is sure: the second look counts for more.
            models({ one: written(blanket), two: wait(30, written({ ...trousers, certain: false, maybe: ['Falda'] })) });
            expect(await nameOf(run({ stream: true }))).toMatchObject({ title: 'Pantalón de retazos', maybe: ['Falda'] });
            // The other one sees nothing.
            models({ one: written(blanket), two: wait(30, written(blind)) });
            expect(await nameOf(run({ stream: true }))).toMatchObject({ title: 'Cobija de retazos', maybe: ['Pantalón con cordón'] });
        });
        it('a list of other words is no doubt', async () => {
            models({ one: written({ ...BIKE, maybe: ['Bicicleta de montaña'] }), two: wait(30, written(trousers)) });
            expect(await nameOf(run({ stream: true }))).toMatchObject({ title: 'Bici Trek', maybe: [] });
            // Left out: it goes on all the same, and the name does not wait for the rest.
            const { certain: _c, ...rest } = BIKE, hand = byHand(), text = JSON.stringify(rest), cut = text.indexOf('"itemName"') + 14;
            models({ one: hand.answer });
            const { seen, done } = start({ stream: true });
            await settle();
            hand.write(text.slice(0, cut));
            await settle();
            expect(seen.lines.map(l => l.title)).toEqual(['Bici Trek']);
            hand.write(text.slice(cut));
            hand.end();
            await done;
        });
        it('but not for ever', async () => {
            jest.useFakeTimers();
            models({ one: written(blanket) });
            const { seen, done } = start({ stream: true });
            await jest.advanceTimersByTimeAsync(13_000);
            expect(seen.lines).toEqual([]);
            await jest.advanceTimersByTimeAsync(1500);
            jest.useRealTimers();
            expect((await nameOf(done)).title).toBe('Cobija de retazos');
        });
        it('and a third one when neither gets anywhere', async () => {
            process.env.OPENAI_MODEL = 'one, two, three';
            models({ one: written(blind), two: written({ ...BIKE, title: ' ', description: 'Algo de metal.' }), three: written(BIKE) });
            const r = await run({ stream: true });
            expect([part(r, 'name').map(n => n.title), part(r, 'text')[0].description]).toEqual([['Bici Trek'], 'Roja, con frenos de disco.']);
            // Nobody saw it: the seller fills it in, instead of a listing called "cannot tell".
            model(written(blind));
            expect((await run({ stream: true })).lines).toEqual(failed);
        });
        it('one is enough when the seller has said what it is', async () => {
            await run({ stream: true, named: 'Pantalón', sure: true });
            expect(asked).toHaveLength(1);
        });
    });
    it('a model that skips the question has seen the photo, as far as anybody can tell', async () => {
        const { photo: _p, ...rest } = BIKE;
        model(written(rest));
        expect((await nameOf(run({ stream: true }))).title).toBe('Bici Trek');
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
        asked.length = 0;
        await run({ stream: true, named: 'Pantalón', sure: true });
        expect(question()).toContain('The seller has it at hand and says it is: "Pantalón". It IS that');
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
        // The same thing in other words, by the noun it begins with.
        expect(cleanAnalysis({ title: 'Correa para perro de cuerda', maybe: ['Correa de entrenamiento', 'Línea de paseo'] })!.maybe).toEqual(['Línea de paseo']);
        expect(cleanAnalysis({ title: 'Patchwork throw', maybe: ['Patchwork trousers'] }, 'en')!.maybe).toEqual(['Patchwork trousers']);
        expect(cleanAnalysis({ title: 'Zara 拼布长裤', maybe: ['Zara 拼布半身裙'] }, 'zh')!.maybe).toEqual(['Zara 拼布半身裙']);
        expect(cleanAnalysis({ title: 'Cobija', certain: true, maybe: ['Mantel'] })!.maybe).toEqual([]);
        expect(cleanAnalysis({ title: 'Cobija', certain: false, maybe: ['Mantel'] })!.maybe).toEqual(['Mantel']);
        expect(cleanAnalysis({ title: 'Bici', maybe: 'Moto' })!.maybe).toEqual([]);
        expect(cleanAnalysis({ title: 'Bici' })!.maybe).toEqual([]);
    });
    it('knows as early as it can whether an answer is of use', () => {
        const listing = knowsIt('title', 2), search = knowsIt('q', 1), seen = { photo: true, clues: 'two wheels' };
        expect([listing({}), listing(seen), listing({ ...seen, title: 'Bici', said: 'Es una bici' })]).toEqual([undefined, undefined, undefined]);
        expect([listing({ photo: false }), listing({ ...seen, title: ' ' }), search({ ...seen, q: '' })]).toEqual(['useless', 'useless', 'useless']);
        expect([true, false, 'false'].map(certain => listing({ ...seen, title: 'Bici', said: 'x', certain }))).toEqual(['good', 'unsure', 'unsure']);
        expect([search({ ...seen, q: 'bici' }), search({ ...seen, q: 'bici', certain: false }), search({ ...seen, q: 'bici', certain: true })]).toEqual([undefined, 'unsure', 'good']);
        // It went on without saying how certain it is.
        expect([listing({ ...seen, title: 'Bici', said: 'x', maybe: [] }), search({ ...seen, q: 'bici', words: 'bici|bicicleta' })]).toEqual(['good', 'good']);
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
