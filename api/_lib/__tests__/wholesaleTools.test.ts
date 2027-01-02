process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import { db, resetDb } from './helpers/fakeSupabase';
import { closeWholesale, script, sql } from './helpers/wholesaleDb';
import { wholesaleGoods } from './helpers/wholesaleGoods';

jest.mock('../db/supabase', () => ({ supabase: jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fitForAssistants } from '../domain/assistantGoods';
import { buildOrder, orderFromList, readList } from '../domain/wholesaleOrder';
import { handleMcpMessage } from '../routes/agents';
import { assortmentOutput, compareOutput, listOutput, searchOutput } from '../services/wholesaleTools';
import { lookAt } from '../services/wholesaleCatalogue';

jest.setTimeout(60_000);
afterAll(closeWholesale);

const NAMES = ['search_wholesale', 'compare_wholesale', 'suggest_assortment', 'price_wholesale_list'];
const rpc = async (method: string, params: object = {}): Promise<any> => handleMcpMessage({ jsonrpc: '2.0', id: 1, method, params }, true);
const names = async () => (await rpc('tools/list')).result.tools.map((t: any) => t.name);
const call = async (name: string, args: object) => (await rpc('tools/call', { name, arguments: args })).result;

beforeEach(() => {
    delete process.env.MCP_WHOLESALE;
    resetDb({ wholesale_products: wholesaleGoods() });
});
afterAll(() => { delete process.env.MCP_WHOLESALE; });

describe('when the wholesale tools exist', () => {
    const says = async () => (await rpc('initialize')).result.instructions;
    test('listed as soon as there are products, also while some of them are sold out', async () => {
        expect(await names()).toEqual(['search_listings', 'get_listing', ...NAMES]);
        expect(await says()).toContain('list_url');
        db.wholesale_products.forEach((p: any) => { p.in_stock = false; });
        expect(await names()).toEqual(['search_listings', 'get_listing', ...NAMES]);
    });
    test('an empty catalogue announces nothing', async () => {
        resetDb({ wholesale_products: [] });
        expect(await names()).toEqual(['search_listings', 'get_listing']);
        expect(await says()).not.toMatch(/wholesale/i);
    });
    test('can be taken away without touching the products', async () => {
        process.env.MCP_WHOLESALE = 'off';
        expect(await names()).toEqual(['search_listings', 'get_listing']);
        for (const name of NAMES) expect((await rpc('tools/call', { name, arguments: {} })).error).toMatchObject({ code: -32602, message: 'Unknown tool' });
    });
    test('assistants other than ChatGPT have them too (/api/mcp, as llms.txt says)', async () => {
        const ask = async (method: string, params: object = {}): Promise<any> => handleMcpMessage({ jsonrpc: '2.0', id: 1, method, params });
        expect((await ask('tools/list')).result.tools.map((t: any) => t.name)).toEqual(['search_listings', 'get_listing', ...NAMES]);
        expect((await ask('initialize')).result.instructions).toContain('wholesale tools');
        expect((await ask('tools/call', { name: 'search_wholesale', arguments: { q: 'cable usb', limit: 1 } })).result.structuredContent.results).toHaveLength(1);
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
        expect(r.results[0].url).toBe('https://descu.ai/mayoreo/M-0003');
    });
    test('without a quantity it quotes the minimum order and the next price', async () => {
        const [p] = (await find({ q: 'libreta' })).results;
        expect(p.quote).toEqual({ quantity: 24, unit_price: 18, total: 432, next_tier: { min_quantity: 96, unit_price: 15 } });
        expect(p.price_tiers).toEqual([{ min_quantity: 24, unit_price: 18 }, { min_quantity: 96, unit_price: 15 }]);
    });
    test('filters by category, shop, price, code; never shows what is out of stock', async () => {
        expect((await find({ category: 'papeleria', max_unit_price: 24, sort: 'cheapest', limit: 10 })).results.map(p => p.code)).toEqual(['M-0001', 'M-0007']);
        expect((await find({ shop_type: 'ferreteria', sort: 'cheapest', limit: 10 })).results.map(p => p.code)).toEqual(['M-0011', 'M-0010', 'M-0005']);
        expect((await find({ q: 'm-0009' })).results.map(p => p.code)).toEqual(['M-0009']);
        expect(await find({ q: 'estrellas' })).toMatchObject({ total_matches: 0, results: [] });
        // What the name does not say its category may.
        expect((await find({ q: 'luces' })).results.map(p => p.code)).toEqual(['M-0011']);
    });
    test('leads through the catalogue: categories, their groups, page after page', async () => {
        const all = await find({ limit: 4 });
        expect(all).toMatchObject({ total_matches: 11, page: 1, pages: 3, exact: true });
        expect(all.narrow.find(c => c.id === 'papeleria')).toEqual({ id: 'papeleria', name: 'Stationery', styles: 3 });
        const inside = await find({ category: 'papeleria', limit: 10 });
        expect(inside.narrow.map(g => g.id)).toEqual(['cuadernos', 'plumas-y-colores', 'utiles']);
        expect(inside.results.map(p => p.category_name)).toContain('Stationery > Notebooks');
        const seen = [all, await find({ limit: 4, page: 2 }), await find({ limit: 4, page: 3 })].flatMap(r => r.results.map(p => p.code));
        expect(new Set(seen).size).toBe(11);
        expect((await find({ limit: 4, page: 4 })).results).toEqual([]);
        // A category that does not exist: the answer says which ones do.
        expect((await call('search_wholesale', { category: 'armas' })).content[0].text).toContain('papeleria (Stationery)');
    });
    test('one style in several sizes is one result with the others beside it', async () => {
        const [bag] = db.wholesale_products.filter(p => p.code === 'M-0012');
        db.wholesale_products.push(...['chica · Globos · 18 × 23 × 10 cm', 'grande · Globos · 30 × 42 × 12 cm'].map((t, i) => ({ ...bag, id: `cccccccc-0000-4000-8000-00000000000${i}`, code: `M-002${i}`, title_es: `Bolsa de regalo ${t}`, tiers: [{ min: 12, price: 9 + 6 * i }], step: 12 })));
        const r = await find({ q: 'bolsa globos' });
        expect(r.results.map(p => [p.code, p.other_sizes])).toEqual([['M-0020', [{ code: 'M-0021', size: '30 × 42 × 12 cm', min_quantity: 12, unit_price: 15 }]]]);
    });
    test('says when nothing has all the words', async () => {
        expect(await find({ q: 'cable usb morado' })).toMatchObject({ exact: false, total_matches: 2 });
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
    test('leaves out other people\'s brands and characters, here and by code; the page keeps them', async () => {
        Object.assign(db.wholesale_products[0], { title_es: 'Libreta Hello Kitty' });
        Object.assign(db.wholesale_products[2], { title_zh: '加菲猫数据线' });
        expect((await find({ limit: 10 })).total_matches).toBe(9);
        expect((await find({ q: 'hello kitty' })).results.map(p => p.code)).not.toContain('M-0001');
        const r = compareOutput.parse((await call('compare_wholesale', { codes: ['M-0001', 'M-0004', 'M-0005'] })).structuredContent);
        expect(r.not_found).toEqual(['M-0001']);
        expect((await lookAt({ q: 'hello kitty' })).cards.flat().map(p => p.code)).toContain('M-0001');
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
        expect(r).toMatchObject({ currency: 'MXN', matched_shop: true, shipping_included: false, smallest_order: null });
        // The link opens this very order.
        const link = new URL(r.list_url!);
        expect(link.origin + link.pathname + '?tienda=' + link.searchParams.get('tienda')).toBe('https://descu.ai/mayoreo?tienda=papeleria');
        expect(orderFromList(goods, readList(link.searchParams.get('lista')))).toEqual({ order: page, missing: [] });
        expect(r.total).toBeLessThanOrEqual(5000);
        expect(r.total + r.remaining).toBe(5000);
        expect(r.lines.length).toBe(9); // everything in stock that suits the shop
        expect(r.shipping_from).toBe(300);
        expect(Math.round(r.lines.reduce((sum, l) => sum + l.line_total, 0) * 100) / 100).toBe(r.total);
        for (const l of r.lines) {
            const p = goods.find(g => g.code === l.code)!;
            expect((l.quantity - p.tiers[0].min) % p.step).toBe(0);
            expect(p.in_stock).toBe(true);
        }
    });
    test('a budget below every minimum names the smallest order', async () => {
        expect(await suggest({ shop_type: 'ferreteria', budget_mxn: 100 })).toMatchObject({ lines: [], total: 0, remaining: 100, list_url: null, smallest_order: { code: 'M-0010', quantity: 6, line_total: 348 } });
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

describe('price_wholesale_list', () => {
    const price = async (args: object) => listOutput.parse((await call('price_wholesale_list', args)).structuredContent);
    test('prices what was chosen and gives a link to exactly that', async () => {
        const r = await price({ shop_type: 'papeleria', items: [{ code: 'm-0003', quantity: 100 }, { code: 'M-0001', quantity: 30 }] });
        expect(r.lines.map(l => [l.code, l.quantity, l.unit_price, l.line_total])).toEqual([['M-0003', 100, 11, 1100], ['M-0001', 36, 18, 648]]);
        expect(r).toMatchObject({ currency: 'MXN', total: 1748, raised: [{ code: 'M-0001', asked: 30, quantity: 36 }], not_available: [], shipping_included: false });
        expect(r.list_url).toBe('https://descu.ai/mayoreo?tienda=papeleria&lista=M-0003.100_M-0001.36');
    });
    test('the page shows the same total for that link', async () => {
        const goods = wholesaleGoods();
        const r = await price({ items: [{ code: 'M-0012', quantity: 50 }, { code: 'M-0007', quantity: 1 }] });
        expect(r.list_url).toMatch(/^https:\/\/descu\.ai\/mayoreo\?lista=/);
        const { order } = orderFromList(goods, readList(new URL(r.list_url).searchParams.get('lista')));
        expect(Object.keys(order)).toHaveLength(2);
        expect(r.lines.map(l => [goods.find(p => p.code === l.code)!.id, l.quantity])).toEqual(expect.arrayContaining(Object.entries(order)));
    });
    test('names what cannot be ordered, and adds up a product named twice', async () => {
        const out = wholesaleGoods().find(p => !p.in_stock)!.code;
        const r = await price({ items: [{ code: 'M-0003', quantity: 20 }, { code: 'M-0003', quantity: 20 }, { code: out, quantity: 50 }, { code: 'M-9999', quantity: 1 }] });
        expect(r.lines.map(l => [l.code, l.quantity])).toEqual([['M-0003', 40]]);
        expect(r.not_available.sort()).toEqual([out, 'M-9999'].sort());
        expect(r.raised).toEqual([]);
    });
    test('nothing is stored, nobody is contacted, no phone comes out', async () => {
        const before = JSON.stringify(db);
        const text = JSON.stringify(await call('price_wholesale_list', { items: [{ code: 'M-0003', quantity: 40 }] }));
        expect(JSON.stringify(db)).toBe(before);
        expect(text).not.toMatch(/floor_price|note_zh|whats|wa\.me|5545854886/i);
    });
    test.each([{ items: [] }, { items: [{ code: 'M-0003' }] }, { items: [{ code: 'x', quantity: 1 }] }, { items: [{ code: 'M-9999', quantity: 5 }] }, { items: [{ code: 'M-0003', quantity: 0 }] }, { items: Array.from({ length: 41 }, (_, i) => ({ code: `M-${i + 1}`, quantity: 1 })) }, { items: [{ code: 'M-0003', quantity: 40 }], phone: '5512345678' }])('refuses %j', async args => {
        expect((await call('price_wholesale_list', args)).isError).toBe(true);
    });
});

describe('assistantGoods', () => {
    const OUT = ['Perfume dior', 'Peluche Garfield 27 cm', 'Vaso 20 oz|新款黑色YETI杯子', 'Perfume Azzaro 100 ml', 'Cartas|世界杯足球球星卡牌', 'Peluche Kuromi', 'Muñeco|1:1高仿', 'Dildo 25 cm', 'Globo metálico Intensamente', 'Peluche Capitán América', 'Reloj Casio'];
    const IN = ['Ciruela pasa|溜溜梅西梅 60g', 'Lámpara solar|仿真太阳能监控灯', 'Conector F para televisión', 'Bolsa de regalo 18 × 23 × 10 cm', 'Mochila escolar', 'Funda para iPhone 15', 'Peluche capibara', 'Cuchillo de cocina', 'Perfume árabe Lattafa Yara'];
    const named = (n: string) => ({ title_es: n.split('|')[0], title_zh: n.split('|')[1] ?? '' });
    test('the name decides, or the number of a picture somebody looked at', () => {
        expect(OUT.filter(n => fitForAssistants(named(n)))).toEqual([]);
        expect(IN.filter(n => !fitForAssistants(named(n)))).toEqual([]);
        expect([fitForAssistants({ code: 'M-0136', title_es: 'Bolsa de regalo' }), fitForAssistants({ code: 'M-0137', title_es: 'Bolsa de regalo' })]).toEqual([false, true]);
    });
    test('the migration says the same of what is there already, and changes nothing else', async () => {
        const all = [...OUT, ...IN], [model] = db.wholesale_products;
        db.wholesale_products = [...all.map((n, i) => ({ ...model, id: `dddddddd-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`, code: `M-9${String(i).padStart(3, '0')}`, ...named(n) })), { ...model, id: 'dddddddd-0000-4000-8000-000000000099', code: 'M-0136', title_es: 'Bolsa de regalo', title_zh: '' }];
        await sql('update wholesale_products set plugin_ok = true');
        const rest = 'select to_jsonb(w) - \'plugin_ok\' as w from wholesale_products w order by id', before = await sql(rest);
        await script(readFileSync(join(__dirname, '../../../database/migrations/2027-01-02_assistant_goods.sql'), 'utf8'));
        const kept = (await sql('select title_es from wholesale_products where plugin_ok order by id')).map(r => r.title_es);
        expect(kept).toEqual(IN.map(n => named(n).title_es));
        expect(await sql(rest)).toEqual(before);
    });
});
