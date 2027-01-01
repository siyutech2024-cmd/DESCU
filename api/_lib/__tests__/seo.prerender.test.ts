process.env.SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = 'test-key';

import { db, resetDb, type Row } from './helpers/fakeSupabase';
import { closeWholesale, wholesaleSupabase } from './helpers/wholesaleDb';
import { wholesaleGoods } from './helpers/wholesaleGoods';

// api/prerender.ts creates its own client; hand it the in-memory fake.
jest.mock('@supabase/supabase-js', () => ({ createClient: () => jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));

import prerender from '../../prerender';
import { SEO_CITIES, findCity, productInCity } from '../seo/cities';
import { categoryFromSlug, categoryLabel, howItWorksContent, shippingText, SITE_FACTS } from '../seo/site';

jest.setTimeout(60_000);
afterAll(closeWholesale);


const product = (o: Partial<Row>): Row => ({
    id: 'p-1', title: 'iPhone 12', title_es: 'iPhone 12', price: 5000, currency: 'MXN', images: ['https://img/1.jpg'],
    category: 'Electronics', status: 'active', deleted_at: null, city: 'Ciudad de México', town: 'Coyoacán',
    location_display_name: 'Coyoacán, Ciudad de México', created_at: '2026-08-01T00:00:00Z', updated_at: '2026-08-02T00:00:00Z',
    description: 'Como nuevo <script>alert(1)</script>', condition: 'used', seller_name: 'Ana', ...o,
});

const seed = () => resetDb({
    products: [
        product({ id: 'cdmx-1' }),
        product({ id: 'cdmx-2', category: 'electronics', city: 'Tlalnepantla', town: null, location_display_name: 'Tlalnepantla de Baz, México', created_at: '2026-08-03T00:00:00Z' }),
        product({ id: 'gdl-1', category: 'Furniture', city: 'Zapopan', town: null, location_display_name: 'Zapopan, Jalisco' }),
        product({ id: 'sold-1', status: 'sold' }),
        product({ id: 'gone-1', deleted_at: '2026-08-05T00:00:00Z' }),
        product({ id: 'pending-1', status: 'pending_review' }),
    ],
});

const run = async (path: string, lang?: string, query: Record<string, unknown> = {}) => {
    const headers: Record<string, string> = {};
    let status = 200;
    let body = '';
    const res = {
        setHeader: (k: string, v: string) => { headers[k] = v; },
        status: (s: number) => { status = s; return res; },
        send: (b: string) => { body = b; return res; },
    };
    await prerender({ query: { path, ...(lang ? { lang } : {}), ...query } }, res);
    return { status, body, headers };
};

const jsonLdOf = (html: string) => {
    const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    return JSON.parse(m![1]);
};

beforeEach(seed);

describe('city matching', () => {
    const cdmx = findCity('ciudad-de-mexico')!;
    it('matches accented and metro-area spellings', () => {
        expect(productInCity(cdmx, { city: 'Ciudad de México' })).toBe(true);
        expect(productInCity(cdmx, { city: 'Mexico City' })).toBe(true);
        expect(productInCity(cdmx, { city: 'CDMX' })).toBe(true);
        expect(productInCity(cdmx, { city: 'Tlalnepantla' })).toBe(true);
        expect(productInCity(cdmx, { city: null, town: null, location_display_name: 'Polanco, Miguel Hidalgo' })).toBe(true);
        expect(productInCity(cdmx, { city: 'Guadalajara' })).toBe(false);
        expect(productInCity(cdmx, {})).toBe(false);
    });
    it('does not let "León" swallow "Nuevo León"', () => {
        const leon = findCity('leon')!;
        expect(productInCity(leon, { city: 'Monterrey', location_display_name: 'Monterrey, Nuevo León' })).toBe(false);
        expect(productInCity(leon, { city: 'León', location_display_name: 'León, Guanajuato' })).toBe(true);
    });
    it('every city slug is unique and lowercase', () => {
        const slugs = SEO_CITIES.map(c => c.slug);
        expect(new Set(slugs).size).toBe(slugs.length);
        expect(slugs.every(s => /^[a-z-]+$/.test(s))).toBe(true);
    });
});

describe('category slugs and labels', () => {
    it('resolves canonical, alias and unknown slugs', () => {
        expect(categoryFromSlug('electronics')).toBe('Electronics');
        expect(categoryFromSlug('realestate')).toBe('RealEstate');
        expect(categoryFromSlug('real_estate')).toBe('RealEstate');
        expect(categoryFromSlug('autos')).toBe('Vehicles');
        expect(categoryFromSlug('other')).toBe('Other');
        expect(categoryFromSlug('all')).toBeNull();
        expect(categoryFromSlug('gadgets')).toBeNull();
    });
    it('localizes labels from any stored spelling', () => {
        expect(categoryLabel('electronics', 'es')).toBe('Electrónica');
        expect(categoryLabel('Health & Beauty > Fragrances', 'en')).toBe('Clothing & Fashion');
        expect(categoryLabel(null, 'zh')).toBe('其他');
    });
    it('how-it-works copy carries the real fee and shipping numbers', () => {
        for (const lang of ['es', 'en', 'zh'] as const) {
            const c = howItWorksContent(lang);
            const all = JSON.stringify(c);
            expect(all).toContain(`${SITE_FACTS.platformFeePercent}%`);
            expect(all).toContain(shippingText(lang));
            expect(shippingText(lang)).toContain('50');
            expect(c.faq.length).toBeGreaterThanOrEqual(8);
        }
    });
});

describe('prerender', () => {
    it('homepage lists active products only, with WebSite + ItemList schema', async () => {
        const { status, body } = await run('/');
        expect(status).toBe(200);
        const graph = jsonLdOf(body)['@graph'];
        const list = graph.find((n: any) => n['@type'] === 'ItemList');
        expect(list.numberOfItems).toBe(3);
        expect(body).toContain('/buy/electronics/in/mexico');
        expect(body).toContain('/buy/all/in/guadalajara');
        expect(body).toContain('/como-funciona');
        expect(body).not.toContain('aggregateRating');
    });

    it('landing page filters by category alias and city spelling', async () => {
        const { status, body } = await run('/buy/electronics/in/ciudad-de-mexico');
        expect(status).toBe(200);
        expect(body).toContain('cdmx-1');
        expect(body).toContain('cdmx-2'); // lowercase category + metro-area city
        expect(body).not.toContain('gdl-1');
        expect(body).not.toContain('sold-1');
        expect(body).toContain('Electrónica de segunda mano en Ciudad de México');
        expect(body).toContain('<meta name="robots" content="index, follow');
        expect(body).toContain('hreflang="en" href="https://descu.ai/buy/electronics/in/ciudad-de-mexico?lang=en"');
        const crumbs = jsonLdOf(body)['@graph'].find((n: any) => n['@type'] === 'BreadcrumbList');
        expect(crumbs.itemListElement[1].item).toBe('https://descu.ai/buy/electronics/in/mexico');
    });

    it('empty landing pages are noindex,follow; unknown slugs are 404', async () => {
        const empty = await run('/buy/books/in/merida');
        expect(empty.status).toBe(200);
        expect(empty.body).toContain('content="noindex, follow"');
        expect(empty.body).not.toContain('hreflang=');
        expect((await run('/buy/gadgets/in/mexico')).status).toBe(404);
        expect((await run('/buy/electronics/in/atlantis')).status).toBe(404);
    });

    it('country-wide and all-category pages work and are localized', async () => {
        const all = await run('/buy/all/in/guadalajara', 'en');
        expect(all.status).toBe(200);
        expect(all.body).toContain('gdl-1');
        expect(all.body).toContain('<html lang="en">');
        expect(all.body).toContain('<link rel="canonical" href="https://descu.ai/buy/all/in/guadalajara?lang=en" />');
        const mx = await run('/buy/furniture/in/mexico', 'zh');
        expect(mx.body).toContain('gdl-1');
        expect(mx.body).toContain('二手家居家具');
    });

    it('product page: escaped content, Product/Offer schema without a fake brand, related items', async () => {
        const { status, body } = await run('/product/cdmx-1');
        expect(status).toBe(200);
        expect(body).not.toContain('<script>alert(1)</script>');
        expect(body).toContain('&lt;script&gt;');
        const graph = jsonLdOf(body)['@graph'];
        const prod = graph.find((n: any) => n['@type'] === 'Product');
        expect(prod.brand).toBeUndefined();
        expect(prod.offers.price).toBe(5000);
        expect(prod.offers.availability).toBe('https://schema.org/InStock');
        expect(prod.offers.seller.name).toBe('Ana');
        expect(graph.find((n: any) => n['@type'] === 'FAQPage').mainEntity).toHaveLength(3);
        expect(body).toContain('cdmx-2'); // related: same category
        // Chats show a JPEG made of the photo, with its price; the photos themselves are often WebP.
        expect(body).toMatch(/og:image" content="https:\/\/descu\.ai\/foto\/cdmx-1-[0-9a-z]+\.jpg"/);
        expect(body).toContain('og:image:width" content="1200"');
        expect(body).toContain('<link rel="canonical" href="https://descu.ai/product/cdmx-1" />');
    });

    it('product page: only what the listing says about condition, delivery and place', async () => {
        db.products.push(
            product({ id: 'meet-1', title: 'Mochila roja', title_es: 'Mochila roja', condition: null, description: 'Nueva, en su empaque.', delivery_type: 'meetup', latitude: 19.5412345, longitude: -99.1987654 }),
            product({ id: 'send-1', title: 'Taza', title_es: 'Taza', condition: null, description: 'De cerámica.', delivery_type: 'shipping', city: 'Unknown', town: null, location_display_name: null }),
        );
        const meet = await run('/product/meet-1');
        const thing = jsonLdOf(meet.body)['@graph'].find((n: any) => n['@type'] === 'Product');
        expect(thing).toMatchObject({ itemCondition: 'https://schema.org/NewCondition', category: 'Electrónica', offers: { availableAtOrFrom: { geo: { latitude: 19.54, longitude: -99.2 } } } });
        expect(thing.offers.shippingDetails).toBeUndefined();
        expect(meet.body).toContain('<dt>Condición</dt><dd>Nuevo</dd>');
        expect(meet.body).toContain('Este vendedor no hace envíos.');
        expect(meet.body).toContain('<title>Mochila roja, $5,000 MXN en Ciudad de México | DESCU</title>');
        expect(meet.body).not.toMatch(/envío a domicilio|19\.541|99\.198/);
        const send = await run('/product/send-1', 'zh');
        const sent = jsonLdOf(send.body)['@graph'].find((n: any) => n['@type'] === 'Product');
        // Google refuses a category without Latin letters.
        expect(sent).toMatchObject({ category: 'Electrónica', offers: { shippingDetails: { shippingRate: { value: 50, currency: 'MXN' }, deliveryTime: { handlingTime: { maxValue: 5 }, transitTime: { minValue: 2, maxValue: 6 } } } } });
        for (const p of [thing, sent]) expect(p.offers.hasMerchantReturnPolicy).toMatchObject({ applicableCountry: 'MX', merchantReturnLink: 'https://descu.ai/envios-y-devoluciones' });
        expect(sent.itemCondition).toBeUndefined();
        expect(send.body).not.toMatch(/Unknown|成色|付现/);
    });

    it('product page: the same kind of thing comes first among the similar ones', async () => {
        const calls: any[] = [];
        const rpc = jest.spyOn(wholesaleSupabase, 'rpc').mockImplementation(async (name: string, args: any) => { calls.push([name, args.p_terms]); return { data: [db.products.find(p => p.id === 'cdmx-1'), db.products.find(p => p.id === 'gdl-1')] as any, error: null }; });
        const { body } = await run('/product/cdmx-1');
        rpc.mockRestore();
        expect(calls).toEqual([['search_any', ['iPhone']]]);
        const similar = body.slice(body.indexOf('Artículos similares'));
        expect(similar.indexOf('/product/gdl-1')).toBeLessThan(similar.indexOf('/product/cdmx-2'));
        expect(similar).not.toContain('/product/cdmx-1"');
    });

    it('sold products stay indexable as SoldOut; unreviewed and deleted ones are 404', async () => {
        const sold = await run('/product/sold-1');
        expect(sold.status).toBe(200);
        expect(sold.body).toContain('https://schema.org/SoldOut');
        expect(sold.body).toContain('content="index, follow');
        expect(jsonLdOf(sold.body)['@graph'].find((n: any) => n['@type'] === 'FAQPage').mainEntity.map((q: any) => q.acceptedAnswer.text)).toEqual(['No, ya se vendió. Se anunció en $5,000 MXN.']);
        // Not yet reviewed: never public, not even as noindex.
        expect((await run('/product/pending-1')).status).toBe(404);
        expect((await run('/product/gone-1')).status).toBe(404);
        expect((await run('/product/nope')).status).toBe(404);
        expect((await run('/whatever')).status).toBe(404);
    });

    it('how-it-works page carries HowTo + FAQPage schema in the requested language', async () => {
        const { status, body } = await run('/como-funciona', 'en');
        expect(status).toBe(200);
        const graph = jsonLdOf(body)['@graph'];
        expect(graph.filter((n: any) => n['@type'] === 'HowTo')).toHaveLength(2);
        const faq = graph.find((n: any) => n['@type'] === 'FAQPage');
        expect(faq.mainEntity[0].name).toBe('How much does it cost to list on DESCU?');
        expect(body).toContain(`${SITE_FACTS.platformFeePercent}% service fee`);
    });
});

describe('wholesale page', () => {
    it('explains the service and how to order even with an empty catalogue', async () => {
        const { status, body } = await run('/mayoreo');
        expect(status).toBe(200);
        expect(body).toContain('Mayoreo para tu tienda');
        expect(body).toContain('https://wa.me/525545854886');
        expect(body).toContain('content="index, follow');
        expect(body).toContain('<link rel="canonical" href="https://descu.ai/mayoreo" />');
        expect(body).not.toContain('floor_price');
        expect((await run('/mayoreo', 'zh')).body).toContain('小店批发进货');
    });

    describe('a shared list', () => {
        const meta = (html: string, name: string) => html.match(new RegExp(`<meta property="${name}" content="([^"]*)"`))?.[1];
        beforeEach(() => { db.wholesale_products = wholesaleGoods().map(p => ({ ...p, images: [`https://img/${p.code}.jpg`] })); });

        it('has its own preview: count, total, lines, photo and the same link', async () => {
            const { status, body } = await run('/mayoreo', undefined, { lista: 'M-0003.100_M-0001.30' });
            expect(status).toBe(200);
            expect(meta(body, 'og:title')).toBe('Lista de mayoreo: 2 productos, $1,748 MXN | DESCU');
            expect(meta(body, 'og:description')).toMatch(/^100 × .+, 36 × .+\. El envío se cotiza aparte\.$/); // 30 raised to what can be ordered
            expect(meta(body, 'og:image')).toBe('https://img/M-0003.jpg');
            expect(meta(body, 'og:url')).toBe('https://descu.ai/mayoreo?lista=M-0003.100_M-0001.36');
            expect(body).toContain('content="noindex, follow"');
            expect(body).toContain('<link rel="canonical" href="https://descu.ai/mayoreo" />');
            expect(body).not.toMatch(/floor_price|note_zh|proveedor/);
        });
        it('leads to every product and says how it travels, for assistants that explain it to somebody', async () => {
            const list = async () => (await run('/mayoreo', undefined, { lista: 'M-0003.100_M-0001.30' })).body as string;
            expect(await list()).toContain('<li>100 × <a href="https://descu.ai/mayoreo/M-0003">Cable USB tipo C de 1 m</a> (M-0003): ');
            expect(await list()).toContain('<p>El envío se cotiza aparte.</p>'); // nobody wrote down where they are
            db.wholesale_products = db.wholesale_products.map(p => ({ ...p, depot: '31' }));
            expect(await list()).toContain('<p>El envío se cotiza aparte. Todo sale de la bodega 31: $300 MXN por paquete de hasta 25 kg.</p>');
            db.wholesale_products = db.wholesale_products.map(p => (p.code === 'M-0001' ? { ...p, depot: '9' } : p));
            expect(await list()).toContain('Sale de 2 bodegas: al menos un paquete de cada una, $300 MXN por paquete.</p>');
        });
        it('speaks the language of the link and says "producto" for one', async () => {
            expect(meta((await run('/mayoreo', undefined, { lista: 'M-0003.100' })).body, 'og:title')).toBe('Lista de mayoreo: 1 producto, $1,100 MXN | DESCU');
            expect(meta((await run('/mayoreo', 'zh', { lista: 'M-0003.100' })).body, 'og:title')).toBe('批发清单: 1 种商品, $1,100 MXN | DESCU');
        });
        it('a link that asks for a list shows what that shop gets for its money', async () => {
            const { body } = await run('/mayoreo', undefined, { tienda: 'papeleria', monto: '3000' });
            expect(meta(body, 'og:title')).toMatch(/^Surtido para papelerías: \d+ productos, \$2,\d{3}(\.\d\d)? MXN \| DESCU$/);
            expect(meta(body, 'og:url')).toBe('https://descu.ai/mayoreo?tienda=papeleria&amp;monto=3000');
            expect(body).toContain('content="noindex, follow"');
            expect((await run('/mayoreo', undefined, { tienda: 'farmacia', monto: '3000' })).body).toContain('content="index, follow');
        });
        it('falls back to the ordinary page when nothing of it is on sale, or the list is nonsense', async () => {
            const out = wholesaleGoods().find(p => !p.in_stock)!.code;
            for (const lista of [`${out}.50`, 'M-9999.5', '<script>', '', ['M-0003.5', 'x']]) {
                const { status, body } = await run('/mayoreo', undefined, { lista });
                expect(status).toBe(200);
                expect(body).toContain('Mayoreo para tu tienda');
                expect(body).toContain('content="index, follow');
            }
        });
    });
});
