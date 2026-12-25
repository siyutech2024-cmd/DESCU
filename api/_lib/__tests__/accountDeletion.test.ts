import { db, resetDb } from './helpers/fakeSupabase';

const removed: Record<string, string[]> = {};
const folders: Record<string, { name: string; id: string | null }[]> = {};
const deletedSignIns: [string, boolean | undefined][] = [];
let role = 'user';
let signInFails = false;
jest.mock('../db/supabase', () => ({
    supabase: {
        from: (table: string) => require('./helpers/fakeSupabase').fakeSupabase.from(table),
        storage: {
            from: (bucket: string) => ({
                list: async (folder: string) => ({ data: folders[`${bucket}/${folder}`] ?? [], error: null }),
                remove: async (paths: string[]) => { (removed[bucket] ??= []).push(...paths); return { data: [], error: null }; },
            }),
        },
        auth: {
            getUser: async () => ({ data: { user: { id: 'me', app_metadata: { role } } }, error: null }),
            admin: { deleteUser: async (id: string, soft?: boolean) => { if (signInFails) return { error: { message: 'busy' } }; deletedSignIns.push([id, soft]); return { error: null }; } },
        },
    },
}));

import { deleteOwnAccount, getDeletion } from '../controllers/accountController';

const call = (handler: typeof deleteOwnAccount) => new Promise<{ code: number; body?: any }>(resolve => {
    const res: any = { code: 200, status(c: number) { this.code = c; return this; }, json(b: any) { resolve({ code: this.code, body: b }); } };
    handler({ user: { id: 'me' }, headers: { authorization: 'Bearer x' }, body: {}, params: {}, query: {} } as any, res, (e: any) => resolve({ code: e?.status ?? 500, body: { error: e?.message, details: e?.details } }));
});
const photo = (name: string) => `https://x.supabase.co/storage/v1/object/public/products/${name}`;

beforeEach(() => {
    for (const o of [removed, folders]) for (const k of Object.keys(o)) delete (o as any)[k];
    deletedSignIns.length = 0;
    role = 'user';
    signInFails = false;
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    folders['identity/me'] = [{ name: 'sub', id: null }];
    folders['identity/me/sub'] = [{ name: 'front.jpg', id: '1' }, { name: 'selfie.jpg', id: '2' }];
    folders['products/avatars/me'] = [{ name: '1.webp', id: '3' }];
    resetDb({
        users: [{ id: 'me', name: 'Linda', email: 'l@x.mx', avatar_url: 'a', location_city: 'Tlalnepantla', verified_at: 'x' }, { id: 'other', name: 'Ana', email: 'a@x.mx' }],
        products: [
            { id: 'on-sale', seller_id: 'me', seller_name: 'Linda', seller_email: 'l@x.mx', title: 'Bici', description: 'Roja', images: [photo('a%20b.webp'), photo('shared.webp')], status: 'active', deleted_at: null, city: 'Tlalnepantla' },
            { id: 'bought', seller_id: 'me', seller_name: 'Linda', seller_email: 'l@x.mx', title: 'Monitor', description: '27"', images: [photo('m.webp'), photo('shared.webp')], status: 'sold', deleted_at: null },
            { id: 'not-mine', seller_id: 'other', seller_name: 'Ana', title: 'Sofá', images: [photo('s.webp')], status: 'active', deleted_at: null },
        ],
        orders: [{ id: 'o1', product_id: 'bought', seller_id: 'me', buyer_id: 'other', status: 'completed', total_amount: 900, shipping_address: { street: 'x' } }],
        favorites: [{ user_id: 'me' }, { user_id: 'other' }], user_addresses: [{ user_id: 'me' }], saved_searches: [{ user_id: 'me' }], notifications: [{ user_id: 'me' }, { user_id: 'other' }],
        listing_assistants: [{ product_id: 'on-sale', seller_id: 'me' }], listing_insights: [{ product_id: 'on-sale' }, { product_id: 'not-mine' }],
        blocks: [{ blocker_id: 'me' }, { blocker_id: 'other', blocked_id: 'me' }], identity_verifications: [{ user_id: 'me' }], sellers: [{ user_id: 'me', bank_clabe: '1', stripe_connect_id: 'acct_1' }],
        messages: [{ id: 'm1', sender_id: 'me', text: 'Hola' }], conversations: [{ id: 'c1', user1_id: 'me', user2_id: 'other' }],
    });
});
afterEach(() => jest.restoreAllMocks());

describe('deleting an account', () => {
    it('removes what is about the person', async () => {
        expect(await call(deleteOwnAccount)).toEqual({ code: 200, body: { success: true } });
        expect(db.users[0]).toMatchObject({ name: 'Cuenta eliminada', email: null, avatar_url: null, location_city: null, verified_at: null });
        expect(db.products[0]).toMatchObject({ title: 'Anuncio eliminado', description: null, images: [], status: 'inactive', seller_name: 'Cuenta eliminada', seller_email: null, city: null });
        expect(db.products[0].deleted_at).toBeTruthy();
        for (const table of ['user_addresses', 'saved_searches', 'listing_assistants', 'identity_verifications']) expect(db[table]).toEqual([]);
        expect(db.sellers[0]).toMatchObject({ bank_clabe: null, stripe_connect_id: 'acct_1' });
        expect(removed.identity).toEqual(['me/sub/front.jpg', 'me/sub/selfie.jpg']);
        // The photo that also shows something a buyer bought stays.
        expect(removed.products).toEqual(['a b.webp', 'avatars/me/1.webp']);
        expect(deletedSignIns).toEqual([['me', true]]);
    });
    it('keeps the orders as they were, what was bought, the messages and everybody else', async () => {
        const order = { ...db.orders[0] };
        await call(deleteOwnAccount);
        expect(db.orders).toEqual([order]);
        expect(db.products[1]).toMatchObject({ title: 'Monitor', status: 'sold', seller_name: 'Cuenta eliminada', seller_email: null });
        expect(db.products[1].images).toHaveLength(2);
        expect(db.products[2]).toMatchObject({ title: 'Sofá', seller_name: 'Ana', status: 'active', deleted_at: null });
        expect(db.messages).toHaveLength(1);
        expect([db.favorites, db.notifications, db.blocks, db.listing_insights].map(rows => rows.length)).toEqual([1, 1, 1, 1]);
        expect(db.users[1]).toMatchObject({ name: 'Ana', email: 'a@x.mx' });
    });
    it('waits until purchases and sales are finished', async () => {
        const old = '2026-01-10T00:00:00.000Z';
        db.orders.push({ id: 'o2', product_id: 'p', seller_id: 'other', buyer_id: 'me', status: 'shipped', payment_method: 'online' },
            // Money that is still held counts however old it is; a deal in cash that nobody has moved for months does not.
            { id: 'o3', product_id: 'q', seller_id: 'me', buyer_id: 'other', status: 'paid', payment_method: 'online', created_at: old, updated_at: old },
            { id: 'o4', product_id: 'q', seller_id: 'me', buyer_id: 'other', status: 'paid', payment_method: 'cash', created_at: old, updated_at: old });
        expect((await call(getDeletion)).body).toEqual({ openOrders: 2 });
        expect(await call(deleteOwnAccount)).toMatchObject({ code: 409, body: { details: { openOrders: 2 } } });
        expect(db.users[0].name).toBe('Linda');
        expect(deletedSignIns).toEqual([]);
    });
    it('closes what nobody has paid along with the account', async () => {
        db.orders.push({ id: 'o5', product_id: 'q', seller_id: 'me', buyer_id: 'other', status: 'pending_payment', payment_method: 'online', created_at: new Date().toISOString() });
        expect((await call(deleteOwnAccount)).code).toBe(200);
        expect(db.orders.find(o => o.id === 'o5')).toMatchObject({ status: 'cancelled', closed_reason: 'seller' });
    });
    it('is finished by asking again when it stopped halfway', async () => {
        signInFails = true;
        expect((await call(deleteOwnAccount)).code).toBe(500);
        signInFails = false;
        expect((await call(deleteOwnAccount)).code).toBe(200);
        expect(deletedSignIns).toEqual([['me', true]]);
    });
    it('does not let an administrator lock everybody out', async () => {
        role = 'super_admin';
        expect((await call(deleteOwnAccount)).code).toBe(403);
        expect(db.users[0].name).toBe('Linda');
    });
});
