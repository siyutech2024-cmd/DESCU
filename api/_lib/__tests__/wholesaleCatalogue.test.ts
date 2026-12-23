process.env.SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = 'test-key';

import { calls, db, resetDb } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));
const told: string[][] = [];
jest.mock('@vercel/functions', () => ({ waitUntil: (p: Promise<unknown>) => { void p; } }));

import { announce, announceChanged, listingPages, wholesalePages } from '../services/indexing';
import { forgetCatalogue, readAll } from '../services/wholesaleCatalogue';

const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const row = (n: number, over = {}) => ({ id: `id-${n}`, code: `M-000${n}`, title_es: `Globo ${n}`, title_zh: '', note_zh: 'secreto', tiers: [{ min: 12, price: 9 }], shops: [], images: [], in_stock: true, status: 'active', created_at: at(500 - n), updated_at: at(300), ...over });

describe('the catalogue kept in memory', () => {
    const memory = process.env.WHOLESALE_MEMORY_MS;
    beforeEach(() => { process.env.WHOLESALE_MEMORY_MS = '20000'; forgetCatalogue(); resetDb({ wholesale_products: [row(1), row(2), row(3, { status: 'hidden' })] }); });
    afterEach(() => { process.env.WHOLESALE_MEMORY_MS = memory; forgetCatalogue(); });
    const codes = async (ask = {}) => (await readAll(ask)).products.map(p => p.code);

    it('answers from memory, newest first, without what is hidden or internal', async () => {
        expect(await codes()).toEqual(['M-0002', 'M-0001']);
        const asked = calls.length;
        expect(await codes()).toEqual(['M-0002', 'M-0001']);
        expect(calls.length).toBe(asked);
        const { rows, products, byCode } = await readAll();
        expect(rows).toHaveLength(3);
        expect(JSON.stringify(products)).not.toContain('secreto');
        expect(byCode.get('M-0001')!.title_es).toBe('Globo 1');
    });
    it('the back office sees a change at once, and everything else stays the same object', async () => {
        const [, untouched] = (await readAll()).products;
        Object.assign(db.wholesale_products[1], { title_es: 'Globo nuevo', updated_at: at(0) });
        expect((await readAll()).products[0].title_es).toBe('Globo 2');
        const now = await readAll({ now: true });
        expect(now.products[0].title_es).toBe('Globo nuevo');
        expect(now.products[1]).toBe(untouched);
    });
    it('notices new and deleted products', async () => {
        await readAll();
        db.wholesale_products.push(row(4, { updated_at: at(0) }));
        expect(await codes({ now: true })).toEqual(['M-0004', 'M-0002', 'M-0001']);
        db.wholesale_products.splice(0, 1);
        expect(await codes({ now: true })).toEqual(['M-0004', 'M-0002']);
    });
    it('many at the same time ask the database once', async () => {
        await Promise.all(Array.from({ length: 20 }, () => readAll()));
        expect(calls.filter(c => c.table === 'wholesale_products').length).toBeLessThanOrEqual(2);
    });
});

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
