process.env.SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = 'test-key';

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { db, resetDb } from './helpers/fakeSupabase';
import { closeWholesale, sql, wholesaleSupabase } from './helpers/wholesaleDb';
import { wholesaleGoods } from './helpers/wholesaleGoods';

jest.mock('@supabase/supabase-js', () => ({ createClient: () => jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));

import feed from '../../feed';
import llms from '../../llms-full';
import prerender from '../../prerender';
import rss from '../../rss';
import sitemap from '../../sitemap';
import { ALL_CATEGORIES } from '../domain/wholesaleGroups';
import { sendText } from '../lib/bigAnswer';
import { escapeXml } from '../seo/html';
import { SEO_LANGS } from '../seo/site';
import { readVerification, verificationTags } from '../seo/verification';
import { categoryText, homeText, pesos, slugTitle } from '../seo/wholesaleText';

jest.setTimeout(60_000);
afterAll(closeWholesale);

/** Calls a function the way Vercel does. */
const ask = async (handler: (req: any, res: any) => unknown, query: Record<string, unknown> = {}) => {
    const out = { status: 200, body: '' as any, headers: {} as Record<string, string> };
    const res: any = { setHeader: (k: string, v: string) => { out.headers[k.toLowerCase()] = v; }, status: (n: number) => { out.status = n; return res; }, send: (b: any) => { out.body = b; return res; } };
    await handler({ query }, res);
    return out;
};
const page = (path: string, more: Record<string, unknown> = {}) => ask(prerender, { path, ...more });
const graph = (html: string): any[] => JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)![1])['@graph'];
const node = (html: string, type: string) => graph(html).find(x => x['@type'] === type);
const title = (html: string) => html.match(/<title>(.*?)<\/title>/)![1];

/** What only the back office may see. DESCU says of itself that it is a supplier; who supplies DESCU is nobody's business. */
const INTERNAL = /floor_price|note_zh|(?<!DESCU es |es un )proveedor|created_by/;
const bag = (n: number, name: string, price: number, over = {}) => ({
    ...wholesaleGoods()[11], id: `bag-${n}`, code: `M-${String(100 + n).padStart(4, '0')}`, title_es: `Bolsa de regalo ${name}`, title_zh: `礼品袋 ${n}`, tiers: [{ min: 12, price }], step: 12,
    images: [`https://img/${n}.jpg`], created_at: `2026-12-${String(10 + n).padStart(2, '0')}T00:00:00Z`, ...over,
});
const listing = (id: string, over = {}) => ({
    id, title: 'Mochila escolar', title_es: 'Mochila escolar', title_en: 'School backpack', title_zh: '书包', description: 'Como nueva', price: 250, currency: 'MXN', country: 'MX', images: [`https://img/${id}.jpg`], category: 'Clothing', status: 'active',
    deleted_at: null, city: 'Zapopan', town: null, location_display_name: 'Zapopan, Jalisco', condition: 'used', created_at: '2026-08-01T00:00:00Z', updated_at: '2026-12-20T00:00:00Z', listed_at: '2026-08-02T00:00:00Z', ...over,
});
beforeEach(() => resetDb({
    products: [listing('p-1'), listing('sold-1', { status: 'sold' }), listing('gone-1', { deleted_at: '2026-08-05T00:00:00Z' }), listing('pending-1', { status: 'pending_review' })],
    wholesale_products: [...wholesaleGoods().slice(0, 11).map(p => ({ ...p, images: [`https://img/${p.code}.jpg`] })), bag(1, 'chica · Unicornios · 18 × 23 × 10 cm', 9), bag(2, 'grande · Unicornios · 30 × 42 × 12 cm', 15), bag(3, 'chica · Rayas · 18 × 23 × 10 cm', 9, { status: 'hidden' })],
}));

describe('pages of wholesale categories', () => {
    it('say what there is today, with prices, the way on and questions', async () => {
        const { status, body, headers } = await page('/mayoreo/c/regalos');
        expect(status).toBe(200);
        expect(headers['cache-control']).toContain('s-maxage');
        expect(title(body)).toBe('Bolsas y envolturas de regalo al mayoreo, desde $9 MXN | DESCU');
        expect(body).toContain('<link rel="canonical" href="https://descu.ai/mayoreo/c/regalos" />');
        expect(body).toContain('hreflang="zh" href="https://descu.ai/mayoreo/c/regalos?lang=zh"');
        // Two sizes of one design are one style, both linked.
        expect(body).toContain('>1 modelo<');
        for (const code of ['M-0101', 'M-0102']) expect(body).toContain(`https://descu.ai/mayoreo/${code}"`);
        expect(node(body, 'ItemList')).toMatchObject({ numberOfItems: 1, itemListElement: [{ position: 1, url: 'https://descu.ai/mayoreo/M-0101' }] });
        expect(node(body, 'FAQPage').mainEntity.length).toBeGreaterThanOrEqual(3);
        expect(node(body, 'BreadcrumbList').itemListElement.map((x: any) => x.name)).toEqual(['Inicio', 'Mayoreo', 'Bolsas y envolturas de regalo']);
        expect(body).toContain('href="https://descu.ai/mayoreo/c/papeleria"');
        expect(body).not.toMatch(INTERNAL);
        expect(body).not.toContain('Rayas');
    });
    it('exist for a group, in three languages, and not for anything else', async () => {
        expect(title((await page('/mayoreo/c/cables-y-cargadores')).body)).toContain('Cables y cargadores al mayoreo, desde $14 MXN');
        expect(title((await page('/mayoreo/c/cables-y-cargadores', { lang: 'en' })).body)).toBe('Cables and chargers wholesale in Mexico, from $14 MXN | DESCU');
        expect((await page('/mayoreo/c/cables-y-cargadores', { lang: 'zh' })).body).toContain('数据线充电器批发');
        for (const path of ['/mayoreo/c/nada', '/mayoreo/c/', '/mayoreo/c/%3Cb%3E']) expect((await page(path)).status).toBe(404);
        // A category waiting for goods stays reachable without being offered to search engines.
        const empty = await page('/mayoreo/c/mascotas');
        expect(empty.status).toBe(200);
        expect(empty.body).toContain('content="noindex, follow"');
    });
    it('go on page after page, each reachable from the others', async () => {
        db.wholesale_products = Array.from({ length: 60 }, (_, i) => bag(i, `chica · Diseño ${i} · 18 × 23 × 10 cm`, 9, { created_at: `2026-12-01T00:00:${String(i).padStart(2, '0')}Z` }));
        const seen = new Set<string>();
        for (const p of [1, 2, 3]) {
            const { body } = await page('/mayoreo/c/bolsas-de-regalo', { p: String(p) });
            node(body, 'ItemList').itemListElement.forEach((x: any) => seen.add(x.url));
            expect(body).toContain(`<link rel="canonical" href="https://descu.ai/mayoreo/c/bolsas-de-regalo${p > 1 ? `?p=${p}` : ''}" />`);
            expect(body).toContain('href="https://descu.ai/mayoreo/c/bolsas-de-regalo?p=3"');
            if (p > 1) expect(title(body)).toContain(`(página ${p})`);
        }
        expect(seen.size).toBe(60);
        expect((await page('/mayoreo/c/bolsas-de-regalo', { p: '4' })).status).toBe(404);
        expect((await page('/mayoreo/c/bolsas-de-regalo', { p: '-2' })).status).toBe(404);
    });
    it('hang under the wholesale page and under the front page', async () => {
        const home = (await page('/mayoreo')).body;
        expect(title(home)).toBe('Productos al mayoreo para tiendas en México, desde $9 MXN | DESCU');
        for (const slug of ['regalos', 'papeleria', 'electronica', 'cables-y-cargadores', 'cuadernos']) expect(home).toContain(`href="https://descu.ai/mayoreo/c/${slug}"`);
        expect(node(home, 'Service').hasOfferCatalog.itemListElement.length).toBeGreaterThan(3);
        const front = (await page('/')).body;
        expect(front).toContain('href="https://descu.ai/mayoreo/c/regalos"');
        // Wholesale stands before everything second-hand.
        expect(front.indexOf('Lo más buscado al mayoreo')).toBeGreaterThan(0);
        expect(front.indexOf('Lo más buscado al mayoreo')).toBeLessThan(front.indexOf('Segunda mano cerca de ti, con IA'));
        db.wholesale_products = [];
        expect((await page('/')).body.split('<main>')[1]).not.toContain('/mayoreo/c/');
        // With one category the title says which.
        expect(homeText([{ id: 'regalos', designs: 3 }], { designs: 3, from: 9, to: 15, least: 12 }, 'es').title).toBe('Bolsas y envolturas de regalo al mayoreo para tiendas en México, desde $9 MXN | DESCU');
    });
    it('every category and group has a name that stands alone in every language', () => {
        for (const c of ALL_CATEGORIES) for (const id of new Set([c.id, ...c.groups.map(g => g.id)])) for (const lang of SEO_LANGS) {
            expect(slugTitle(id, lang).length).toBeGreaterThan(1);
            const t = categoryText(id, { designs: 5, from: 9, to: 9, least: 12 }, lang);
            expect(`${t.title} ${t.desc} ${t.intro} ${t.faq.map(f => f.q + f.a).join(' ')}`).not.toMatch(/undefined|null|NaN|\$\{/);
        }
        expect([pesos(181.5), pesos(9), pesos(1250)]).toEqual(['$181.50 MXN', '$9 MXN', '$1,250 MXN']);
    });
});

describe('whoever looks for a supplier', () => {
    const facts = { designs: 5, from: 9, to: 12, least: 12 }, said = (id: string) => { const t = categoryText(id, facts, 'es'); return [t.intro, ...t.faq.map(f => `${f.q} ${f.a}`)].join(' '); };
    it('reads on every category that DESCU is one, and whom it supplies', () => {
        expect(said('peluches')).toContain('DESCU es proveedor de peluches por mayoreo para tiendas en México: jugueterías');
        expect(said('peluches')).toContain('¿DESCU es proveedor de peluches en México? Sí. Vende peluches por mayoreo a jugueterías');
        expect(homeText([{ id: 'juguetes', designs: 5 }], facts, 'es').faq.map(f => f.q)).toContain('¿Dónde puedo comprar por mayoreo en línea en México?');
    });
    it('not of what is left over of a category, which would read oddly', () => {
        expect(said('juguetes-otros')).toContain('DESCU vende más juguetes por mayoreo');
        expect(said('juguetes-otros')).not.toContain('proveedor de más');
    });
});

describe('what shops ask for by its name', () => {
    const small = (many: number) => { db.wholesale_products = Array.from({ length: many }, (_, i) => bag(i, `chica Diseño ${i} 18 × 23 × 10 cm`, 9 + (i % 4), { created_at: `2026-12-01T00:00:${String(i % 60).padStart(2, '0')}Z` })); };
    it('has a page with everything of it on sale today, in Spanish', async () => {
        small(60);
        const { status, body, headers } = await page('/mayoreo/de/bolsas-de-regalo-chicas');
        expect(status).toBe(200);
        expect(headers['cache-control']).toContain('s-maxage=21600');
        expect(title(body)).toBe('Bolsas de regalo chicas al mayoreo: 60 modelos desde $9 MXN | DESCU');
        expect(body).toContain('<h1>Bolsas de regalo chicas al mayoreo</h1>');
        expect(body).toContain('<link rel="canonical" href="https://descu.ai/mayoreo/de/bolsas-de-regalo-chicas" />');
        expect(body).toContain('content="index, follow');
        expect(body).not.toContain('hreflang');
        expect(body).toContain('60 modelos de bolsas de regalo chicas');
        expect(body).toContain('desde $9 MXN por pieza; la mayoría cuesta $11 MXN o menos y se vende desde 12 piezas');
        expect(body).toContain('¿Cuánto cuestan las bolsas de regalo chicas al mayoreo?');
        expect(node(body, 'ItemList')).toMatchObject({ numberOfItems: 60 });
        expect(node(body, 'ItemList').itemListElement).toHaveLength(48);
        expect(node(body, 'BreadcrumbList').itemListElement.map((x: any) => x.name)).toEqual(['Inicio', 'Mayoreo', 'Bolsas y envolturas de regalo', 'Bolsas de regalo', 'Bolsas de regalo chicas']);
        expect(body).toContain('href="https://descu.ai/mayoreo/de/bolsas-de-regalo-grandes"');
        expect(body).not.toMatch(INTERNAL);
        expect(body).not.toMatch(/undefined|NaN/);
    });
    it('is left out of search engines while there is little of it, and does not exist under another name', async () => {
        small(3);
        expect((await page('/mayoreo/de/bolsas-de-regalo-chicas')).body).toContain('content="noindex, follow"');
        db.wholesale_products = [];
        const none = await page('/mayoreo/de/termos');
        expect([none.status, none.body.includes('content="noindex, follow"'), none.body.includes('FAQPage')]).toEqual([200, true, false]);
        for (const path of ['/mayoreo/de/nada', '/mayoreo/de/', '/mayoreo/de/%3Cb%3E']) expect((await page(path)).status).toBe(404);
    });
    it('is one step from its category, its products, the wholesale page, the sitemap and the list for assistants', async () => {
        small(20);
        const to = 'https://descu.ai/mayoreo/de/bolsas-de-regalo-chicas';
        for (const path of ['/mayoreo', '/mayoreo/c/regalos', '/mayoreo/c/bolsas-de-regalo', '/mayoreo/M-0101']) expect([path, (await page(path)).body.includes(`href="${to}"`)]).toEqual([path, true]);
        // Those pages are in Spanish only.
        expect((await page('/mayoreo/c/bolsas-de-regalo', { lang: 'en' })).body).not.toContain('/mayoreo/de/');
        const map = (await ask(sitemap, { part: 'paginas' })).body;
        expect(map).toContain(`<loc>${to}</loc>`);
        // Nothing of its category is on sale.
        expect(map).not.toContain('/mayoreo/de/termos');
        expect((await ask(llms, { de: 'mayoreo' })).body).toContain(`(${to})`);
    });
});

describe('a wholesale product', () => {
    it('has a page of its own with the price of the smallest order', async () => {
        const { status, body } = await page('/mayoreo/M-0001');
        expect(status).toBe(200);
        expect(body).toContain('<link rel="canonical" href="https://descu.ai/mayoreo/M-0001" />');
        expect(body).toContain('content="index, follow');
        expect(body).toContain('$18 MXN c/u');
        expect(node(body, 'Product')).toMatchObject({
            sku: 'M-0001', category: 'Cuadernos y libretas',
            offers: { price: 432, priceCurrency: 'MXN', availability: 'https://schema.org/InStock', eligibleQuantity: { minValue: 24 }, priceSpecification: [{ price: 18 }, { price: 15 }], shippingDetails: { shippingRate: { value: 300 } } },
        });
        expect(body).toContain('href="https://descu.ai/mayoreo?lista=M-0001.24"');
        expect(body).toContain('href="https://descu.ai/mayoreo/c/cuadernos"');
        expect(body).not.toMatch(INTERNAL);
        const chinese = (await page('/mayoreo/m-0001', { lang: 'zh' })).body;
        expect(chinese).toContain('起订');
        expect(node(chinese, 'Product').category).toBe('Cuadernos y libretas'); // Google refuses one without Latin letters
    });
    it('two products a supplier calls the same have titles and descriptions of their own', async () => {
        db.wholesale_products.push({ ...bag(8, 'x', 9), code: 'M-0201', title_es: 'Despertador' }, { ...bag(9, 'x', 9), code: 'M-0202', title_es: 'Despertador' });
        const said = await Promise.all(['M-0201', 'M-0202'].map(async c => (await page(`/mayoreo/${c}`)).body as string));
        const [a, b] = said.map(s => [/<title>(.*?)<\/title>/.exec(s)![1], /name="description" content="(.*?)"/.exec(s)![1]]);
        expect(a[0]).toContain('M-0201');
        expect(a[0]).not.toBe(b[0]);
        expect(a[1]).not.toBe(b[1]);
    });
    it('names its other sizes and others of its kind', async () => {
        db.wholesale_products.push(bag(4, 'chica · Flores · 18 × 23 × 10 cm', 9));
        const { body } = await page('/mayoreo/M-0102');
        expect(node(body, 'Product').isVariantOf).toMatchObject({ description: expect.stringMatching(/^Bolsas de regalo · Unicornios: .*30 × 42 × 12 cm/) });
        const product = node(body, 'Product');
        expect(product).toMatchObject({ size: '30 × 42 × 12 cm', isVariantOf: { '@type': 'ProductGroup', productGroupID: 'M-0101-G', name: 'Bolsas de regalo · Unicornios', hasVariant: [{ url: 'https://descu.ai/mayoreo/M-0101' }] } });
        expect(body).toContain('href="https://descu.ai/mayoreo/M-0104"');
    });
    it('says what it is made of, when it arrives and what may go back', async () => {
        db.wholesale_products.push({ ...bag(19, 'x', 9), code: 'M-0220', title_es: 'Listón de regalo', description_es: 'Medidas: 1.2 × 10 m. Color: negro y dorado. Material: tela, papel y plástico. Para envolver regalos.' });
        expect(node((await page('/mayoreo/M-0220')).body, 'Product')).toMatchObject({
            color: 'negro/dorado', material: 'tela/papel/plástico',
            offers: {
                shippingDetails: { deliveryTime: { handlingTime: { minValue: 0, maxValue: 3, unitCode: 'DAY' }, transitTime: { minValue: 2, maxValue: 6, unitCode: 'DAY' } } },
                hasMerchantReturnPolicy: { applicableCountry: 'MX', returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted', merchantReturnLink: 'https://descu.ai/envios-y-devoluciones' },
            },
        });
    });
    it('names what its versions differ in only where every one of them says it: Google drops the others', async () => {
        const family = (first: number, names: string[]) => names.map((title_es, i) => ({ ...bag(15 + i, 'x', 9), id: `f-${first + i}`, code: `M-0${first + i}`, title_es, title_zh: `商品 ${first + i}`, description_es: '', family: `F-${first}` }));
        db.wholesale_products.push(
            ...family(300, ['Globo color rojo 25 pzas', 'Globo color azul claro 25 pzas']), ...family(310, ['Vaso color negro 500 ml', 'Vaso surtido 500 ml']), ...family(320, ['Diadema con pedrería', 'Diadema con pedrería']),
        );
        const product = async (code: string) => node((await page(`/mayoreo/${code}`)).body, 'Product');
        const balloon = await product('M-0301');
        expect(balloon).toMatchObject({ color: 'azul claro', isVariantOf: { name: 'Globo 25 pzas', variesBy: ['https://schema.org/color'], description: 'Globo 25 pzas: rojo, azul claro' } });
        for (const code of ['M-0310', 'M-0311']) { const p = await product(code); expect(p.isVariantOf.variesBy).toEqual(['https://schema.org/pattern']); expect(p.pattern).toBeTruthy(); }
        expect((await product('M-0320')).isVariantOf).toBeUndefined();
    });
    it('says when it is out of stock, and is gone when hidden or unknown', async () => {
        const { body } = await page('/mayoreo/M-0006');
        expect(node(body, 'Product').offers.availability).toBe('https://schema.org/OutOfStock');
        for (const path of ['/mayoreo/M-0103', '/mayoreo/M-9999', '/mayoreo/algo']) expect((await page(path)).status).toBe(404);
    });
});

describe('sitemap', () => {
    const paths = (xml: string) => [...xml.matchAll(/<loc>https:\/\/descu\.ai([^<]*)<\/loc>/g)].map(m => m[1]);
    it('names its parts with the day something changed in them', async () => {
        const { body } = await ask(sitemap);
        expect(paths(body)).toEqual(['/sitemap-paginas.xml', '/sitemap-articulos-1.xml', '/sitemap-mayoreo-1.xml']);
        expect(body).toContain('<loc>https://descu.ai/sitemap-articulos-1.xml</loc><lastmod>2026-12-25T16:00:00Z</lastmod>'); // when all listing pages changed what they say
        expect(body).toContain('<loc>https://descu.ai/sitemap-mayoreo-1.xml</loc><lastmod>2026-12-27T02:00:00Z</lastmod>'); // likewise the pages of all products
        db.products.push(listing('p-2', { listed_at: '2027-01-05T10:00:00Z', updated_at: '2027-02-01T10:00:00Z' }));
        expect((await ask(sitemap)).body).toContain('sitemap-articulos-1.xml</loc><lastmod>2027-01-05</lastmod>'); // when it went on sale, not when somebody last looked at it
    });
    it('has the fixed pages, the places and the wholesale categories that have goods', async () => {
        const all = paths((await ask(sitemap, { part: 'paginas' })).body);
        for (const path of ['/', '/como-funciona', '/envios-y-devoluciones', '/contacto', '/terminos', '/privacy-policy', '/mayoreo', '/buy/clothing/in/guadalajara', '/buy/clothing/in/mexico', '/buy/all/in/guadalajara', '/mayoreo/c/regalos', '/mayoreo/c/bolsas-de-regalo', '/mayoreo/c/cuadernos']) expect(all).toContain(path);
        for (const path of ['/buy/books/in/mexico', '/buy/clothing/in/monterrey', '/mayoreo/c/mascotas']) expect(all).not.toContain(path);
        expect(new Set(all).size).toBe(all.length);
    });
    it('has every listing and every wholesale product on sale, with picture and languages', async () => {
        const listings = (await ask(sitemap, { part: 'articulos-1' })).body;
        expect(paths(listings)).toEqual(['/product/p-1']);
        expect(listings).toContain('<image:loc>https://img/p-1.jpg</image:loc>');
        const goods = (await ask(sitemap, { part: 'mayoreo-1' })).body;
        expect(paths(goods)).toHaveLength(13);
        // Of single goods only the Spanish page is offered: a hundred thousand of them are enough to read.
        expect(goods).not.toContain('hreflang');
        expect(goods).not.toContain('M-0103');
        for (const part of ['articulos-2', 'mayoreo-0', 'otra', '']) expect((await ask(sitemap, { part })).status).toBe(404);
    });
    it('is an error when the catalogue could not be read, not a map with pages missing', async () => {
        const rpc = jest.spyOn(wholesaleSupabase, 'rpc').mockResolvedValue({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } } as any);
        const quiet = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        for (const query of [{}, { part: 'paginas' }]) expect((await ask(sitemap, query)).status).toBe(500);
        // Not installed is no failure: there is nothing yet.
        rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } } as any);
        expect(paths((await ask(sitemap, { part: 'paginas' })).body)).toContain('/mayoreo');
        rpc.mockRestore();
        quiet.mockRestore();
    });
    it('splits thousands, so that no answer is too big, and new goods only touch the last part', async () => {
        await sql('truncate wholesale_products');
        await sql(`insert into wholesale_products (code, title_es, tiers, images, shelf_cat, shelf_grp, indexed_at, created_at, updated_at)
            select 'M-' || n, 'Bolsa de regalo lisa', '[{"min": 12, "price": 9}]', '{https://img/1.jpg}', 'regalos', 'bolsas-de-regalo', now(), t, t from (select n, timestamptz '2026-10-01' + n * interval '1 minute' t from generate_series(1001, 5100) n) x`);
        const three = async () => Promise.all([1, 2, 3].map(async n => (await ask(sitemap, { part: `mayoreo-${n}` })).body as string));
        expect(paths((await ask(sitemap)).body).filter(p => p.includes('mayoreo'))).toHaveLength(3);
        const parts = await three();
        // By number: what is in a part stays in it.
        expect(parts.map(p => paths(p).length)).toEqual([1000, 2000, 1100]);
        expect(Math.max(...parts.map(p => p.length))).toBeLessThan(4_000_000);
        expect(paths(parts[2])[1099]).toBe('/mayoreo/M-5100');
        await sql(`insert into wholesale_products (code, title_es, tiers, shelf_cat, shelf_grp, indexed_at) values ('M-5101', 'Bolsa nueva', '[{"min": 12, "price": 9}]', 'regalos', 'bolsas-de-regalo', now())`);
        await sql(`delete from wholesale_products where code = 'M-1500'`);
        const after = await three();
        expect(after.map(p => paths(p).length)).toEqual([999, 2000, 1101]);
        expect(after[1]).toBe(parts[1]);
    });
});

describe('feeds for other platforms', () => {
    it('Google and Meta: price of the smallest order, sizes together, a link that says where it was', async () => {
        const { status, body, headers } = await ask(feed, { file: 'meta-mayoreo.xml' });
        expect(status).toBe(200);
        expect(headers['content-type']).toContain('application/xml');
        const item = body.split('<item>').find((x: string) => x.includes('<g:id>M-0102</g:id>'));
        for (const part of ['<g:price>180.00 MXN</g:price>', '(12 piezas)</g:title>', '<g:availability>in stock</g:availability>', '<g:condition>new</g:condition>', '<g:item_group_id>M-0101-G</g:item_group_id>', '<g:unit_pricing_measure>12 ct</g:unit_pricing_measure>', 'https://descu.ai/mayoreo/M-0102?utm_source=facebook&amp;utm_medium=catalogo&amp;utm_campaign=bolsas-de-regalo', '<g:product_type>Mayoreo &gt; Bolsas y envolturas de regalo &gt; Bolsas de regalo</g:product_type>']) expect(item).toContain(part);
        expect(body).toContain('<g:id>M-0006</g:id>');
        expect(body.match(/<g:availability>out of stock/g)).toHaveLength(1);
        expect(body).not.toContain('M-0103');
        expect(body).not.toMatch(INTERNAL);
    });
    it('one category for a campaign of its own', async () => {
        const { body } = await ask(feed, { file: 'google-mayoreo-bolsas-de-regalo.xml' });
        expect([...body.matchAll(/<g:id>(.*?)<\/g:id>/g)].map((m: string[]) => m[1]).sort()).toEqual(['M-0101', 'M-0102']);
        expect((await ask(feed, { file: 'google-mayoreo-nada.xml' })).status).toBe(404);
    });
    it('OpenAI: one product a line, as its specification asks', async () => {
        const { body } = await ask(feed, { file: 'openai-mayoreo.jsonl' });
        const items = body.trim().split('\n').map((l: string) => JSON.parse(l));
        expect(items).toHaveLength(13);
        for (const i of items) {
            for (const field of ['item_id', 'title', 'description', 'url', 'brand', 'seller_name', 'image_url', 'availability', 'price', 'target_countries', 'store_country']) expect(i[field]).toBeTruthy();
            expect(i.price).toMatch(/^\d+\.\d\d MXN$/);
            expect(i.group_id).not.toBe(i.item_id);
        }
        expect(items.find((i: any) => i.item_id === 'M-0102')).toMatchObject({ group_id: 'M-0101-G', listing_has_variations: true, variant_dict: { Tamaño: '30 × 42 × 12 cm' } });
    });
    it('second-hand: only what every platform allows, and for Google only what can be paid on the page and sent', async () => {
        db.products.push(listing('p-2', { title_es: 'Navaja de bolsillo', title: 'Navaja' }), listing('p-3', { title_es: 'Mochila', currency: 'USD' }), listing('p-4', { images: [] }), listing('p-5', { category: 'Vehicles' }), listing('p-6', { description: 'Escríbeme al https://x.mx' }), listing('p-7', { title_es: 'Extractor de leche eléctrico', title: 'Breast pump' }),
            listing('p-8', { delivery_type: 'both', price: 200 }));
        const { body } = await ask(feed, { file: 'meta-usado.xml' }), google = (await ask(feed, { file: 'google-usado.xml' })).body, ids = (xml: string) => [...xml.matchAll(/<g:id>(.*?)<\/g:id>/g)].map(m => m[1]);
        expect(ids(body).sort()).toEqual(['p-1', 'p-6', 'p-8']);
        expect(ids(google)).toEqual(['p-8']);
        // 50 for the parcel and the 5 % service fee: all that is paid on top of the price.
        expect(google).toContain('<g:shipping><g:country>MX</g:country><g:price>60.00 MXN</g:price><g:min_handling_time>0</g:min_handling_time><g:max_handling_time>5</g:max_handling_time><g:min_transit_time>2</g:min_transit_time><g:max_transit_time>6</g:max_transit_time></g:shipping>');
        expect(body).toContain('<g:condition>used</g:condition>');
        for (const file of ['otro.xml', 'constructor', undefined]) expect((await ask(feed, { file })).status).toBe(404);
    });
    it('what is too big for one answer goes out compressed', () => {
        const out = { headers: {} as Record<string, string>, body: null as any };
        const res: any = { setHeader: (k: string, v: string) => { out.headers[k] = v; }, status: () => res, send: (b: any) => { out.body = b; } };
        sendText(res, 'text/plain', 'hola');
        expect(out).toEqual({ headers: { 'Content-Type': 'text/plain' }, body: 'hola' });
        const long = 'bolsa '.repeat(900_000);
        sendText(res, 'text/plain', long);
        expect(out.headers['Content-Encoding']).toBe('gzip');
        expect(gunzipSync(out.body).toString()).toBe(long);
        expect(escapeXml('a\u0000b\u000b & <c> "d"')).toBe('ab &amp; &lt;c&gt; &quot;d&quot;');
    });
});

describe('what is new, as RSS', () => {
    it('second-hand and wholesale, and one feed for each wholesale category', async () => {
        const used = (await ask(rss)).body;
        expect(used).toContain('<link>https://descu.ai/product/p-1</link>');
        expect(used).not.toContain('sold-1');
        const goods = (await ask(rss, { de: 'mayoreo' })).body;
        // One entry per design, newest first, and nothing that is sold out.
        expect([...goods.matchAll(/<guid isPermaLink="true">https:\/\/descu\.ai\/mayoreo\/(.*?)<\/guid>/g)].map(m => m[1])).toEqual(['M-0101', 'M-0001', 'M-0002', 'M-0003', 'M-0004', 'M-0005', 'M-0007', 'M-0008', 'M-0009', 'M-0010', 'M-0011']);
        expect(goods).toContain('<media:content url="https://img/1.jpg" medium="image" />');
        const bags = (await ask(rss, { de: 'mayoreo-bolsas-de-regalo' })).body;
        expect(bags.match(/<item>/g)).toHaveLength(1);
        expect(bags).toContain('Hay 2 opciones.');
        for (const de of ['mayoreo-nada', 'otro']) expect((await ask(rss, { de })).status).toBe(404);
    });
});

describe('plain text for assistants', () => {
    it('/llms.txt says how much there is today, and stays true without a database', async () => {
        const { body } = await ask(llms, { de: 'llms' });
        // Readers that follow llmstxt.org look for a heading and for Markdown links, nothing else.
        expect(body).toMatch(/^# DESCU/);
        const links = [...body.matchAll(/\[[^\]]+\]\((https:\/\/descu\.ai[^)\s]*)\)/g)].map((m: string[]) => m[1]);
        for (const path of ['/mayoreo', '/busco', '/guias', '/envios-y-devoluciones', '/llms-full.txt', '/sitemap.xml', '/api/openapi.json']) expect(links).toContain(`https://descu.ai${path}`);
        expect(body).toMatch(/^# DESCU/);
        expect(body).toMatch(/On sale today: 1 second-hand listings, 13 wholesale products/);
        expect(body).toContain('Bolsas y envolturas de regalo (Gift bags and wrapping): ');
        expect(body).toContain(`Last updated: ${new Date().toISOString().slice(0, 10)}`);
        expect(body).not.toMatch(/undefined|null|NaN|\$\{|gift bags and wrapping today/);
        db.wholesale_products = [];
        expect((await ask(llms, { de: 'llms' })).body).toContain('the catalogue is being filled');
    });
    it('second-hand with the wholesale categories', async () => {
        const { body } = await ask(llms);
        expect(body).toContain('## Mochila escolar\nTitle (EN): School backpack');
        expect(body).toContain('https://descu.ai/mayoreo/c/bolsas-de-regalo');
        expect(body).not.toMatch(/undefined|null|NaN/);
        db.wholesale_products = [];
        expect((await ask(llms)).body).not.toMatch(/wholesale/i);
    });
    it('every wholesale product is in the list of its category', async () => {
        const over = (await ask(llms, { de: 'mayoreo' })).body as string;
        const slugs = [...new Set([...over.matchAll(/^- .*llms-mayoreo-([a-z-]+)\.txt$/gm)].map(m => m[1]))];
        const lists = await Promise.all(slugs.map(s => ask(llms, { de: `mayoreo-${s}` })));
        const codes = lists.flatMap(l => [...l.body.matchAll(/https:\/\/descu\.ai\/mayoreo\/(M-\d+)/g)].map(m => m[1]));
        expect([...codes].sort()).toEqual(db.wholesale_products.filter(p => p.status === 'active').map(p => p.code).sort());
        expect(lists.map(l => l.body).join('')).toContain('- Bolsa de regalo chica · Unicornios, 2 options:\n  - 18 × 23 × 10 cm: $9 MXN from 12 https://descu.ai/mayoreo/M-0101');
        expect(over).not.toMatch(INTERNAL);
        expect((await ask(llms, { de: 'mayoreo-nada' })).status).toBe(404);
    });
});

describe('codes that prove the site is ours', () => {
    const pinterest = '<meta name="p:domain_verify" content="0123456789abcdef0123456789abcdef"/>';
    it('takes the tags platforms give and nothing else', () => {
        expect(readVerification(`${pinterest}\n<meta content='abc-DEF_123=' name='facebook-domain-verification' />`)).toEqual([{ name: 'p:domain_verify', content: '0123456789abcdef0123456789abcdef' }, { name: 'facebook-domain-verification', content: 'abc-DEF_123=' }]);
        for (const bad of ['', 'abcdef123456', '<meta name="robots" content="noindex">', '<meta name="x-verification" content="&quot;><script>">', '<meta http-equiv="refresh" content="verification">']) expect(verificationTags(bad)).toBe('');
    });
    it('stand on the front page once saved', async () => {
        expect((await page('/')).body).not.toContain('domain_verify');
        db.system_settings = [{ setting_key: 'site_verification', setting_value: `${pinterest}<meta name="robots" content="noindex">` }];
        const { body } = await page('/');
        expect(body).toContain('<meta name="p:domain_verify" content="0123456789abcdef0123456789abcdef" />');
        expect(body).not.toContain('noindex');
    });
});

describe('the rules that lead there (vercel.json)', () => {
    const root = join(__dirname, '../../..');
    const { rewrites, crons } = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')) as { rewrites: { source: string; destination: string; has?: { value: string }[] }[]; crons: { path: string }[] };
    const crawlers = rewrites.filter(r => r.has);
    it('the same crawlers everywhere, and no person among them', () => {
        expect(new Set(crawlers.map(r => r.has![0].value)).size).toBe(1);
        const crawler = new RegExp(crawlers[0].has![0].value.replace('(?i)', ''), 'i');
        for (const ua of ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'WhatsApp/2.23.20.0', 'facebookexternalhit/1.1', 'Mozilla/5.0 (compatible; OAI-SearchBot/1.0)', 'Pinterest/0.2 (+https://www.pinterest.com/bot.html)', 'meta-webindexer/1.1', 'Mozilla/5.0 (compatible; TikTokSpider)', 'Mozilla/5.0 (compatible; bingbot/2.0)', 'Mozilla/5.0 (compatible; PerplexityBot/1.0)', 'ChatGPT-User/1.0']) expect(crawler.test(ua)).toBe(true);
        for (const ua of ['Mozilla/5.0 (Linux; Android 14; SM-A146M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 [Pinterest/iOS]', 'Mozilla/5.0 (Linux; Android 13) [FBAN/EMA;FBLC/es_LA;FBAV/400.0]', 'Mozilla/5.0 (iPhone) Instagram 340.0', 'Mozilla/5.0 (Linux; Android 12) musical_ly_2022803040 BytedanceWebview/d8a21c6']) expect(crawler.test(ua)).toBe(false);
    });
    it('every page for crawlers is one the function knows, and every function is there', async () => {
        expect(crawlers.map(r => r.source)).toEqual(['/', '/como-funciona', '/mayoreo', '/mayoreo/c/:slug', '/mayoreo/:code', '/mayoreo/t/:slug', '/mayoreo/de/:slug', '/guias', '/guias/:slug', '/busco', '/busco/:slug', '/buy/:category/in/:city', '/product/:id']);
        for (const r of crawlers) expect(r.destination).toBe(`/api/prerender?path=${r.source}`);
        for (const r of rewrites) {
            const file = /^\/api\/([a-z-]+)/.exec(r.destination)?.[1];
            if (file) expect(existsSync(join(root, 'api', `${file}.ts`))).toBe(true);
        }
        for (const path of ['/api/cron/announce', '/api/cron/rank']) expect(crons.map(c => c.path)).toContain(path);
        expect(rewrites.find(r => r.source === '/llms.txt')?.destination).toBe('/api/llms-full?de=llms');
        expect(existsSync(join(root, 'public/llms.txt'))).toBe(false); // a file would be served instead
    });
});
