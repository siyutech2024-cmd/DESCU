process.env.SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = 'test-key';

import { db, resetDb } from './helpers/fakeSupabase';
import { closeWholesale } from './helpers/wholesaleDb';
import { wholesaleGoods } from './helpers/wholesaleGoods';

jest.mock('@supabase/supabase-js', () => ({ createClient: () => jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));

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
        const v = await promoView(TODAY);
        expect(names(v.promos)).toEqual(['Termina hoy', 'Termina en enero', 'Sin fecha', 'Vista ayer']);
        expect(names(v.over)).toEqual(['Agotada', 'Terminó ayer', 'Vista hace mucho']);
        expect(v.promos[0]).toMatchObject({ off: 55, price: 799, was: 1759, own: null });
        expect(v.promos[0]).not.toHaveProperty('goods');
    });
    it('says until when', () => {
        expect(['2026-12-28', '2026-12-29', '2026-12-31', null].map(ends => timeOf({ ends, seen: TODAY }, TODAY).is)).toEqual(['today', 'tomorrow', 'until', 'seen']);
        expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
        // Six in the evening in Mexico is already the next day elsewhere.
        expect(dayInMexico(new Date('2026-12-29T03:00:00Z'))).toBe('2026-12-28');
    });
    it('puts our own goods below, one of each promotion in turn, without what has sold out', async () => {
        await savePromos([promo({ url: 'https://t.mx/1', ends: '2026-12-30', goods: ['M-0005', 'M-0006', 'M-0011'], q: 'termo' }), promo({ url: 'https://t.mx/2', ends: '2026-12-31', goods: ['M-0002'] }), promo({ url: 'https://t.mx/3', q: 'libreta' })], TODAY);
        const v = await promoView(TODAY);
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
