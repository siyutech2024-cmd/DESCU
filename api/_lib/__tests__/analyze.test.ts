process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import { resetDb } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));
const answers: Record<string, () => unknown> = {};
const asked: string[] = [];
const prompts: Record<string, string> = {};
jest.mock('../lib/gemini', () => ({
    isAiConfigured: () => true,
    generateJson: async (p: any) => {
        const text = p.contents.parts.at(-1).text as string;
        const part = /TASK: name/.test(text) ? 'name' : /TASK: write/.test(text) ? 'text' : 'worth';
        asked.push(part);
        prompts[part] = text;
        return answers[part]();
    },
}));

import { analyzeImage } from '../controllers/aiController';

const run = (body: Record<string, unknown>) => new Promise<{ code: number; body?: any; lines?: any[] }>((resolve, reject) => {
    let out = '';
    const res: any = {
        code: 200, headersSent: false,
        status(c: number) { this.code = c; return this; }, set() { return this; }, flushHeaders() { this.headersSent = true; },
        write(s: string) { out += s; }, end() { resolve({ code: this.code, lines: out.trim().split('\n').map(l => JSON.parse(l)) }); },
        json(b: any) { resolve({ code: this.code, body: b }); },
    };
    analyzeImage({ body: { image: 'data:image/jpeg;base64,AAA', language: 'es', ...body }, query: {}, params: {}, headers: {}, user: { id: 'u' } } as any, res, (e: any) => (e?.status ? resolve({ code: e.status }) : reject(e)));
});

beforeEach(() => {
    resetDb({ products: [], orders: [] });
    asked.length = 0;
    answers.name = () => ({ title: 'Bici Trek', said: 'Es una bici Trek', category: 'sports', suggestedDeliveryType: 'meetup', conditionGrade: 'good' });
    answers.text = () => ({ description: 'Roja, con frenos de disco.' });
    answers.worth = () => ({ itemName: 'Trek Marlin 5', conditionGrade: 'good', usedPriceLow: 2800, usedPriceMid: 3200, usedPriceHigh: 3600, newPrice: 9900, suggestedPrice: 3200, priceFactors: [{ label: 'Raspón', percent: -5, seen: true }], missingPhotos: [] });
});

describe('reading the photos of a listing', () => {
    it('answers older app versions with everything at once', async () => {
        const { code, body } = await run({});
        expect(code).toBe(200);
        expect(body).toMatchObject({ title: 'Bici Trek', description: 'Roja, con frenos de disco.', category: 'sports', suggestedPrice: 3200, suggestedDeliveryType: 'meetup', conditionGrade: 'good', newPrice: 9900, pricing: { basis: 'estimate', mid: 3200 } });
        expect(asked.sort()).toEqual(['name', 'text', 'worth']);
    });
    it('hands over each part by itself, and says which one failed', async () => {
        answers.text = () => { throw new Error('busy'); };
        const quiet = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        const { lines } = await run({ stream: true });
        quiet.mockRestore();
        expect(lines).toHaveLength(3);
        expect(lines!.find(l => l.part === 'name')).toMatchObject({ title: 'Bici Trek', said: 'Es una bici Trek', category: 'sports' });
        expect(lines!.find(l => l.part === 'worth')).toMatchObject({ suggestedPrice: 3200, pricing: { mid: 3200 } });
        expect(lines!.find(l => l.part === 'text')).toEqual({ part: 'text', failed: true });
    });
    it('asks the seller something that fits the thing, and lets the first photo decide what it is', async () => {
        answers.name = () => ({ title: 'Edredón de retazos', category: 'furniture', conditionGrade: 'good', ask: ' ¿Qué medidas tiene? ' });
        const { lines } = await run({ stream: true, language: 'zh' });
        expect(lines!.find(l => l.part === 'name')).toMatchObject({ title: 'Edredón de retazos', ask: '¿Qué medidas tiene?' });
        expect(prompts.name).toContain('ask: in Chinese');
        // All three are asked separately: they must speak about the same thing.
        for (const part of ['name', 'text', 'worth']) expect(prompts[part]).toContain('the item is the one in the FIRST photo');
        answers.name = () => ({ title: 'Bici Trek', category: 'sports' });
        expect((await run({ stream: true })).lines!.find(l => l.part === 'name').ask).toBe('');
    });
    it('keeps the price the seller says in the note', async () => {
        answers.worth = () => ({ itemName: 'Bici', usedPriceMid: 3200, suggestedPrice: 2500 });
        expect((await run({ note: 'la dejo en 2500' })).body.suggestedPrice).toBe(2500);
        expect((await run({ note: 'poco uso' })).body.suggestedPrice).toBe(3200);
    });
    it('reports a failure to older versions as one', async () => {
        answers.name = () => ({});
        expect((await run({})).code).toBe(500);
    });
});
