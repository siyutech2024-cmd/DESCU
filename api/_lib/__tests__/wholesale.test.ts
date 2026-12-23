process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import { db, resetDb } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));

import { WholesaleInputSchema, publicWholesale } from '../domain/wholesale';
import { isPausedBySeller, noteBeforePause, pausedNote } from '../domain/sellerPause';
import { updateOwnProductStatus } from '../controllers/productController';
import { cleanAnswers, fingerprint } from '../services/listingInsightsService';
import { importWholesale, toggleManyWholesale } from '../controllers/wholesaleController';
import { allRows } from '../services/wholesaleCatalogue';
import { designOf, kindsOf, measuresOf, sizeOf } from '../domain/wholesaleKinds';
import { buildOrder, byDepot, leastParcels, leastShipping, linesOf, orderTotal, type WholesaleProduct } from '../domain/wholesaleOrder';

describe('wholesale products', () => {
    const base = { title_es: 'Cable USB-C de 1 m', tiers: [{ min: 200, price: 12 }, { min: 50, price: 14 }] };
    it('sorts tiers and fills defaults', () => {
        const p = WholesaleInputSchema.parse(base);
        expect(p.tiers).toEqual([{ min: 50, price: 14 }, { min: 200, price: 12 }]);
        expect(p).toMatchObject({ category: 'otros', in_stock: true, status: 'active', step: 1, floor_price: null });
    });
    it('refuses a bigger quantity at a higher price', () => {
        expect(WholesaleInputSchema.safeParse({ ...base, tiers: [{ min: 50, price: 14 }, { min: 200, price: 15 }] }).success).toBe(false);
        expect(WholesaleInputSchema.safeParse({ ...base, tiers: [] }).success).toBe(false);
        expect(WholesaleInputSchema.safeParse({ ...base, tiers: [{ min: 50, price: 14 }, { min: 50, price: 13 }] }).success).toBe(false);
    });
    it('never shows customers the minimum price or the internal note', () => {
        const shown = publicWholesale({ id: '1', code: 'M-0001', title_es: 'x', floor_price: 9, note_zh: '供应商老王', tiers: [] });
        expect(shown).not.toHaveProperty('floor_price');
        expect(shown).not.toHaveProperty('note_zh');
        expect(shown.code).toBe('M-0001');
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
    const product = (n: number) => ({ title_es: `Bolsa ${n}`, note_zh: `DS-${n}`, tiers: [{ min: 12, price: 9 }], step: 12 });

    it('imports a batch whole or not at all', async () => {
        resetDb({ wholesale_products: [] });
        const done = await send(importWholesale, { products: [product(1), product(2)] });
        expect(done.status).toBe(201);
        expect(db.wholesale_products.map(p => [p.title_es, p.status, p.created_by])).toEqual([['Bolsa 1', 'active', admin.id], ['Bolsa 2', 'active', admin.id]]);
        await expect(send(importWholesale, { products: [product(3), { ...product(4), tiers: [] }] })).rejects.toMatchObject({ status: 400 });
        await expect(send(importWholesale, { products: Array.from({ length: 51 }, (_, i) => product(i)) })).rejects.toMatchObject({ status: 400 });
        expect(db.wholesale_products).toHaveLength(2);
    });
    it('switches many at once, and only what was asked', async () => {
        const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];
        resetDb({ wholesale_products: ids.map(id => ({ id, in_stock: true, status: 'active' })) });
        expect((await send(toggleManyWholesale, { ids: ids.slice(0, 2), status: 'hidden' })).body).toEqual({ changed: 2 });
        expect(db.wholesale_products.map(p => [p.status, p.in_stock])).toEqual([['hidden', true], ['hidden', true], ['active', true]]);
        await expect(send(toggleManyWholesale, { ids })).rejects.toMatchObject({ status: 400 });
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
    it('customers see the number of the warehouse, not whose it is', () => {
        const shown = publicWholesale({ id: '1', code: 'M-0001', note_zh: 'WH-11 | interno', tiers: [] });
        expect(shown.depot).toBe('11');
        expect(JSON.stringify(shown)).not.toContain('interno');
        expect(publicWholesale({ id: '1', depot: '7', note_zh: 'WH-11' }).depot).toBe('7');
        expect(publicWholesale({ id: '1', note_zh: 'WH-04' }).depot).toBe('4');
        expect(publicWholesale({ id: '1' }).depot).toBeNull();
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
