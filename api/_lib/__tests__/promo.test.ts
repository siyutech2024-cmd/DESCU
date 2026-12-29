process.env.SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = 'test-key';

import { db, resetDb } from './helpers/fakeSupabase';
import { closeWholesale } from './helpers/wholesaleDb';
import { wholesaleGoods } from './helpers/wholesaleGoods';

jest.mock('@supabase/supabase-js', () => ({ createClient: () => jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));

import llms from '../../llms-full';
import prerender from '../../prerender';
import sitemap from '../../sitemap';
import { adminDropPromo, adminListPromos, adminSavePromos, readPromo } from '../controllers/promoController';
import { addDays, cleanLink, dayInMexico, isCollector, timeOf } from '../domain/promo';
import { errorMiddleware } from '../lib/http';
import { PromoInput } from '../schemas/promo';
import { promoView, readPromos, savePromos } from '../services/promoService';

jest.setTimeout(60_000);
afterAll(closeWholesale);

const run = (handler: any, req: any = {}) => new Promise<{ status: number; body: any }>(resolve => {
    const res: any = { code: 200, set() { return this; }, status(c: number) { this.code = c; return this; }, json(body: any) { resolve({ status: this.code, body: JSON.parse(JSON.stringify(body)) }); return this; } };
    const full = { method: 'POST', path: '/x', originalUrl: '/x', query: {}, params: {}, body: {}, headers: {}, ip: '10.0.0.1', ...req };
    handler(full, res, (err: unknown) => errorMiddleware(err, full, res, () => undefined));
});
const ask = async (handler: (req: any, res: any) => unknown, query: Record<string, unknown> = {}) => {
    const out = { status: 200, body: '' as any };
    const res: any = { setHeader: () => undefined, status: (n: number) => { out.status = n; return res; }, send: (b: any) => { out.body = b; return res; } };
    await handler({ query }, res);
    return out;
};
const TODAY = '2026-12-28';
const raw = (over = {}) => ({ name: 'Licuadora portátil Ninja Blast', shop: 'Home Depot', url: 'https://www.homedepot.com.mx/p/ninja-226665', image: 'https://cdn.homedepot.com.mx/226665-d.jpg', price: 799, was: 1759, ...over });
const promo = (over = {}): PromoInput => PromoInput.parse(raw(over));
beforeEach(() => resetDb({ wholesale_products: wholesaleGoods().map(p => ({ ...p, images: [`https://img/${p.code}.jpg`] })), products: [], site_pages: [], system_settings: [], buy_requests: [] }));

describe('what is written down', () => {
    it('keeps the way to the shop, not who sent people there', () => {
        expect(cleanLink('https://www.homedepot.com.mx/p/ninja-226665?utm_source=soicos&utm_medium=affiliates&color=negro#fotos')).toBe('https://www.homedepot.com.mx/p/ninja-226665?color=negro');
        expect(cleanLink('https://www.amazon.com.mx/Anker-Bateria/dp/b0abcd1234/ref=sr_1_1?tag=otro-20&keywords=anker&th=1')).toBe('https://www.amazon.com.mx/dp/B0ABCD1234?th=1');
        expect(cleanLink('https://articulo.mercadolibre.com.mx/MLM-1-x-_JM?matt_tool=1#polycard_client=search')).toBe('https://articulo.mercadolibre.com.mx/MLM-1-x-_JM');
        expect(cleanLink('https://mx.puma.com/mx/es/pd/tenis/402623.html?swatch=03&cjdata=MXxOf&cjevent=abc')).toBe('https://mx.puma.com/mx/es/pd/tenis/402623.html?swatch=03');
    });
    it('takes neither links nor pictures of sites that collect the offers of others', () => {
        expect(isCollector('https://static.promodescuentos.com/threads/raw/x.jpg')).toBe(true);
        expect(isCollector('https://www.walmart.com.mx/ip/1')).toBe(false);
        for (const over of [{ url: 'https://www.promodescuentos.com/visit/homehot/1' }, { image: 'https://static.promodescuentos.com/x.jpg' }, { url: 'http://tienda.mx/x' }, { url: 'nada' }, { price: -1 }, { price: 'gratis' }, { ends: '2026-02-30' }, { goods: ['libreta'] }, { name: ' ' }]) expect(PromoInput.safeParse(raw(over)).success).toBe(false);
        expect(promo({ image: '', was: undefined, goods: ['m-0001', 'M-0001'], q: ' ' })).toMatchObject({ image: null, was: null, ends: null, seen: null, goods: ['M-0001'], q: null, over: false });
    });
    it('changes what is there already instead of writing it down twice', async () => {
        expect(await savePromos([promo(), promo({ url: 'https://tienda.mx/otra' })], TODAY)).toMatchObject({ added: 2, changed: 0 });
        expect((await readPromos()).map(p => p.id)).toEqual(['licuadora-portatil-ninja-blast', 'licuadora-portatil-ninja-blast-2']);
        expect(await savePromos([promo({ url: 'https://www.homedepot.com.mx/p/ninja-226665?utm_source=x', price: 749 })], '2026-12-29')).toMatchObject({ added: 0, changed: 1 });
        expect((await readPromos())[0]).toMatchObject({ id: 'licuadora-portatil-ninja-blast', price: 749, seen: '2026-12-29' });
        // By its number even when the link is another.
        await savePromos([promo({ id: 'licuadora-portatil-ninja-blast', url: 'https://tienda.mx/nueva' })], TODAY);
        expect((await readPromos()).map(p => p.url)).toEqual(['https://tienda.mx/nueva', 'https://tienda.mx/otra']);
        expect(db.system_settings).toHaveLength(1);
        // A long name ends with a whole word.
        await savePromos([promo({ name: 'Licuadora portátil Ninja Blast de 18 onzas, se carga por USB-C', url: 'https://tienda.mx/larga' })], TODAY);
        expect((await readPromos())[2].id).toBe('licuadora-portatil-ninja-blast-de-18-onzas-se');
    });
    it('forgets what ended long ago and reads past what makes no sense', async () => {
        await savePromos([promo({ ends: '2026-09-01' }), promo({ url: 'https://tienda.mx/otra', ends: '2026-12-20' })], TODAY);
        expect(await readPromos()).toHaveLength(1);
        db.system_settings[0].setting_value = JSON.stringify([{ nada: true }, ...JSON.parse(db.system_settings[0].setting_value)]);
        expect(await readPromos()).toHaveLength(1);
        db.system_settings[0].setting_value = 'x';
        expect(await readPromos()).toEqual([]);
    });
});

describe('the page', () => {
    const names = (list: { name: string }[]) => list.map(p => p.name);
    it('shows what ends first on top, then what says no day, and what has ended apart', async () => {
        await savePromos([
            promo({ name: 'Sin fecha', url: 'https://t.mx/1' }), promo({ name: 'Termina en enero', url: 'https://t.mx/2', ends: '2027-01-05' }), promo({ name: 'Termina hoy', url: 'https://t.mx/3', ends: TODAY }),
            promo({ name: 'Terminó ayer', url: 'https://t.mx/4', ends: '2026-12-27' }), promo({ name: 'Vista hace mucho', url: 'https://t.mx/5', seen: '2026-12-20' }), promo({ name: 'Agotada', url: 'https://t.mx/6', ends: '2027-02-01', over: true }),
            promo({ name: 'Vista ayer', url: 'https://t.mx/7', seen: '2026-12-27' }), promo({ name: 'Terminó en noviembre', url: 'https://t.mx/8', ends: '2026-11-20' }),
        ], TODAY);
        const v = await promoView(1, TODAY);
        expect(v).toMatchObject({ page: 1, pages: 1 });
        expect(names(v.promos)).toEqual(['Termina hoy', 'Termina en enero', 'Sin fecha', 'Vista ayer']);
        expect(names(v.over)).toEqual(['Agotada', 'Terminó ayer', 'Vista hace mucho']);
        expect(v.promos[0]).toMatchObject({ off: 55, price: 799, was: 1759, own: null });
        expect(v.promos[0]).not.toHaveProperty('goods');
    });
    it('turns the page after five, with the goods of its own promotions; what has ended stands on the last one', async () => {
        const goods = ['M-0005', 'M-0002', 'M-0001', 'M-0011'];
        await savePromos([
            ...Array.from({ length: 12 }, (_, i) => promo({ name: `Promo ${i + 1}`, url: `https://t.mx/${i + 1}`, goods: [goods[Math.floor(i / 5)]] })),
            ...Array.from({ length: 7 }, (_, i) => promo({ name: `Antes ${i + 1}`, url: `https://t.mx/antes-${i + 1}`, ends: addDays(TODAY, -i - 1) })),
        ], TODAY);
        const [first, second, third, beyond, before] = await Promise.all([1, 2, 3, 9, 0].map(p => promoView(p, TODAY)));
        expect([first, second, third].map(v => [v.page, v.pages, v.promos.length, v.over.length, v.goods.map(g => g.code)])).toEqual([[1, 3, 5, 0, ['M-0005']], [2, 3, 5, 0, ['M-0002']], [3, 3, 2, 5, ['M-0001']]]);
        expect(names([...first.promos, ...second.promos, ...third.promos])).toEqual(Array.from({ length: 12 }, (_, i) => `Promo ${i + 1}`));
        expect([beyond.page, before.page]).toEqual([3, 1]);
        expect(await Promise.all([{ p: '2' }, { p: 'x' }, {}].map(async query => (await run(readPromo, { query })).body.page))).toEqual([2, 1, 1]);
    });
    it('says until when', () => {
        expect(['2026-12-28', '2026-12-29', '2026-12-31', null].map(ends => timeOf({ ends, seen: TODAY }, TODAY).is)).toEqual(['today', 'tomorrow', 'until', 'seen']);
        expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
        // Six in the evening in Mexico is already the next day elsewhere.
        expect(dayInMexico(new Date('2026-12-29T03:00:00Z'))).toBe('2026-12-28');
    });
    it('puts our own goods below, one of each promotion in turn, without what has sold out', async () => {
        await savePromos([promo({ url: 'https://t.mx/1', ends: '2026-12-30', goods: ['M-0005', 'M-0006', 'M-0011'], q: 'termo' }), promo({ url: 'https://t.mx/2', ends: '2026-12-31', goods: ['M-0002'] }), promo({ url: 'https://t.mx/3', q: 'libreta' })], TODAY);
        const v = await promoView(1, TODAY);
        expect(v.goods.map(g => g.code).slice(0, 4)).toEqual(['M-0005', 'M-0002', 'M-0001', 'M-0011']);
        expect(v.promos.map(p => p.own)).toEqual([{ from: 44, path: '/mayoreo?q=termo' }, { from: 62, path: '/mayoreo/M-0002' }, { from: 18, path: '/mayoreo?q=libreta' }]);
    });
    it('is there for search engines while there is something to read', async () => {
        const empty = await ask(prerender, { path: '/promo' });
        expect(empty.status).toBe(200);
        expect(empty.body).toContain('noindex');
        expect((await ask(sitemap, { part: 'paginas' })).body).not.toContain('descu.ai/promo<');
        await savePromos([promo({ name: 'Licuadora <b>Ninja</b>', goods: ['M-0005'], ends: addDays(dayInMexico(), 3) }), promo({ url: 'https://t.mx/gratis', price: 0, was: null })]);
        const html = (await ask(prerender, { path: '/promo' })).body as string;
        expect(html).not.toContain('noindex');
        for (const part of ['Licuadora &lt;b&gt;Ninja', '<a href="https://www.homedepot.com.mx/p/ninja-226665" rel="nofollow noopener">', '$799 MXN', '<s class="m">$1,759 MXN</s>', 'Home Depot · Termina el', 'Gratis', 'Precio visto el', 'https://descu.ai/mayoreo/M-0005', 'Parecidos al mayoreo desde $95 MXN']) expect(html).toContain(part);
        expect((await ask(sitemap, { part: 'paginas' })).body).toContain(`<loc>https://descu.ai/promo</loc><lastmod>${dayInMexico()}</lastmod></url>`);
        expect(html).not.toContain('aria-label="Páginas"');
    });
    it('is a list that machines can read too, of ours and of what other shops sell', async () => {
        const graph = (html: string) => JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1])['@graph'] as any[], today = dayInMexico(), ends = addDays(today, 3);
        const lists = async (p?: string) => graph((await ask(prerender, { path: '/promo', ...(p ? { p } : {}) })).body).filter(x => x['@type'] === 'ItemList');
        expect(await lists()).toEqual([]);
        await savePromos([promo({ goods: ['M-0005'], ends }), promo({ name: 'Termo', url: 'https://t.mx/gratis', price: 0, was: null, image: '' }), ...Array.from({ length: 4 }, (_, i) => promo({ name: `Promo ${i + 1}`, url: `https://t.mx/${i + 1}` }))]);
        const [promos, own] = await lists();
        expect(promos).toMatchObject({ name: 'Promociones en tiendas de México', numberOfItems: 5 });
        expect(promos.itemListElement[0]).toEqual({ '@type': 'ListItem', position: 1, url: 'https://descu.ai/promo#licuadora-portatil-ninja-blast', name: 'Licuadora portátil Ninja Blast', image: 'https://cdn.homedepot.com.mx/226665-d.jpg', description: expect.stringMatching(/^Home Depot: \$799 MXN, antes \$1,759 MXN\. Termina el \d+ de [a-z]+\.$/) });
        expect(promos.itemListElement[1]).toEqual({ '@type': 'ListItem', position: 2, url: 'https://descu.ai/promo#termo', name: 'Termo', description: expect.stringMatching(/^Home Depot: Gratis\. Precio visto el /) });
        expect(own.itemListElement).toMatchObject([{ url: 'https://descu.ai/mayoreo/M-0005' }]);
        // Every address is a line of the page it names.
        const second = (await ask(prerender, { path: '/promo', p: '2' })).body as string, [rest] = await lists('2');
        expect(rest.itemListElement.map((x: any) => x.url)).toEqual(['https://descu.ai/promo?p=2#promo-4']);
        expect(second).toContain('id="promo-4"');
        // Other shops sell these: nothing says that DESCU does.
        expect(second).not.toMatch(/"@type":"(Product|Offer)"/);
    });
    it('is named for assistants while there is something to read, and linked from the guides', async () => {
        const facts = async () => (await ask(llms, { de: 'llms' })).body as string;
        expect(await facts()).not.toContain('descu.ai/promo');
        await savePromos([promo()]);
        expect(await facts()).toContain(`\n- [Promotions in shops in Mexico](https://descu.ai/promo): `);
        expect(await facts()).toContain(`prices last seen on ${dayInMexico()}`);
        expect((await ask(prerender, { path: '/guias' })).body).toContain('<a href="https://descu.ai/promo">Promociones en tiendas de México</a>');
        expect((await ask(prerender, { path: '/' })).body).not.toContain('descu.ai/promo');
    });
    it('gives every page its own address for search engines', async () => {
        await savePromos(Array.from({ length: 11 }, (_, i) => promo({ name: `Promo ${i + 1}`, url: `https://t.mx/${i + 1}` })));
        const [first, second] = await Promise.all([{}, { p: '2' }].map(async q => (await ask(prerender, { path: '/promo', ...q })).body as string));
        for (const part of ['<link rel="canonical" href="https://descu.ai/promo" />', '<li><a href="https://descu.ai/promo" aria-current="page">1</a></li>', '<a href="https://descu.ai/promo?p=2">Siguiente</a>', 'Promo 5<']) expect(first).toContain(part);
        expect(first).not.toContain('Promo 6<');
        for (const part of ['<link rel="canonical" href="https://descu.ai/promo?p=2" />', 'hasta cuándo (página 2) | DESCU</title>', '<h1>Promociones en tiendas de México (página 2)</h1>', '<a href="https://descu.ai/promo">Anterior</a>', '<a href="https://descu.ai/promo?p=3">3</a>', 'Promo 6<']) expect(second).toContain(part);
        expect((await ask(prerender, { path: '/promo', p: '4' })).status).toBe(404);
    });
});

it('is written from the back office, several at once', async () => {
    const save = (promos: unknown) => run(adminSavePromos, { body: { promos } });
    expect((await save([])).status).toBe(400);
    expect((await save([raw(), raw({ url: 'https://www.promodescuentos.com/x' })])).status).toBe(400);
    expect(await readPromos()).toEqual([]);
    expect((await save([raw(), raw({ url: 'https://t.mx/2', over: true })])).body).toMatchObject({ added: 2, changed: 0, live: [{ shop: 'Home Depot' }], over: [{ ends: dayInMexico() }] });
    expect((await run(readPromo)).body.promos).toHaveLength(1);
    const { live } = (await run(adminListPromos)).body;
    expect((await run(adminDropPromo, { params: { id: live[0].id } })).body).toEqual({ success: true });
    expect((await run(adminDropPromo, { params: { id: live[0].id } })).status).toBe(404);
    expect((await run(readPromo)).body.promos).toEqual([]);
});
