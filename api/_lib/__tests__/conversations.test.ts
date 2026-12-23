import { calls, fakeSupabase, postgres, resetDb } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: { ...jest.requireActual('./helpers/fakeSupabase').fakeSupabase, rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'missing' } }) } }));
jest.mock('../services/sellerAssistantService', () => ({ answerMessageLater: jest.fn() }));

import { getConversation, getUserConversations } from '../controllers/chatController';
import { getAdminConversations } from '../controllers/adminMessageController';
import { errorMiddleware } from '../lib/http';

const ME = '11111111-1111-4111-8111-111111111111', ANA = '22222222-2222-4222-8222-222222222222', STRANGER = '33333333-3333-4333-8333-333333333333';
const LAMP = 'aaaaaaaa-0000-4000-8000-000000000001';
const REAL = 'cccccccc-0000-4000-8000-000000000001', MOCK = 'cccccccc-0000-4000-8000-000000000002', NO_THING = 'cccccccc-0000-4000-8000-000000000003', THEIRS = 'cccccccc-0000-4000-8000-000000000004';

/** Runs a handler the way Express does, errors included. */
const run = (handler: any, req: any) => new Promise<{ status: number; body: any }>(resolve => {
    const res: any = { headersSent: false, code: 200, status(c: number) { this.code = c; return this; }, json(body: any) { resolve({ status: this.code, body }); return this; } };
    const full = { method: 'GET', path: '/x', originalUrl: '/x', query: {}, params: {}, body: {}, ...req };
    handler(full, res, (err: unknown) => errorMiddleware(err, full, res, () => undefined));
});

beforeEach(() => {
    postgres.strict = true;
    resetDb({
        users: [{ id: ME, name: 'Linda' }, { id: ANA, name: 'Ana' }],
        products: [{ id: LAMP, title: 'Lámpara', title_en: 'Lamp', images: ['l.jpg'], seller_id: ANA, seller_name: 'Ana López' }],
        conversations: [
            { id: REAL, product_id: LAMP, user1_id: ME, user2_id: ANA, updated_at: '2026-12-22T18:00:41Z' },
            { id: MOCK, product_id: 'mock-270', user1_id: ME, user2_id: 'user-5', updated_at: '2026-01-05T10:00:00Z' },
            { id: NO_THING, product_id: 'mock-99', user1_id: ANA, user2_id: ME, updated_at: '2026-01-04T10:00:00Z' },
            { id: THEIRS, product_id: LAMP, user1_id: STRANGER, user2_id: ANA, updated_at: '2026-01-03T10:00:00Z' },
        ],
        messages: [{ id: 'dddddddd-0000-4000-8000-000000000001', conversation_id: REAL, sender_id: ANA, text: 'Hola', created_at: '2026-12-22T18:00:50Z', is_read: false }],
        orders: [],
    });
});
afterEach(() => { postgres.strict = false; });

describe('the list of conversations', () => {
    const list = () => run(getUserConversations, { user: { id: ME }, params: { userId: ME } });

    it('the stand-in database refuses "mock-270" like Postgres does', async () => {
        const { error } = await fakeSupabase.from('products').select('id').in('id', [LAMP, 'mock-270']);
        expect(error).toEqual({ code: '22P02', message: 'invalid input syntax for type uuid: "mock-270"' });
    });
    it('is not lost because of one old test row', async () => {
        const { status, body } = await list();
        expect(status).toBe(200);
        expect(body.map((c: any) => c.id)).toEqual([REAL, NO_THING]); // people who never existed cannot answer; a missing thing is no reason to hide a person
        expect(body[0]).toMatchObject({ productTitle: 'Lámpara', productImage: 'l.jpg', sellerInfo: { id: ANA, name: 'Ana López' }, buyerInfo: { id: ME, name: 'Linda' }, unread_count: 1, last_message: { text: 'Hola' } });
        expect(body[1]).toMatchObject({ productTitle: null, buyerInfo: { id: ANA, name: 'Ana' } });
    });
    it('changes nothing in the database', async () => {
        await list();
        expect(calls.every(c => c.op === 'select')).toBe(true);
    });
});

describe('one conversation by its address', () => {
    const one = (conversationId: string) => run(getConversation, { user: { id: ME }, params: { conversationId } });

    it('looks the same as in the list', async () => {
        const list = await run(getUserConversations, { user: { id: ME }, params: { userId: ME } });
        const { status, body } = await one(REAL);
        expect(status).toBe(200);
        expect(body).toEqual(list.body[0]);
    });
    it('answers 404 only when there is none, and 403 for other people', async () => {
        expect((await one('cccccccc-0000-4000-8000-0000000000ff')).status).toBe(404);
        expect((await one(MOCK)).status).toBe(404);
        expect((await one(THEIRS)).status).toBe(403);
        expect((await one('mock-1')).status).toBe(400);
    });
});

describe('the back office list', () => {
    it('shows old test rows too, without failing', async () => {
        const { status, body } = await run(getAdminConversations, { query: { include_deleted: 'true' } });
        expect(status).toBe(200);
        expect(body.conversations).toHaveLength(4);
        const of = (id: string) => body.conversations.find((c: any) => c.id === id);
        expect(of(REAL)).toMatchObject({ product_title: 'Lámpara', buyer_name: 'Linda', seller_name: 'Ana' });
        expect(of(MOCK)).toMatchObject({ product_title: null, buyer_name: 'Linda', seller_name: 'user-5' });
    });
});
