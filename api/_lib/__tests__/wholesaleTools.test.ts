process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import { db, resetDb } from './helpers/fakeSupabase';
import { wholesaleGoods } from './helpers/wholesaleGoods';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));

import { buildOrder } from '../domain/wholesaleOrder';
import { handleMcpMessage } from '../routes/agents';
import { MIN_PRODUCTS, assortmentOutput, compareOutput, searchOutput } from '../services/wholesaleTools';

const NAMES = ['search_wholesale', 'compare_wholesale', 'suggest_assortment'];
const rpc = async (method: string, params: object = {}): Promise<any> => handleMcpMessage({ jsonrpc: '2.0', id: 1, method, params }, true);
const names = async () => (await rpc('tools/list')).result.tools.map((t: any) => t.name);
const call = async (name: string, args: object) => (await rpc('tools/call', { name, arguments: args })).result;

beforeEach(() => {
    process.env.MCP_WHOLESALE = 'on';
    resetDb({ wholesale_products: wholesaleGoods() });
});
afterAll(() => { delete process.env.MCP_WHOLESALE; });

describe('when the wholesale tools exist', () => {
    test('off by default: not listed and not callable', async () => {
        for (const value of [undefined, '', 'off', 'true']) {
            if (value === undefined) delete process.env.MCP_WHOLESALE; else process.env.MCP_WHOLESALE = value;
            expect(await names()).toEqual(['search_listings', 'get_listing']);
            for (const name of NAMES) expect((await rpc('tools/call', { name, arguments: {} })).error).toMatchObject({ code: -32602, message: 'Unknown tool' });
        }
    });
    test('on, but listed only while enough products are in stock', async () => {
        expect(db.wholesale_products.filter((p: any) => p.in_stock)).toHaveLength(MIN_PRODUCTS + 1);
        expect(await names()).toEqual(['search_listings', 'get_listing', ...NAMES]);
        db.wholesale_products.slice(0, 2).forEach((p: any) => { p.in_stock = false; });
        expect(await names()).toEqual(['search_listings', 'get_listing']);
        resetDb({ wholesale_products: [] });
        expect(await names()).toEqual(['search_listings', 'get_listing']);
    });
    test('every tool is read-only, strict and says what it returns', async () => {
        for (const t of (await rpc('tools/list')).result.tools) {
            expect(t.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true });
            expect(t.inputSchema).toMatchObject({ type: 'object', additionalProperties: false });
            expect(t.outputSchema).toMatchObject({ type: 'object', additionalProperties: false });
            expect(t.description).toMatch(/Read-only|Excludes seller contact/);
        }
    });
});

describe('search_wholesale', () => {
    const find = async (args: object) => searchOutput.parse((await call('search_wholesale', args)).structuredContent);
    test('quotes the quantity that can really be ordered', async () => {
        const r = await find({ q: 'cables usb', quantity: 90 });
        expect(r).toMatchObject({ currency: 'MXN', requested_quantity: 90, total_matches: 2 });
        expect(r.results.map(p => [p.code, p.quote.quantity, p.quote.unit_price, p.quote.total])).toEqual([['M-0003', 100, 11, 1100], ['M-0004', 100, 15.5, 1550]]);
        expect(r.results[0].url).toBe('https://descu.ai/mayoreo?producto=M-0003');
    });
    test('without a quantity it quotes the minimum order and the next price', async () => {
        const [p] = (await find({ q: 'libreta' })).results;
        expect(p.quote).toEqual({ quantity: 24, unit_price: 18, total: 432, next_tier: { min_quantity: 96, unit_price: 15 } });
        expect(p.price_tiers).toEqual([{ min_quantity: 24, unit_price: 18 }, { min_quantity: 96, unit_price: 15 }]);
    });
    test('filters by category, shop, price, code; never shows what is out of stock', async () => {
        expect((await find({ category: 'papeleria', max_unit_price: 24, limit: 10 })).results.map(p => p.code)).toEqual(['M-0001', 'M-0007']);
        expect((await find({ shop_type: 'ferreteria', limit: 10 })).results.map(p => p.code)).toEqual(['M-0012', 'M-0011', 'M-0010', 'M-0005']);
        expect((await find({ q: 'm-0009' })).results.map(p => p.code)).toEqual(['M-0009']);
        expect(await find({ q: 'luces' })).toMatchObject({ total_matches: 0, results: [] });
    });
    test('nothing internal comes out', async () => {
        const text = JSON.stringify(await call('search_wholesale', { limit: 10 }));
        expect(text).not.toMatch(/floor_price|note_zh|proveedor|created_|5545854886|whats/i);
    });
    test('leaves out goods OpenAI does not allow and contact details in texts', async () => {
        Object.assign(db.wholesale_products[0], { title_es: 'Navaja de bolsillo' });
        Object.assign(db.wholesale_products[1], { description_es: 'Pide al 55 1234 5678' });
        const all = await find({ limit: 10 });
        expect(all.total_matches).toBe(10);
        expect(all.results.find(p => p.code === 'M-0002')?.description).toBeNull();
    });
    test.each([{ q: 'x' }, { q: 'llama al 5512345678' }, { quantity: 0 }, { category: 'armas' }, { shop: 'x' }, { limit: 50 }])('refuses %j', async args => {
        expect((await call('search_wholesale', args)).isError).toBe(true);
    });
});

describe('compare_wholesale', () => {
    test('same quantity for all, cheapest named, unknown codes listed', async () => {
        const r = compareOutput.parse((await call('compare_wholesale', { codes: ['m-0003', 'M-0004', 'M-0004', 'M-9999'], quantity: 40 })).structuredContent);
        expect(r.products.map(p => [p.code, p.quote.quantity, p.quote.total])).toEqual([['M-0003', 40, 560], ['M-0004', 40, 760]]);
        expect(r).toMatchObject({ requested_quantity: 40, lowest_unit_price: 'M-0003', lowest_total: 'M-0003', not_found: ['M-9999'] });
    });
    test('without a quantity each one is quoted at its own minimum', async () => {
        const r = compareOutput.parse((await call('compare_wholesale', { codes: ['M-0012', 'M-0005'] })).structuredContent);
        expect(r).toMatchObject({ requested_quantity: null, lowest_unit_price: 'M-0012', lowest_total: 'M-0012' });
        expect(r.products.map(p => p.quote.total)).toEqual([300, 570]);
    });
    test.each([{ codes: ['M-0001'] }, { codes: ['M-0001', 'm-0001'] }, { codes: ['M-8888', 'M-9999'] }, { codes: ['abc', 'def'] }])('refuses %j', async args => {
        expect((await call('compare_wholesale', args)).isError).toBe(true);
    });
});

describe('suggest_assortment', () => {
    const suggest = async (args: object) => assortmentOutput.parse((await call('suggest_assortment', args)).structuredContent);
    test('is the proposal the web page makes, inside the budget and at valid quantities', async () => {
        const goods = wholesaleGoods();
        const r = await suggest({ shop_type: 'papeleria', budget_mxn: 5000 });
        const page = buildOrder(goods, 'papeleria', 5000);
        expect(Object.fromEntries(r.lines.map(l => [goods.find(p => p.code === l.code)!.id, l.quantity]))).toEqual(page);
        expect(r).toMatchObject({ currency: 'MXN', matched_shop: true, shipping_included: false, smallest_order: null, order_url: 'https://descu.ai/mayoreo?tienda=papeleria&monto=5000' });
        expect(r.total).toBeLessThanOrEqual(5000);
        expect(r.total + r.remaining).toBe(5000);
        expect(r.lines.length).toBe(8);
        expect(Math.round(r.lines.reduce((sum, l) => sum + l.line_total, 0) * 100) / 100).toBe(r.total);
        for (const l of r.lines) {
            const p = goods.find(g => g.code === l.code)!;
            expect((l.quantity - p.tiers[0].min) % p.step).toBe(0);
            expect(p.in_stock).toBe(true);
        }
    });
    test('a budget below every minimum names the smallest order', async () => {
        expect(await suggest({ shop_type: 'ferreteria', budget_mxn: 100 })).toMatchObject({ lines: [], total: 0, remaining: 100, smallest_order: { code: 'M-0012', quantity: 50, line_total: 300 } });
    });
    test('says when nothing is marked for that shop', async () => {
        db.wholesale_products = db.wholesale_products.filter((p: any) => p.shops.length > 0 && !p.shops.includes('ferreteria'));
        expect(await suggest({ shop_type: 'ferreteria', budget_mxn: 3000 })).toMatchObject({ matched_shop: false });
    });
    test.each([{ shop_type: 'papeleria' }, { shop_type: 'farmacia', budget_mxn: 500 }, { shop_type: 'papeleria', budget_mxn: 50 }])('refuses %j', async args => {
        expect((await call('suggest_assortment', args)).isError).toBe(true);
    });
    test('an empty catalog is said, not invented', async () => {
        resetDb({ wholesale_products: [] });
        expect(await call('suggest_assortment', { shop_type: 'papeleria', budget_mxn: 5000 })).toMatchObject({ isError: true });
    });
});
