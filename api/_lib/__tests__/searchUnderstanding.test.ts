process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));

import { cleanUnderstanding } from '../services/searchUnderstanding';
import { describeCandidate, readPick } from '../services/searchPick';
import { callerAddress, withinLimit, withTimeout } from '../lib/limits';
import { ListProductsQuerySchema } from '../schemas/products';

describe('what somebody means', () => {
    it('keeps the thing, its other names and what else matters', () => {
        expect(cleanUnderstanding({ kind: 'buy', q: ' 自行车。', words: ['bicicleta', 'Bici', 'bici', 'bike', 7, '<b>'], near: ['casco'], wish: '好看的', max_price: null, sort: null }))
            .toEqual({ kind: 'buy', q: '自行车', words: ['bicicleta', 'Bici', 'bike'], near: ['casco'], wish: '好看的' });
    });
    it('reads amounts written as text, orders a range and drops nonsense', () => {
        expect(cleanUnderstanding({ q: 'mesa', words: ['mesa'], min_price: '900', max_price: 500, km: -3, sort: 'best', delivery: 'drone', kind: 'steal' }))
            .toEqual({ kind: 'buy', q: 'mesa', words: ['mesa'], near: [], wish: '', min_price: 500, max_price: 900 });
    });
    it('reads the compact form the assistant answers in', () => {
        expect(cleanUnderstanding({ q: 'cuna', words: 'cuna|moisés| corral bebé |cuna|', near: 'cambiador|carriola', wish: 'para bebé', max_price: 800, km: 5, sort: 'price_asc' }))
            .toEqual({ kind: 'buy', q: 'cuna', words: ['cuna', 'moisés', 'corral bebé'], near: ['cambiador', 'carriola'], wish: 'para bebé', max_price: 800, radius_km: 5, sort: 'price_asc' });
    });
    it('does not say the end of the thing again in what matters', () => {
        const wish = (q: string, more: string) => cleanUnderstanding({ q, words: 'x', wish: more })!.wish;
        expect(wish('correa para perro', 'para perro que jala mucho')).toBe('que jala mucho');
        expect(wish('Regalo', 'regalo para niña de 8 años')).toBe('para niña de 8 años');
        expect(wish('funda para celular', 'para celular')).toBe('');
        expect([wish('cuna', 'para bebé'), wish('小冰箱', '便宜，送货到家')]).toEqual(['para bebé', '便宜，送货到家']);
    });
    it('accepts a condition without a thing, but not an empty answer', () => {
        expect(cleanUnderstanding({ q: '', words: ['x'], sort: 'price_asc' })).toEqual({ kind: 'buy', q: '', words: [], near: [], wish: '', sort: 'price_asc' });
        expect(cleanUnderstanding({ q: '', words: [] })).toBeNull();
        expect(cleanUnderstanding('nope')).toBeNull();
        expect(cleanUnderstanding({ kind: 'sell', q: '' })).toMatchObject({ kind: 'sell' });
    });
});

describe('which listing to open first', () => {
    const ids = ['a', 'b', 'c'];
    it('leads with the best one and leaves out what does not belong', () => {
        expect(readPick({ best: 2, not: [3, 9], why: ' Es  la única. ' }, ids)).toEqual({ fits: ['b', 'a'], best: 'b', why: 'Es la única.' });
        expect(readPick({ best: '1', not: 'x', why: 'Ok' }, ids)).toEqual({ fits: ['a', 'b', 'c'], best: 'a', why: 'Ok' });
        expect(readPick({ best: 3, fits: [3, 1, 1, 8], why: 'Ok' }, ids)).toEqual({ fits: ['c', 'a'], best: 'c', why: 'Ok' });
    });
    it('never recommends without a reason or outside the list', () => {
        expect(readPick({ best: 2, not: [], why: '' }, ids)).toEqual({ fits: ['b', 'a', 'c'], best: null, why: '' });
        expect(readPick({ best: 7, not: [], why: 'x' }, ids)).toEqual({ fits: [], best: null, why: '' });
        expect(readPick(null, ids)).toEqual({ fits: [], best: null, why: '' });
    });
    it('describes a listing with facts only', () => {
        const line = describeCandidate({
            id: 'a', title: 'Bici', title_es: 'Bicicleta', title_en: 'Bike', title_zh: null, description: 'Roja,\n casi nueva', price: 900, currency: 'MXN', condition: 'used',
            delivery_type: 'both', city: 'CDMX', town: null, created_at: '2026-06-01T00:00:00Z', images: [],
        }, 2, Date.parse('2026-12-01T00:00:00Z'));
        expect(line).toBe('2. Bicicleta / Bike | 900 MXN | used | CDMX | can ship | listed 6 months ago | Roja, casi nueva');
    });
});

describe('limits and requests', () => {
    it('lets a person through and slows a bot down', () => {
        for (let i = 0; i < 3; i++) expect(withinLimit('t', 3, 1000, 10 + i)).toBe(true);
        expect(withinLimit('t', 3, 1000, 20)).toBe(false);
        expect(withinLimit('t', 3, 1000, 1100)).toBe(true);
        expect(callerAddress({ headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' }, socket: {} } as any)).toBe('1.2.3.4');
    });
    it('gives up on a slow answer', async () => {
        await expect(withTimeout(new Promise(() => undefined), 10, 'AI')).rejects.toThrow('longer than 10 ms');
        await expect(withTimeout(Promise.resolve(1), 1000, 'AI')).resolves.toBe(1);
    });
    it('takes other words for the same thing', () => {
        expect(ListProductsQuerySchema.parse({ q: '自行车', any: 'bicicleta| bici ||bike' }).any).toEqual(['bicicleta', 'bici', 'bike']);
        expect(ListProductsQuerySchema.parse({}).any).toBeUndefined();
    });
});
