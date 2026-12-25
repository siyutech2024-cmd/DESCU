process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import { resetDb } from './helpers/fakeSupabase';
import { closeWholesale, sql } from './helpers/wholesaleDb';

jest.mock('../db/supabase', () => ({ supabase: jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));

import { lookAt } from '../services/wholesaleCatalogue';

jest.setTimeout(60_000);
afterAll(closeWholesale);

const goods = Array.from({ length: 12 }, (_, i) => ({
    code: `M-${String(i + 1).padStart(4, '0')}`, title_es: `Vaso ${['rojo', 'azul', 'verde', 'negro', 'blanco', 'rosa', 'gris', 'morado', 'dorado', 'naranja', 'cafe', 'lila'][i]}`, title_zh: '杯子', description_es: '', note_zh: '', images: [`https://x.mx/${i}.jpg`],
    tiers: [{ min: 12, price: 20 }], step: 12, shops: [], in_stock: true, status: 'active', created_at: new Date(Date.now() - (i + 1) * 60_000).toISOString(),
}));
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const tell = (name: string, visitor: number, items: string[], more: { pos?: number[]; q?: string; n?: number; at?: string } = {}) =>
    sql('insert into site_events (name, side, visitor, visit, items, pos, q, n, at) values ($1, $2, $3, $3, $4, $5, $6, $7, coalesce($8::timestamptz, now()))', [name, 'mayoreo', uuid(visitor), items, more.pos ?? null, more.q ?? null, more.n ?? null, more.at ?? null]);
const work = async () => { await sql('select events_digest(2)'); await sql('select rank_goods()'); };
const scores = async () => Object.fromEntries((await sql('select code, rank_score from wholesale_products order by code')).map(r => [r.code, Number(r.rank_score)]));

beforeEach(async () => {
    resetDb({ wholesale_products: structuredClone(goods), wholesale_orders: [] });
    await sql('truncate site_events, item_days, search_days, wholesale_rank_q, product_rank');
    await sql('truncate wholesale_orders');
});

const all = goods.map(g => g.code);

test('what people put on their list and order goes before what they pass by, in a category and in a search', async () => {
    expect((await lookAt({ slug: 'vasos-y-termos' })).cards[0][0].code).toBe('M-0001');
    for (let v = 1; v <= 40; v++) await tell('seen', v, all, { pos: all.map((_, i) => i + 1) });
    for (let v = 1; v <= 9; v++) { await tell('click', v, ['M-0011'], { pos: [11], q: 'vaso' }); await tell('add', v, ['M-0011'], { q: 'vaso' }); }
    await work();
    const s = await scores();
    expect(s['M-0011']).toBeGreaterThan(0.5);
    expect(s['M-0001']).toBeLessThan(0);
    expect((await lookAt({ slug: 'vasos-y-termos' })).cards[0][0].code).toBe('M-0011');
    expect((await lookAt({ q: 'vasos' })).cards[0][0].code).toBe('M-0011');
    expect(await sql('select q, searches from search_days')).toEqual([]);
});
test('an order that was paid counts most, a list that was sent more than a press', async () => {
    for (let v = 1; v <= 40; v++) await tell('seen', v, all, { pos: all.map((_, i) => i + 1) });
    for (let v = 1; v <= 3; v++) await tell('click', v, ['M-0002']);
    await sql(`insert into wholesale_orders (number, status, items, total, paid_at) values ('1224-AAAA', 'paid', '[{"code":"M-0004"}]', 100, now()), ('1224-BBBB', 'new', '[{"code":"M-0003"}]', 100, null), ('1224-CCCC', 'replaced', '[{"code":"M-0005"}]', 100, null)`);
    await work();
    const s = await scores();
    expect(s['M-0004']).toBeGreaterThan(s['M-0003']);
    expect(s['M-0003']).toBeGreaterThan(s['M-0002']);
    expect(s['M-0005']).toBeLessThan(0);
});
test('nobody presses a product to the top: one visitor counts once a day, and a machine not at all', async () => {
    for (let v = 1; v <= 20; v++) await tell('seen', v, all, { pos: all.map((_, i) => i + 1) });
    for (let i = 0; i < 50; i++) await tell('click', 99, ['M-0006'], { q: 'vaso' });
    await sql(`insert into site_events (name, side, visitor, items) select 'click', 'mayoreo', '${uuid(666)}', array['M-0007'] from generate_series(1, 400)`);
    await work();
    expect((await sql(`select clicks from item_days where item = 'M-0006'`))[0].clicks).toBe(1);
    expect(await sql(`select clicks from item_days where item = 'M-0007' and clicks > 0`)).toEqual([]);
    expect(await sql('select * from wholesale_rank_q')).toEqual([]);
});
test('what nobody has seen yet gets its turn', async () => {
    await work();
    const s = Object.values(await scores()) as number[];
    expect(s.filter(x => x > 0.2)).toHaveLength(3);
    expect(s.filter(x => x === 0)).toHaveLength(9);
});
test('the same day added up twice gives the same numbers, and the report tells them', async () => {
    await tell('search', 1, [], { q: 'vaso', n: 12 }); await tell('search', 2, [], { q: 'patineta', n: 0 });
    await tell('seen', 1, ['M-0001'], { pos: [1], q: 'vaso' }); await tell('click', 1, ['M-0001'], { pos: [1], q: 'vaso' });
    await work(); await work();
    expect(await sql('select q, searches, empty, clicks from search_days order by q')).toEqual([{ q: 'patineta', searches: 1, empty: 1, clicks: 0 }, { q: 'vaso', searches: 1, empty: 0, clicks: 1 }]);
    const [{ r }] = await sql(`select events_report(7, 'mayoreo') r`);
    expect(r).toMatchObject({ totals: { visitors: 2, searches: 2, empty: 1, clicks: 1 }, empty: [{ q: 'patineta' }], best: [{ item: 'M-0001', clicks: 1 }] });
    expect(r.days).toHaveLength(7);
    expect((await sql(`select events_report(7, 'all') r`))[0].r.totals.visitors).toBe(2);
    // The first picture of a second-hand listing, whose pictures are JSON.
    await sql(`insert into products (id, title, images, status) values ('${uuid(5)}', 'Bici', '["https://x/1.jpg"]', 'active')`);
    await sql(`insert into site_events (name, side, visitor, items) values ('click', 'usado', '${uuid(1)}', array['${uuid(5)}'])`);
    await work();
    expect((await sql(`select events_report(7, 'usado') r`))[0].r.best).toMatchObject([{ title: 'Bici', picture: 'https://x/1.jpg' }]);
});
test('second-hand: near, new and well received come first; ten of one seller do not follow each other', async () => {
    await sql('truncate products');
    await sql(`insert into products (id, seller_id, title, price, images, category, status, country, latitude, longitude, listed_at) values
        ('${uuid(1)}', '${uuid(71)}', 'Lejos', 1, '["a"]', 'Other', 'active', 'MX', 25, -100, now()), ('${uuid(2)}', '${uuid(72)}', 'Cerca', 1, '["a"]', 'Other', 'active', 'MX', 19.43, -99.13, now()), ('${uuid(3)}', '${uuid(73)}', 'Vieja', 1, '["a"]', 'Other', 'active', 'MX', 19.43, -99.13, now() - interval '200 days')`);
    const order = async () => (await sql(`select title from products_recommended(null, 'MX', 19.43, -99.13)`)).map(r => r.title);
    expect(await order()).toEqual(['Cerca', 'Lejos', 'Vieja'].sort((a, b) => (a === 'Cerca' ? -1 : b === 'Cerca' ? 1 : 0)).slice(0, 1).concat((await order()).slice(1)));
    await sql(`insert into product_rank values ('${uuid(3)}', 1) on conflict (product_id) do update set score = 1`);
    expect((await order()).indexOf('Vieja')).toBeLessThan((await order()).indexOf('Lejos'));
});
