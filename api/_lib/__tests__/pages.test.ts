process.env.SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = 'test-key';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { db, resetDb } from './helpers/fakeSupabase';
import { closeWholesale, script, sql } from './helpers/wholesaleDb';
import { wholesaleGoods } from './helpers/wholesaleGoods';

jest.mock('@supabase/supabase-js', () => ({ createClient: () => jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));

import llms from '../../llms-full';
import prerender from '../../prerender';
import rss from '../../rss';
import sitemap from '../../sitemap';
import { adminCreatePage, adminDeletePage, adminListPages, adminPreviewPage, adminUpdatePage, listPages, listWanted, readPage } from '../controllers/pageController';
import { adminChangeRequest, adminListRequests, closeRequest, postRequest } from '../controllers/requestController';
import { errorMiddleware } from '../lib/http';
import { collage } from '../services/coverService';
import { collectHotWords, hotWords } from '../services/hotService';
import { matchRequests } from '../services/requestService';

jest.setTimeout(60_000);
afterAll(closeWholesale);

const run = (handler: any, req: any = {}) => new Promise<{ status: number; body: any }>(resolve => {
    const res: any = { headersSent: false, code: 200, set() { return this; }, status(c: number) { this.code = c; return this; }, json(body: any) { resolve({ status: this.code, body: JSON.parse(JSON.stringify(body)) }); return this; } };
    const full = { method: 'POST', path: '/x', originalUrl: '/x', query: {}, params: {}, body: {}, headers: {}, ip: `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, ...req };
    handler(full, res, (err: unknown) => errorMiddleware(err, full, res, () => undefined));
});
/** Calls a function the way Vercel does. */
const ask = async (handler: (req: any, res: any) => unknown, query: Record<string, unknown> = {}) => {
    const out = { status: 200, body: '' as any, headers: {} as Record<string, string> };
    const res: any = { setHeader: (k: string, v: string) => { out.headers[k.toLowerCase()] = v; }, status: (n: number) => { out.status = n; return res; }, send: (b: any) => { out.body = b; return res; } };
    await handler({ query }, res);
    return out;
};
const graph = (html: string): any[] => JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)![1])['@graph'];
const listing = (id: string, over = {}) => ({
    id, title: 'iPhone 13 128 GB', title_es: 'iPhone 13 128 GB', title_en: 'iPhone 13 128 GB', title_zh: '', description: '', price: 5800, currency: 'MXN', country: 'MX', images: [`https://img/${id}.jpg`], category: 'Electronics', status: 'active',
    deleted_at: null, city: 'Puebla', town: null, location_display_name: 'Puebla', condition: 'used', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-20T00:00:00Z', listed_at: '2026-12-20T00:00:00Z', ...over,
});
const guide = (over = {}) => ({ kind: 'guia', slug: 'que-vender-en-febrero', title: 'Qué vender en febrero', description: 'Regalos chicos para el 14.', category: 'papeleria', status: 'published', body: 'Vende **detalles**.\n\n## Papelería\n\n{{mayoreo: papeleria, 3}}\n\n{{cuenta: M-0001, 35}}\n\n{{lista: papeleria, 3000}}\n\n{{mayoreo: naves espaciales}}', faq: [{ q: '¿Cuánto necesito?', a: 'Desde $500.' }], ...over });
const wanted = (over = {}) => ({ kind: 'busco', slug: 'iphone-13-usado', title: 'iPhone 13 usado', description: 'Dilo y te avisamos.', q: 'iPhone 13', words: ['iphone 13'], max_price: 6000, status: 'published', body: 'Revisa la batería.', ...over });
const create = async (over: object) => (await run(adminCreatePage, { body: over })).body.page;

let ids = 0;
const stamped = (rows: any[]) => { rows.push = (...added: any[]) => { for (const r of added) { r.id ??= `dddddddd-0000-4000-8000-${String(++ids).padStart(12, '0')}`; r.created_at ??= new Date().toISOString(); } return Array.prototype.push.apply(rows, added); }; };
beforeEach(() => {
    resetDb({ wholesale_products: wholesaleGoods().map(p => ({ ...p, images: [`https://img/${p.code}.jpg`] })), products: [listing('p-1'), listing('p-2', { title: 'Bicicleta rodada 26', title_es: 'Bicicleta rodada 26' })], site_pages: [], buy_requests: [], buy_request_finds: [], hot_words: [], search_days: [], system_settings: [] });
    stamped(db.site_pages);
    stamped(db.buy_requests);
});

describe('the migration', () => {
    const text = readFileSync(join(__dirname, '../../../database/migrations/2026-12-26_pages_and_requests.sql'), 'utf8');
    beforeAll(async () => {
        resetDb({ wholesale_products: [] });
        await sql('create extension if not exists unaccent with schema extensions');
        const search = readFileSync(join(__dirname, '../../../database/migrations/2026-12-04_search_products.sql'), 'utf8');
        await sql(search.slice(search.indexOf('CREATE OR REPLACE FUNCTION public.descu_fold'), search.indexOf('CREATE OR REPLACE FUNCTION public.search_products')));
        await sql('create schema if not exists auth');
        await sql('create table auth.users (id uuid primary key)');
        await sql('alter table public.products add column currency text');
        await sql('create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid, notification_type text, title text, body text, data jsonb, related_product_id uuid, is_read boolean)');
        await sql('create table public.saved_searches (user_id uuid, q text, paused boolean default false, expires_at timestamptz)');
        // Run twice: the second time changes nothing.
        await script(text);
        await script(text);
    });
    it('is closed to everybody but the server', async () => {
        expect(await sql(`select grantee from information_schema.role_table_grants where table_name in ('site_pages', 'buy_requests', 'buy_request_finds', 'hot_words') and grantee in ('anon', 'authenticated', 'PUBLIC')`)).toEqual([]);
        expect((await sql(`select count(*)::int as n from pg_class where relname in ('site_pages', 'buy_requests', 'buy_request_finds', 'hot_words') and relrowsecurity`))[0].n).toBe(4);
    });
});

describe('pages from the back office', () => {
    it('stand there with the goods of today', async () => {
        await create(guide());
        const { status, body } = await run(readPage, { params: { kind: 'guia', slug: 'que-vender-en-febrero' } });
        expect(status).toBe(200);
        expect(body.parts.map((p: any) => p?.is ?? null)).toEqual(['goods', 'sum', 'stock', null]);
        expect(body.parts[0].goods.map((g: any) => g.category)).toEqual(['papeleria', 'papeleria', 'papeleria']);
        expect(body.parts[1]).toMatchObject({ pieces: 24, cost: 432, price: 35, income: 840, left: 408 });
        expect(body.parts[2].total).toBeLessThanOrEqual(3000);
        expect(JSON.stringify(body)).not.toMatch(/floor_price|note_zh|proveedor/);
    });
    it('do not put brands and characters of others in front', async () => {
        db.wholesale_products.find(p => p.code === 'M-0007')!.title_es = 'Estuche Labubu para lápices';
        await create(guide({ body: '{{mayoreo: papeleria, 3}}' }));
        expect((await run(readPage, { params: { kind: 'guia', slug: 'que-vender-en-febrero' } })).body.parts[0].goods.map((g: any) => g.code).sort()).toEqual(['M-0001', 'M-0008']);
    });
    it('put others of the same kind where a chosen one has sold out', async () => {
        await create(guide({ body: '{{codigos: M-0006 M-0001, papeleria}}\n\n{{codigos: M-0006}}\n\n{{codigos: M-0005 M-0001, termo}}' }));
        const [some, none, all] = (await run(readPage, { params: { kind: 'guia', slug: 'que-vender-en-febrero' } })).body.parts;
        expect(some).toMatchObject({ slug: 'papeleria', q: null });
        expect(some.goods.map((g: any) => g.code)).toEqual(['M-0001', expect.stringMatching(/^M-000[78]$/)]);
        expect(none).toBeNull();
        expect(all).toMatchObject({ slug: null, q: 'termo', goods: [{ code: 'M-0005' }, { code: 'M-0001' }] });
        expect((await ask(prerender, { path: '/guias/que-vender-en-febrero' })).body).toContain('https://descu.ai/mayoreo/c/papeleria');
    });
    it('show a first order put together by hand, with what is left of it today and what it costs to send', async () => {
        await create(guide({ body: '{{surtido: M-0001.24 M-0006.12 M-0008}}\n\n{{surtido: M-0006.12}}\n\n{{lista: papeleria, 3000}}' }));
        const [byHand, soldOut, proposed] = (await run(readPage, { params: { kind: 'guia', slug: 'que-vender-en-febrero' } })).body.parts;
        expect(byHand).toMatchObject({ is: 'stock', products: 2, list: expect.stringMatching(/^M-0001\.24_M-0008\.\d+$/), shipping: 300 });
        expect(byHand).not.toHaveProperty('shop');
        expect(soldOut).toBeNull();
        expect(proposed).toMatchObject({ is: 'stock', shop: 'papeleria', budget: 3000 });
        const { body } = await ask(prerender, { path: '/guias/que-vender-en-febrero' });
        expect(body).toContain(`https://descu.ai/mayoreo?lista=${byHand.list}`);
        expect(body).toContain('https://descu.ai/mayoreo?tienda=papeleria&amp;monto=3000');
    });
    it('are not there before their day, as a draft or at a wrong address', async () => {
        await create(guide({ slug: 'manana', publish_at: new Date(Date.now() + 86_400_000).toISOString() }));
        await create(guide({ slug: 'borrador', status: 'draft' }));
        for (const slug of ['manana', 'borrador', 'nada']) expect((await run(readPage, { params: { kind: 'guia', slug } })).status).toBe(404);
        expect((await run(listPages)).body.pages).toEqual([]);
        expect((await run(adminListPages)).body.pages).toHaveLength(2);
        expect((await ask(prerender, { path: '/guias/manana' })).status).toBe(404);
        expect((await ask(sitemap, { part: 'paginas' })).body).not.toMatch(/manana|borrador|\/guias</);
    });
    it('lead on to others like them, and every one is linked from some', async () => {
        for (let i = 0; i < 16; i++) await create(wanted({ slug: `cosa-${i}`, q: `Cosa${i}`, words: [`cosa${i}`], publish_at: new Date(Date.now() - i * 60_000).toISOString() }));
        await create(wanted());
        await create(wanted({ slug: 'iphone-15-usado', q: 'iPhone 15', words: ['iphone 15'], publish_at: '2026-01-01T00:00:00Z' }));
        const related = async (slug: string) => (await run(readPage, { params: { kind: 'busco', slug } })).body.related.map((p: any) => p.slug) as string[];
        expect((await related('iphone-13-usado'))[0]).toBe('iphone-15-usado');
        const linked = new Set((await Promise.all(Array.from({ length: 16 }, (_, i) => related(`cosa-${i}`)))).flat());
        expect(linked.size).toBe(18);
        expect(await related('cosa-3')).not.toContain('cosa-3');
    });
    it('can be changed and taken away, and need what their kind needs', async () => {
        const page = await create(guide());
        expect((await run(adminUpdatePage, { params: { id: page.id }, body: guide({ title: 'Otra cosa' }) })).body.page.title).toBe('Otra cosa');
        expect((await run(adminCreatePage, { body: guide({ slug: 'Mal Escrito' }) })).status).toBe(400);
        expect((await run(adminCreatePage, { body: wanted({ q: '' }) })).status).toBe(400);
        await run(adminDeletePage, { params: { id: page.id } });
        expect(db.site_pages).toHaveLength(0);
        // The preview keeps nothing.
        expect((await run(adminPreviewPage, { body: guide() })).body.parts).toHaveLength(4);
        expect(db.site_pages).toHaveLength(0);
    });
    it('reach search engines and assistants: page, list, sitemap, feed, llms.txt and the links to them', async () => {
        await create(guide());
        await create(wanted());
        await create({ kind: 'tema', slug: 'papeleria-barata', title: 'Papelería barata', description: 'Lo que más rota.', goods: ['M-0007', 'M-0001', 'M-9999'], category: 'papeleria', status: 'published', body: 'Para escuelas.' });
        const html = (await ask(prerender, { path: '/guias/que-vender-en-febrero' })).body;
        expect(html).toContain('<link rel="canonical" href="https://descu.ai/guias/que-vender-en-febrero" />');
        expect(html).toContain('<title>Qué vender en febrero | DESCU</title>');
        expect(html).not.toContain('hreflang');
        expect(html).toMatch(/og:image" content="https:\/\/descu\.ai\/portada\/guia\/que-vender-en-febrero\.jpg\?v=\d{8}"/);
        expect(html).toContain('te quedan $408 MXN');
        expect(html).not.toContain('{{');
        // Whoever still hesitates is led to ChatGPT with the question of such a shop; who looks for something used is not.
        expect(html).toContain('<a href="https://descu.ai/chatgpt/papeleria" rel="nofollow noopener">Pregúntale a ChatGPT</a> y te arma un pedido con precios y envío.');
        expect((await ask(prerender, { path: '/busco/iphone-13-usado' })).body).not.toContain('/chatgpt');
        expect(graph(html).map(x => x['@type'])).toEqual(expect.arrayContaining(['Article', 'BreadcrumbList', 'ItemList', 'FAQPage']));
        const theme = (await ask(prerender, { path: '/mayoreo/t/papeleria-barata' })).body;
        expect(graph(theme).find(x => x['@type'] === 'ItemList').itemListElement.map((x: any) => x.url)).toEqual(['https://descu.ai/mayoreo/M-0007', 'https://descu.ai/mayoreo/M-0001']);
        expect(theme).toContain('<a href="https://descu.ai/chatgpt" rel="nofollow noopener">');
        expect((await ask(prerender, { path: '/guias' })).body).toContain('https://descu.ai/guias/que-vender-en-febrero');
        const map = (await ask(sitemap, { part: 'paginas' })).body;
        for (const at of ['/guias', '/guias/que-vender-en-febrero', '/busco', '/busco/iphone-13-usado', '/mayoreo/t/papeleria-barata']) expect(map).toContain(`<loc>https://descu.ai${at}</loc>`);
        expect((await ask(rss, { de: 'guias' })).body).toContain('<link>https://descu.ai/busco/iphone-13-usado</link>');
        expect((await ask(llms, { de: 'llms' })).body).toContain('https://descu.ai/guias/que-vender-en-febrero');
        expect((await ask(prerender, { path: '/mayoreo/c/papeleria' })).body).toContain('https://descu.ai/guias/que-vender-en-febrero');
        expect((await ask(prerender, { path: '/mayoreo/M-0001' })).body).toContain('https://descu.ai/guias/que-vender-en-febrero');
        expect((await ask(prerender, { path: '/' })).body).toContain('https://descu.ai/busco/iphone-13-usado');
        expect((await run(listPages, { query: { about: 'papeleria', many: '1' } })).body.pages).toHaveLength(1);
    });
});

describe('requests to buy', () => {
    const post = (over: object = {}) => run(postRequest, { body: { q: 'iPhone 13', page: 'iphone-13-usado', max_price: 5500, city: 'Puebla', contact: '55 1234 5678', ...over } });
    it('need a way to be told, and show neither it nor who asks', async () => {
        await create(wanted());
        const made = await post();
        expect(made).toMatchObject({ status: 201, body: { page: 'iphone-13-usado' } });
        expect(db.buy_requests[0]).toMatchObject({ contact: '525512345678', contact_kind: 'whatsapp', words: ['iphone 13'], user_id: null });
        expect(db.buy_requests[0].secret).not.toBe(made.body.secret);
        for (const answer of [(await run(listWanted)).body, (await run(readPage, { params: { kind: 'busco', slug: 'iphone-13-usado' } })).body]) {
            expect(JSON.stringify(answer)).not.toMatch(/525512345678|contact|secret/);
            expect(answer.wanted).toEqual([expect.objectContaining({ q: 'iPhone 13', max: 5500, city: 'Puebla' })]);
        }
        const html = (await ask(prerender, { path: '/busco/iphone-13-usado' })).body;
        expect(html).toContain('iPhone 13, hasta $5,500 MXN, Puebla');
        expect(html).not.toContain('525512345678');
        expect(graph(html).find(x => x['@type'] === 'Demand').priceSpecification.maxPrice).toBe(5500);
        expect((await post({ contact: '' })).status).toBe(400);
        expect((await post({ contact: 'llámame' })).status).toBe(400);
    });
    it('land on the page about the same thing, or on none', async () => {
        await create(wanted());
        expect((await post({ page: undefined, q: 'IPHONE 13' })).body.page).toBe('iphone-13-usado');
        expect((await post({ page: undefined, q: 'mesa de madera' })).body.page).toBeNull();
        expect(db.buy_requests[1].words).toEqual(['mesa de madera']);
        // A certain one of them stays on their page.
        expect((await post({ q: 'iPhone 13 128 GB, azul' })).body.page).toBe('iphone-13-usado');
        expect(db.buy_requests[2]).toMatchObject({ q: 'iPhone 13 128 GB, azul', words: ['iphone 13 128 gb, azul', 'iphone 13'] });
    });
    it('carry no numbers, links or addresses into what everybody reads', async () => {
        for (const q of ['iPhone 55 1234 5678', 'mira www.x.com', 'a@b.mx', '¿?', 'x'.repeat(81)]) expect((await post({ q })).status).toBe(400);
        expect((await post({ city: 'https://x.mx' })).status).toBe(400);
        expect(db.buy_requests).toHaveLength(0);
    });
    it('are one however often they are sent, and can be taken down with the key of the browser', async () => {
        const first = (await post()).body, second = (await post({ max_price: 5000 })).body;
        expect(db.buy_requests).toHaveLength(1);
        expect(db.buy_requests[0].max_price).toBe(5000);
        expect(second.id).toBe(first.id);
        expect((await run(closeRequest, { params: { id: first.id }, body: { secret: 'other' } })).status).toBe(404);
        expect((await run(closeRequest, { params: { id: first.id } })).status).toBe(401);
        expect((await run(closeRequest, { params: { id: first.id }, body: { secret: second.secret } })).status).toBe(200);
        expect(db.buy_requests[0].status).toBe('closed');
        expect((await run(listWanted)).body.wanted).toEqual([]);
    });
    it('are told of new listings of the thing itself, within the budget, once', async () => {
        const hour = 3_600_000, now = new Date(), ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
        const request = (over: object) => db.buy_requests.push({ q: 'iPhone 13', words: ['iphone 13'], max_price: null, user_id: null, contact: null, status: 'open', checked_at: ago(hour), closed_at: null, expires_at: ago(-hour), ...over });
        request({ id: 'r-member', user_id: 'me', max_price: 6000 });
        request({ id: 'r-guest', contact: '525512345678' });
        request({ id: 'r-alert', user_id: 'other' }); // has an alert for the same: that one tells
        request({ id: 'r-gone', contact: '525512345670', expires_at: ago(31 * 24 * hour) });
        request({ id: 'r-closed', contact: 'a@b.mx', status: 'closed', closed_at: ago(3 * 24 * hour), expires_at: ago(40 * 24 * hour) });
        db.saved_searches = [{ user_id: 'other', q: 'iphone 13', paused: false, expires_at: ago(-hour) }];
        db.notifications = [];
        const fresh = (id: string, over = {}) => listing(id, { seller_id: 'seller', listed_at: ago(5 * 60_000), ...over });
        db.products = [listing('old', { listed_at: ago(2 * hour) }), fresh('blue', { title_es: 'Celular iPhone 13 azul', price: 5500 }), fresh('dear', { price: 9000 }), fresh('mine', { seller_id: 'me', price: 100 }),
            fresh('cover', { title_es: 'Funda para iPhone 13', price: 50 }), fresh('sold', { status: 'sold' })];
        expect(await matchRequests(now)).toBe(3);
        const finds = (id: string) => db.buy_request_finds.filter(f => f.request_id === id).map(f => [f.product_id, !!f.told_at]);
        expect(finds('r-member')).toEqual([['blue', true]]);
        expect(finds('r-guest')).toEqual([['blue', false], ['dear', false], ['mine', false]]);
        expect(db.notifications).toEqual([expect.objectContaining({ user_id: 'me', notification_type: 'search_match', body: 'iPhone 13', related_product_id: 'blue', data: { requestId: 'r-member', count: 1, ids: ['blue'] } })]);
        // A number is forgotten a month after its request ended; one that was closed three days ago stays a little.
        expect(db.buy_requests.map(r => r.id)).toEqual(['r-member', 'r-guest', 'r-alert', 'r-closed']);
        expect(await matchRequests(new Date(now.getTime() + hour))).toBe(0);
        expect(db.notifications).toHaveLength(1);
    });
    it('show the desk what came up, and who still has to be told', async () => {
        const { id } = (await post()).body;
        db.buy_request_finds.push({ request_id: id, product_id: 'p-1', found_at: '2026-12-24T00:00:00Z', told_at: null });
        const before = (await run(adminListRequests)).body.requests[0];
        expect(before).toMatchObject({ contact: '525512345678', member: false, finds: [{ id: 'p-1', price: 5800, told: false }] });
        expect(before).not.toHaveProperty('secret');
        await run(adminChangeRequest, { params: { id }, body: { told: true } });
        expect((await run(adminListRequests)).body.requests[0].finds[0].told).toBe(true);
        await run(adminChangeRequest, { params: { id }, body: { status: 'hidden' } });
        expect((await run(listWanted)).body.wanted).toEqual([]);
    });
});

describe('hot words', () => {
    it('come with what we have, those first', async () => {
        const xml = '<rss><item><title>américa vs cruz azul</title><ht:approx_traffic>50000+</ht:approx_traffic></item><item><title>termo de acero</title><ht:approx_traffic>500+</ht:approx_traffic></item><item><title>lapices</title><ht:approx_traffic>100+</ht:approx_traffic></item></rss>';
        expect(await collectHotWords(async () => new Response(xml))).toBe(3);
        db.search_days = [{ day: new Date().toISOString().slice(0, 10), side: 'mayoreo', q: 'paraguas', searches: 5, empty: 3, near: 1 }, { day: new Date().toISOString().slice(0, 10), side: 'mayoreo', q: 'termo', searches: 9, empty: 0, near: 0 }];
        const { google, missing } = await hotWords();
        expect(google.map(w => w.word)).toEqual(['termo de acero', 'lapices', 'américa vs cruz azul']);
        expect(google[0]).toMatchObject({ goods: 1, traffic: 500 });
        // Typed without the accent, as people do.
        expect(google[1].goods).toBeGreaterThan(0);
        expect(missing).toEqual([{ q: 'paraguas', side: 'mayoreo', searches: 5, empty: 4 }]);
    });
});

test('the picture of a page is as large as Google Discover wants it, whatever the number of photos', async () => {
    const photo = await sharp({ create: { width: 300, height: 500, channels: 3, background: '#cc3366' } }).png().toBuffer();
    for (let n = 1; n <= 7; n++) {
        const { width, height, format } = await sharp(await collage(Array(n).fill(photo))).metadata();
        expect({ width, height, format }).toEqual({ width: 1280, height: 720, format: 'jpeg' });
    }
});
