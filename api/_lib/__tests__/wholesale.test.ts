process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import { db, resetDb } from './helpers/fakeSupabase';
import { closeWholesale } from './helpers/wholesaleDb';

jest.mock('../db/supabase', () => ({ supabase: jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));

import { WholesaleInputSchema } from '../domain/wholesale';
import { isPausedBySeller, noteBeforePause, pausedNote } from '../domain/sellerPause';
import { updateOwnProductStatus } from '../controllers/productController';
import { cleanAnswers, fingerprint } from '../services/listingInsightsService';
import { absentWholesale, adminListWholesale, changeManyWholesale, changeWholesale, createWholesale, deleteWholesale, importWholesale, knownWholesale, repriceWholesale, updateWholesale } from '../controllers/wholesaleAdminController';
import { allRows, detailOf, goodsBy, lookAt } from '../services/wholesaleCatalogue';
import { designOf, kindsOf, measuresOf, sizeOf } from '../domain/wholesaleKinds';
import { buildOrder, byDepot, leastParcels, leastShipping, linesOf, orderTotal, shippingOf, type WholesaleProduct } from '../domain/wholesaleOrder';

jest.setTimeout(60_000);
afterAll(closeWholesale);

describe('wholesale products', () => {
    const base = { title_es: 'Cable USB-C de 1 m', tiers: [{ min: 200, price: 12 }, { min: 50, price: 14 }] };
    it('sorts tiers and fills defaults', () => {
        const p = WholesaleInputSchema.parse(base);
        expect(p.tiers).toEqual([{ min: 50, price: 14 }, { min: 200, price: 12 }]);
        expect(p).toMatchObject({ grp: null, depot: null, ref: null, in_stock: true, status: 'active', step: 1, floor_price: null });
    });
    it('refuses a bigger quantity at a higher price', () => {
        expect(WholesaleInputSchema.safeParse({ ...base, tiers: [{ min: 50, price: 14 }, { min: 200, price: 15 }] }).success).toBe(false);
        expect(WholesaleInputSchema.safeParse({ ...base, tiers: [] }).success).toBe(false);
        expect(WholesaleInputSchema.safeParse({ ...base, tiers: [{ min: 50, price: 14 }, { min: 50, price: 13 }] }).success).toBe(false);
    });
    it('never shows customers what is internal: prices of ours, notes, suppliers, doubts', async () => {
        resetDb({ wholesale_products: [{ code: 'M-0001', title_es: 'Globo', title_zh: '', tiers: [{ min: 12, price: 9 }], floor_price: 7.77, cost: 5.55, supplier: 'Proveedor Lao Wang', supplier_sku: 'KK-778', note_zh: '供应商老王', doubt: 'marca', filed: '气球/secreto', shops: [], images: [], in_stock: true, status: 'active', created_at: '2026-12-01' }] });
        const all = JSON.stringify([await goodsBy(['m-0001']), await lookAt(), await lookAt({ q: 'globo' }), await detailOf('M-0001')]);
        expect(all).toContain('"code":"M-0001"');
        expect(all).not.toMatch(/7\.77|5\.55|Lao Wang|KK-778|老王|marca|secreto/);
    });
});

describe('many wholesale products at once', () => {
    const admin = { id: '99999999-9999-4999-8999-999999999999' };
    const send = async (handler: any, body: unknown) => {
        const out: { status: number; body: any } = { status: 200, body: null };
        const res: any = { status: (n: number) => { out.status = n; return res; }, json: (b: unknown) => { out.body = b; return res; } };
        await new Promise<void>((done, fail) => { res.json = (b: unknown) => { out.body = b; done(); return res; }; handler({ body, admin, params: {} }, res, (e: any) => (e ? fail(e) : done())); });
        return out;
    };
    const product = (n: number, over = {}) => ({ ref: `DS-${n}`, title_es: `Bolsa de regalo ${n}`, tiers: [{ min: 12, price: 9 }], step: 12, ...over });
    const titles = () => db.wholesale_products.map(p => p.title_es).sort();

    it('imports a batch whole or not at all', async () => {
        resetDb({ wholesale_products: [] });
        const done = await send(importWholesale, { products: [product(1), product(2)] });
        expect(done).toMatchObject({ status: 201, body: { added: 2, renewed: 0, known: [] } });
        expect(db.wholesale_products.map(p => [p.title_es, p.status, p.created_by, p.shelf_grp])).toEqual([['Bolsa de regalo 1', 'active', admin.id, 'bolsas-de-regalo'], ['Bolsa de regalo 2', 'active', admin.id, 'bolsas-de-regalo']]);
        await expect(send(importWholesale, { products: [product(3), { ...product(4), tiers: [] }] })).rejects.toMatchObject({ status: 400 });
        await expect(send(importWholesale, { products: Array.from({ length: 301 }, (_, i) => product(i)) })).rejects.toMatchObject({ status: 400 });
        await expect(send(importWholesale, { products: [product(3), product(3)] })).rejects.toMatchObject({ status: 400 });
        expect(db.wholesale_products).toHaveLength(2);
    });
    it('numbers go on after M-9999', async () => {
        resetDb({ wholesale_products: [row(1, { code: 'M-9998' })] });
        await send(importWholesale, { products: [product(1), product(2), product(3)] });
        expect(db.wholesale_products.map(p => p.code).sort()).toEqual(['M-10000', 'M-10001', 'M-9998', 'M-9999']);
    });
    it('the same file again adds nothing twice, and renews only when asked', async () => {
        resetDb({ wholesale_products: [] });
        await send(importWholesale, { products: [product(1)] });
        const code = db.wholesale_products[0].code;
        // An older product says its number only in the note; the migration writes it where it belongs.
        expect((await send(knownWholesale, { refs: ['DS-1', 'DS-22'] })).body.found).toMatchObject([{ ref: 'DS-1', code }]);
        const again = await send(importWholesale, { products: [product(1, { title_es: 'Otra cosa' }), product(3)] });
        expect(again.body).toMatchObject({ added: 1, renewed: 0, known: ['DS-1'] });
        expect(titles()).toEqual(['Bolsa de regalo 1', 'Bolsa de regalo 3']);
        expect((await send(importWholesale, { products: [product(1)] })).body).toEqual({ added: 0, renewed: 0, products: [], known: ['DS-1'], failed: [] });
        // Hidden, sold out and filed by hand: that stays, and so does the picture; names, prices and packing are the file's.
        Object.assign(db.wholesale_products.find(p => p.code === code)!, { status: 'hidden', in_stock: false, grp: 'globos', images: ['https://x.mx/1.jpg'] });
        const renewed = await send(importWholesale, { products: [product(1, { title_es: 'Bolsa nueva', tiers: [{ min: 6, price: 11 }], pack: 4, cost: 9.5 })], renew: true });
        expect(renewed.body).toMatchObject({ added: 0, renewed: 1 });
        expect(db.wholesale_products.find(p => p.code === code)).toMatchObject({ title_es: 'Bolsa nueva', tiers: [{ min: 6, price: 11 }], pack: 4, cost: 9.5, status: 'hidden', in_stock: false, grp: 'globos', shelf_grp: 'globos', images: ['https://x.mx/1.jpg'] });
    });
    it('goods nobody may sell come in hidden, with the reason; a file somebody has checked decides itself', async () => {
        resetDb({ wholesale_products: [] });
        await send(importWholesale, { products: [product(1, { title_es: 'Vapeador recargable' }), product(2, { title_es: 'Encendedor', doubt: 'Encendedores' }), product(3)] });
        const by = (ref: string) => db.wholesale_products.find(p => p.ref === ref)!;
        expect(by('DS-1')).toMatchObject({ status: 'hidden' });
        expect(by('DS-1').doubt).toContain('电子烟');
        expect(by('DS-2')).toMatchObject({ status: 'hidden', doubt: 'Encendedores' });
        expect(by('DS-3')).toMatchObject({ status: 'active', doubt: '' });
        await send(importWholesale, { products: [product(4, { title_es: 'Listón color vino tequila' })], checked: true });
        expect(by('DS-4')).toMatchObject({ status: 'active', doubt: '' });
        // Somebody decides: shown, and nothing is left to ask.
        expect((await send(changeManyWholesale, { where: { show: 'doubt' }, count: 2, status: 'active', settled: true })).body).toEqual({ changed: 2 });
        expect(db.wholesale_products.every(p => p.status === 'active' && p.doubt === '')).toBe(true);
    });
    it('after a new file of a warehouse, what is not in it is sold out', async () => {
        resetDb({ wholesale_products: [row(1, { ref: 'A', depot: '7' }), row(2, { ref: 'B', depot: '7' }), row(3, { ref: 'C', depot: '9' }), row(4, { depot: '7' })] });
        expect((await send(absentWholesale, { depot: '7', refs: ['A'] })).body).toEqual({ count: 1 });
        expect(db.wholesale_products.every(p => p.in_stock)).toBe(true);
        expect((await send(absentWholesale, { depot: '7', refs: ['A'], really: true })).body).toEqual({ count: 1 });
        // Not the other warehouse, and not what never came from a file.
        expect(db.wholesale_products.filter(p => !p.in_stock).map(p => p.ref)).toEqual(['B']);
    });
    it('new prices from the cost, up to whole pesos, and the second time nothing is left to do', async () => {
        resetDb({ wholesale_products: [row(1, { cost: 10 }), row(2, { cost: 88, tiers: [{ min: 6, price: 100 }] }), row(3), row(4, { cost: 5, tiers: [{ min: 6, price: 9 }, { min: 12, price: 8 }] })] });
        expect((await send(repriceWholesale, { where: {}, by: 0.88 })).body).toEqual({ changed: 1 });
        expect((await send(repriceWholesale, { where: {}, by: 0.88, really: true })).body).toEqual({ changed: 1 });
        const price = (n: number) => db.wholesale_products.find(p => p.code === `M-000${n}`)!.tiers;
        expect([price(1), price(2), price(3), price(4)]).toEqual([[{ min: 12, price: 12 }], [{ min: 6, price: 100 }], [{ min: 12, price: 9 }], [{ min: 6, price: 9 }, { min: 12, price: 8 }]]);
        expect((await send(repriceWholesale, { where: {}, by: 0.88, really: true })).body).toEqual({ changed: 0 });
        await expect(send(repriceWholesale, { where: {}, by: 0 })).rejects.toMatchObject({ status: 400 });
    });
    it('one product: added, found at once under its new name, and gone', async () => {
        resetDb({ wholesale_products: [] });
        const { body: made } = await send(createWholesale, { title_es: 'Peluche de oso', tiers: [{ min: 6, price: 40 }], depot: '7' });
        expect(made).toMatchObject({ title_es: 'Peluche de oso', group: 'peluches', category: 'juguetes' });
        const withId = (handler: any) => (req: any, res: any, next: any) => handler({ ...req, params: { id: made.id } }, res, next);
        await send(withId(updateWholesale), { title_es: 'Mochila escolar', tiers: [{ min: 6, price: 45 }] });
        expect((await lookAt({ q: 'mochila' })).cards[0][0]).toMatchObject({ code: made.code, group: 'mochilas', depot: '7' });
        expect((await lookAt({ q: 'peluche' })).designs).toBe(0);
        expect((await send(withId(changeWholesale), { in_stock: false })).body.in_stock).toBe(false);
        const list = await new Promise<any>((done, no) => adminListWholesale({ query: { q: 'mochila', show: 'out' }, admin } as any, { json: done, status: () => ({ json: done }) } as any, no));
        expect(list).toMatchObject({ ready: true, total: 1, found: 1, shows: { all: 1, active: 1, out: 1, doubt: 0 }, categories: [{ id: 'bolsas', count: 1 }], depots: [{ id: '7', count: 1 }] });
        expect((await send(withId(deleteWholesale), {})).body).toEqual({ success: true });
        expect(db.wholesale_products).toEqual([]);
    });

    const row = (n: number, over = {}) => ({ id: `${String(n).repeat(8)}-1111-4111-8111-111111111111`, code: `M-000${n}`, title_es: `Bolsa de regalo ${n}`, title_zh: '', note_zh: '', tiers: [{ min: 12, price: 9 }], shops: [], images: [], in_stock: true, status: 'active', created_at: `2026-12-0${n}`, ...over });
    it('switches many at once, and only what was asked', async () => {
        resetDb({ wholesale_products: [row(1), row(2), row(3)] });
        const ids = db.wholesale_products.map(p => p.id);
        expect((await send(changeManyWholesale, { ids: ids.slice(0, 2), status: 'hidden' })).body).toEqual({ changed: 2 });
        expect(db.wholesale_products.map(p => [p.code, p.status, p.in_stock]).sort()).toEqual([['M-0001', 'hidden', true], ['M-0002', 'hidden', true], ['M-0003', 'active', true]]);
        await expect(send(changeManyWholesale, { ids })).rejects.toMatchObject({ status: 400 });
        await expect(send(changeManyWholesale, { ids, where: {}, status: 'hidden' })).rejects.toMatchObject({ status: 400 });
    });
    it('changes everything the filters show, unless that is no longer what the person saw', async () => {
        resetDb({ wholesale_products: [row(1), row(2, { title_es: 'Globo metálico' }), row(3, { status: 'hidden' }), row(4, { title_es: 'Peluche de oso', grp: 'globos' })] });
        const where = { slug: 'globos' };
        await expect(send(changeManyWholesale, { where, count: 3, in_stock: false })).rejects.toMatchObject({ status: 409 });
        expect(db.wholesale_products.every(p => p.in_stock)).toBe(true);
        expect((await send(changeManyWholesale, { where, count: 2, in_stock: false })).body).toEqual({ changed: 2 });
        expect(db.wholesale_products.filter(p => !p.in_stock).map(p => p.code).sort()).toEqual(['M-0002', 'M-0004']);
        expect((await send(changeManyWholesale, { where: { show: 'hidden' }, count: 1, grp: 'velas-de-pastel' })).body).toEqual({ changed: 1 });
        expect(db.wholesale_products.find(p => p.code === 'M-0003')).toMatchObject({ grp: 'velas-de-pastel', shelf_cat: 'fiesta' });
    });
    it('an older page that does not know the new fields leaves them alone', async () => {
        resetDb({ wholesale_products: [row(1, { grp: 'globos', depot: '7', ref: 'DS-1' })] });
        const save = (body: object) => send((req: any, res: any, next: any) => updateWholesale({ ...req, params: { id: row(1).id } } as any, res, next), body);
        await save({ title_es: 'Globo nuevo', tiers: [{ min: 12, price: 8 }] });
        expect(db.wholesale_products[0]).toMatchObject({ title_es: 'Globo nuevo', grp: 'globos', depot: '7', ref: 'DS-1' });
        await save({ title_es: 'Globo nuevo', tiers: [{ min: 12, price: 8 }], grp: null, depot: '9' });
        expect(db.wholesale_products[0]).toMatchObject({ grp: null, depot: '9', ref: 'DS-1' });
    });
    it('reads a catalogue longer than one answer of the database', async () => {
        const table = Array.from({ length: 2300 }, (_, i) => i);
        const asked: number[] = [];
        const { rows } = await allRows<number>(async (from, to) => { asked.push(from); return { data: table.slice(from, to + 1), error: null }; });
        expect(rows).toEqual(table);
        expect(asked).toEqual([0, 1000, 2000]);
        expect(await allRows(async () => ({ data: null, error: { code: '42P01' } }))).toEqual({ rows: [], error: { code: '42P01' } });
    });
});

describe('what a product name says', () => {
    const name = 'Bolsa de regalo chica · Cumpleaños con animales y pastel · 18 × 23 × 10 cm';
    it('motif, size, design and measures', () => {
        expect(kindsOf(name)).toEqual(['cumple', 'ninos']);
        expect(sizeOf(name)).toBe('chica');
        expect(designOf(name)).toBe('Cumpleaños con animales y pastel');
        expect(measuresOf(name)).toBe('18 × 23 × 10 cm');
        // The design may say "grande": only the first part of the name is about the size.
        expect(sizeOf('Bolsa de regalo mediana · Moño grande dorado · 26 × 32 × 12 cm')).toBe('mediana');
        expect([kindsOf('Cable USB tipo C'), sizeOf('Cable USB tipo C'), designOf('Cable USB tipo C'), measuresOf('Cable USB tipo C')]).toEqual([[], null, null, null]);
    });
    it('a proposal mixes sizes and motifs instead of taking the cheapest twelve', () => {
        const sizes: [string, number][] = [['chica', 9], ['mediana', 12], ['grande', 15]];
        const goods = ['Cumpleaños', 'Bebé', 'Flores', 'Corazones', 'Lisa', 'Metálica'].flatMap(motif => sizes.map(([size, price]) => ({
            id: `${motif}-${size}`, code: 'M-1', title_es: `Bolsa de regalo ${size} · ${motif} · 1 × 1 × 1 cm`, title_zh: '', description_es: '', category: 'papeleria', shops: [], images: [],
            tiers: [{ min: 12, price }], step: 12, box_units: null, box_weight_kg: null, in_stock: true,
        } as WholesaleProduct)));
        const order = buildOrder(goods, 'papeleria', 5000);
        const chosen = goods.filter(p => order[p.id]);
        expect(chosen).toHaveLength(12);
        for (const [size] of sizes) expect(chosen.filter(p => sizeOf(p.title_es) === size)).toHaveLength(4);
        expect(new Set(chosen.map(p => kindsOf(p.title_es)[0])).size).toBe(6);
        expect(orderTotal(goods, order)).toBeLessThanOrEqual(5000);
        expect(orderTotal(goods, order)).toBeGreaterThan(4800);
    });
});

describe('parcels by warehouse', () => {
    const p = (n: number, depot: string | null, over: Partial<WholesaleProduct> = {}): WholesaleProduct => ({
        id: `p${n}`, code: `M-${n}`, title_es: `Producto ${n}`, title_zh: '', description_es: '', category: 'hogar', shops: [], images: [], tiers: [{ min: 10, price: 20 }], step: 10, box_units: 100, box_weight_kg: null, in_stock: true, depot, ...over,
    });
    it('where the weight is not known, the boxes the goods fill say how many', () => {
        const goods = [p(1, '1', { box_units: 100 }), p(2, '1', { box_units: 40 }), p(3, '1', { box_units: 4, tiers: [{ min: 12, price: 9 }] })];
        expect(leastParcels(goods, { p1: 20 })).toBe(1);
        expect(leastParcels(goods, { p1: 200, p2: 40 })).toBe(3);
        // A box that holds less than the smallest order is a slip in the data.
        expect(leastParcels(goods, { p3: 120 })).toBe(1);
    });
    it('every warehouse sends at least one parcel, more when the weight we know does not fit', () => {
        const goods = [p(1, '1'), p(2, '2'), p(3, '1'), p(4, '3', { box_weight_kg: 20 })];
        expect(byDepot(goods).map(d => [d.depot, d.products.length])).toEqual([['1', 2], ['2', 1], ['3', 1]]);
        expect(leastParcels(goods, { p1: 10, p3: 10 })).toBe(1);
        expect(leastParcels(goods, { p1: 10, p2: 10 })).toBe(2);
        expect(leastShipping(goods, { p1: 10, p2: 10 })).toBe(600);
        expect(leastParcels(goods, { p4: 100 })).toBe(1);
        expect(leastParcels(goods, { p4: 300 })).toBe(3); // 60 kg
        expect(leastParcels(goods, {})).toBe(0);
    });
    it('a machine in a box of its own counts by its weight', () => {
        const goods = [p(1, '34', { box_units: 1, box_weight_kg: 69.5, step: 1, tiers: [{ min: 1, price: 9919 }] }), p(2, '34', { box_units: 1, box_weight_kg: 4, step: 1, tiers: [{ min: 1, price: 300 }] })];
        expect(leastParcels(goods, { p1: 1 })).toBe(3);
        expect(leastParcels(goods, { p2: 2 })).toBe(1);
        expect(shippingOf(goods[0])).toBe(900);
    });
    it('a proposal does not spend a small budget on many parcels', () => {
        const goods = Array.from({ length: 60 }, (_, i) => p(i, String(i % 6)));
        const from = (budget: number, most?: number) => new Set(linesOf(goods, buildOrder(goods, 'papeleria', budget, most)).map(x => x.depot)).size;
        expect(from(2000)).toBe(1);
        expect(from(5000)).toBe(1);
        expect(from(10000, 24)).toBe(2);
        expect(from(20000, 24)).toBeLessThanOrEqual(4);
    });
});

describe('pausing a listing', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const call = (status: string, userId = 'seller') => new Promise<{ code: number; body: any }>((resolve, reject) => {
        const res: any = { code: 200, status(c: number) { this.code = c; return this; }, json(body: any) { resolve({ code: this.code, body }); } };
        updateOwnProductStatus({ params: { id }, body: { status }, user: { id: userId }, headers: {} } as any, res, ((e: any) => (e?.status ? resolve({ code: e.status, body: { error: e.message } }) : reject(e))) as any);
    });
    const seed = (over = {}) => resetDb({ products: [{ id, seller_id: 'seller', status: 'active', deleted_at: null, review_note: '[AI] ok', ...over }], orders: [] });

    it('keeps the review note behind the marker', () => {
        expect(noteBeforePause(pausedNote('[AI] ok'))).toBe('[AI] ok');
        expect(noteBeforePause(pausedNote(null))).toBeNull();
        expect(isPausedBySeller({ status: 'active', review_note: pausedNote(null) })).toBe(false);
    });
    it('pauses and comes back without a new review', async () => {
        seed();
        expect((await call('paused')).body.product.status).toBe('inactive');
        expect(isPausedBySeller(db.products[0])).toBe(true);
        expect((await call('active')).body.product.status).toBe('active');
        expect(db.products[0].review_note).toBe('[AI] ok');
    });
    it('sends a listing taken down by an admin through review again', async () => {
        seed({ status: 'inactive', review_note: '审核未通过' });
        expect((await call('active')).body.product.status).toBe('pending_review');
    });
    it('is for the seller only, and not for sold items', async () => {
        seed();
        expect((await call('paused', 'someone')).code).toBe(403);
        seed({ status: 'sold' });
        expect((await call('paused')).code).toBe(409);
    });
});

describe('questions a buyer would ask', () => {
    it('keeps three, and drops answers the model did not mark as known', () => {
        const out = cleanAnswers({ questions: [{ q: '¿Mide?', a: '2 m', known: true }, { q: '¿Factura?', a: 'Tal vez', known: false }, { q: '', a: 'x', known: true }, { q: '¿Color?', a: 'Gris', known: true }, { q: '¿Otra?', a: 'Sí', known: true }] });
        expect(out).toEqual([{ q: '¿Mide?', a: '2 m', known: true }, { q: '¿Factura?', a: '', known: false }, { q: '¿Color?', a: 'Gris', known: true }]);
        expect(cleanAnswers(null)).toEqual([]);
    });
    it('changes the fingerprint with the content, not with the price', () => {
        const p = { id: 'a', seller_id: 's', title: 'Bici', description: 'x', price: 10, currency: 'MXN', status: 'active' };
        expect(fingerprint(p)).toBe(fingerprint({ ...p, price: 20 }));
        expect(fingerprint(p)).not.toBe(fingerprint({ ...p, description: 'y' }));
    });
});
