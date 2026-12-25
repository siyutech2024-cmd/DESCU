process.env.SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = 'test-key';

import { resetDb } from './helpers/fakeSupabase';
import { closeWholesale } from './helpers/wholesaleDb';

jest.mock('../db/supabase', () => ({ supabase: jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));
const told: string[][] = [];
jest.mock('@vercel/functions', () => ({ waitUntil: (p: Promise<unknown>) => { void p; } }));

import { announce, announceChanged, listingPages, wholesalePages } from '../services/indexing';
import { glanceAt } from '../services/wholesaleCatalogue';

jest.setTimeout(60_000);
afterAll(closeWholesale);

const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const row = (n: number, over = {}) => ({ id: `id-${n}`, code: `M-000${n}`, title_es: `Globo ${n}`, title_zh: '', note_zh: 'secreto', tiers: [{ min: 12, price: 9 }], shops: [], images: [], in_stock: true, status: 'active', created_at: at(500 - n), updated_at: at(300), ...over });

describe('telling search engines', () => {
    const env = process.env.VERCEL_ENV, realFetch = globalThis.fetch;
    beforeEach(() => {
        told.length = 0;
        process.env.VERCEL_ENV = 'production';
        globalThis.fetch = (async (_url: string, init: { body: string }) => { told.push(JSON.parse(init.body).urlList); return { ok: true, status: 202 }; }) as never;
        jest.spyOn(console, 'log').mockImplementation(() => undefined);
    });
    afterEach(() => { process.env.VERCEL_ENV = env; globalThis.fetch = realFetch; jest.restoreAllMocks(); });

    it('a change shows on the product, its group, its category and the front of wholesale', () => {
        expect(wholesalePages([{ code: 'M-0001', group: 'globos', category: 'fiesta' }, { code: 'M-0002', group: 'globos', category: 'fiesta' }])).toEqual(['/mayoreo/M-0001', '/mayoreo/M-0002', '/mayoreo/c/globos', '/mayoreo/c/fiesta', '/mayoreo']);
        expect(wholesalePages([])).toEqual([]);
        expect(listingPages({ id: 'p1', category: 'electronics' })).toEqual(['/product/p1', '/buy/electronics/in/mexico', '/']);
    });
    it('only the real site tells anybody', async () => {
        expect(await announce(['/mayoreo', '/mayoreo'])).toBe(1);
        expect(told).toEqual([['https://descu.ai/mayoreo']]);
        process.env.VERCEL_ENV = 'preview';
        expect(await announce(['/mayoreo'])).toBe(0);
        expect(told).toHaveLength(1);
    });
    it('every hour: what went live, what left and what changed in wholesale, but not what was only looked at', async () => {
        const listing = (id: string, over = {}) => ({ id, category: 'Books', status: 'active', deleted_at: null, listed_at: at(5000), updated_at: at(5000), ...over });
        resetDb({
            products: [listing('new', { listed_at: at(10) }), listing('looked-at', { updated_at: at(5) }), listing('sold', { status: 'sold', updated_at: at(20) }), listing('old'), listing('waiting', { status: 'pending_review', updated_at: at(3) })],
            wholesale_products: [row(1, { updated_at: at(15) }), row(2)],
        });
        await announceChanged(70);
        const pages = told.flat().map(u => u.replace('https://descu.ai', ''));
        expect(pages.filter(p => p.startsWith('/product/')).sort()).toEqual(['/product/new', '/product/sold']);
        expect(pages).toContain('/mayoreo/M-0001');
        expect(pages).not.toContain('/mayoreo/M-0002');
        expect(pages).toContain('/mayoreo/c/globos');
    });
});

describe('a product as crawlers get it', () => {
    const codes = (found: Awaited<ReturnType<typeof glanceAt>>) => found!.similar.map(p => p.code);
    const many = (n: number, title: (i: number) => string, from = 0) => Array.from({ length: n }, (_, i) => row(1, { id: `g-${from + i}`, code: `M-${String(from + i + 1).padStart(4, '0')}`, title_es: title(i), in_stock: i !== 5 }));
    it('comes with what stands next to it in its group, in stock, on both sides at the end', async () => {
        resetDb({ wholesale_products: [...many(20, i => (i % 2 ? `Globo ${i}` : `Libreta ${i}`))] });
        const middle = await glanceAt('m-0004', 4);
        expect(middle!.product.code).toBe('M-0004');
        expect(middle!.sizes).toHaveLength(1);
        expect(codes(middle)).toEqual(['M-0008', 'M-0010', 'M-0012', 'M-0014']); // M-0006 is sold out, the odd ones are no balloons
        expect(codes(await glanceAt('M-0018', 4))).toEqual(['M-0020', 'M-0016', 'M-0014', 'M-0012']);
        expect(await glanceAt('M-9999')).toBeNull();
    });
    it('has all its sizes, however far apart their numbers are', async () => {
        const bag = (n: number, size: string) => row(1, { id: `b-${n}`, code: `M-${String(n).padStart(4, '0')}`, title_es: `Bolsa de regalo ${size} · Unicornios · ${size === 'chica' ? '18 × 23 × 10' : '30 × 42 × 12'} cm` });
        resetDb({ wholesale_products: [bag(1, 'chica'), ...many(8, i => `Bolsa de regalo ${i}`, 1), bag(4000, 'grande')] });
        expect((await glanceAt('M-0001'))!.sizes.map(p => p.code)).toEqual(['M-0001', 'M-4000']);
    });
});
