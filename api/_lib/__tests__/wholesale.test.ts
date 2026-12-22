process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import { db, resetDb } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));

import { WholesaleInputSchema, publicWholesale } from '../domain/wholesale';
import { isPausedBySeller, noteBeforePause, pausedNote } from '../domain/sellerPause';
import { updateOwnProductStatus } from '../controllers/productController';
import { cleanAnswers, fingerprint } from '../services/listingInsightsService';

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
