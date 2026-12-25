process.env.SUPABASE_URL = 'https://test.supabase.co';
import { db, postgres, resetDb, type Row } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: { ...jest.requireActual('./helpers/fakeSupabase').fakeSupabase, rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'missing' } }) } }));
jest.mock('../services/sellerAssistantService', () => ({ answerMessageLater: jest.fn() }));
const sent: any[] = [];
jest.mock('../services/noticeDelivery', () => ({ canMail: () => true, deliver: async (list: any[]) => { sent.push(...list); return { pushed: 0, mailed: list.length, failed: [], full: false }; } }));

import { createConversation, deleteConversations, getMessages, getUserConversations, listConversations, markConversations, markMessagesAsRead, sendMany, sendMessage } from '../controllers/chatController';
import { flagAdminMessage, getAdminConversation } from '../controllers/adminMessageController';
import { talkShipping } from '../controllers/shippingTalkController';
import { mailWaiting } from '../services/messageNotices';
import { errorMiddleware } from '../lib/http';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ME = id(1), ANA = id(2), LEO = id(3), LAMP = id(11), CUP = id(12), C1 = id(21), C2 = id(22), C3 = id(23);
const now = Date.now(), ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
const settle = () => new Promise(done => setTimeout(done, 5));
const run = async (handler: any, who: string, req: object = {}) => {
    const answer = await new Promise<{ status: number; body: any }>(resolve => {
        const res: any = { headersSent: false, code: 200, status(c: number) { this.code = c; return this; }, json(body: any) { resolve({ status: this.code, body }); return this; } };
        const full = { method: 'POST', path: '/x', originalUrl: '/x', query: {}, params: {}, body: {}, user: { id: who }, ...req };
        handler(full, res, (err: unknown) => errorMiddleware(err, full as any, res, () => undefined));
    });
    await settle();
    return answer;
};
const list = async (who = ME): Promise<Row[]> => (await run(listConversations, who)).body.conversations;
const message = (chat: string, from: string, text: string, minutes: number, more: Row = {}): Row => ({ id: id(1000 + db.messages.length), conversation_id: chat, sender_id: from, text, message_type: 'text', content: null, is_read: false, created_at: ago(minutes), deleted_at: null, ...more });

beforeEach(() => {
    postgres.strict = true; postgres.ids = true;
    sent.length = 0;
    // I sell the lamp to Ana and Leo, and ask Ana about her cup.
    resetDb({
        users: [{ id: ME, name: 'Linda', email: 'l@x.mx' }, { id: ANA, name: 'Ana', email: 'a@x.mx' }, { id: LEO, name: 'Leo', email: 'o@x.mx' }],
        products: [
            { id: LAMP, title: 'Lámpara', images: ['l.jpg'], seller_id: ME, seller_name: 'Linda', status: 'active', price: 130, currency: 'MXN', delivery_type: 'meetup', deleted_at: null, no_shipping_at: null },
            { id: CUP, title: 'Taza', images: [], seller_id: ANA, seller_name: 'Ana López', status: 'sold', price: 40, currency: 'MXN', delivery_type: 'both', deleted_at: null },
        ],
        conversations: [
            { id: C1, product_id: LAMP, user1_id: ANA, user2_id: ME, updated_at: ago(5), deleted_by: null, deleted_at: null },
            { id: C2, product_id: LAMP, user1_id: LEO, user2_id: ME, updated_at: ago(60), deleted_by: null, deleted_at: null },
            { id: C3, product_id: CUP, user1_id: ME, user2_id: ANA, updated_at: ago(90), deleted_by: null, deleted_at: null },
        ],
        messages: [], orders: [], price_negotiations: [], chat_marks: [], blocks: [], reports: [], notifications: [], message_flags: [], admin_logs: [],
    });
    db.messages.push(message(C1, ANA, '¿Sigue disponible?', 30));
    db.messages.push(message(C2, LEO, 'Hola', 60));
    db.messages.push(message(C2, ME, 'Dime', 50));
    db.messages.push(message(C3, ME, '¿Es de barro?', 90));
});
afterEach(() => { postgres.strict = false; postgres.ids = false; });

describe('the list', () => {
    it('says for each chat what it is about, what waits and what was offered', async () => {
        db.price_negotiations.push({ id: id(31), conversation_id: C1, status: 'pending', offered_price: 100, created_at: ago(20) }, { id: id(32), conversation_id: C1, status: 'rejected', offered_price: 60, created_at: ago(40) });
        const [a, b, c] = await list();
        expect([a.id, b.id, c.id]).toEqual([C1, C2, C3]);
        expect(a).toMatchObject({ unread_count: 1, hidden: false, product: { status: 'active', price: 130, delivery: 'meetup' }, offer: { status: 'pending', offered_price: 100 }, buyerInfo: { name: 'Ana' } });
        expect(b).toMatchObject({ unread_count: 1, last_message: { text: 'Dime', sender_id: ME } });
        expect(c).toMatchObject({ product: { status: 'sold' }, sellerInfo: { name: 'Ana López' }, offer: null });
        expect(JSON.stringify([a, b, c])).not.toMatch(/deleted_by|deleted_at/);
        // The version of the app that is out asks at the old address and gets the same.
        expect((await run(getUserConversations, ME, { params: { userId: ME } })).body).toEqual([a, b, c]);
    });
    it('an order that waits for a card is shown to the buyer only', async () => {
        db.orders.push({ id: id(41), product_id: LAMP, buyer_id: ANA, seller_id: ME, status: 'pending_payment', payment_method: 'online', created_at: ago(3) });
        expect((await list())[0].orderId).toBeNull();
        expect((await list(ANA))[0]).toMatchObject({ orderId: id(41), orderStatus: 'pending_payment' });
    });
    it('what the system wrote waits for each of the two by themselves', async () => {
        db.messages.push(message(C2, 'system', 'Trato cerrado', 1, { message_type: 'order_status', content: '{"eventType":"completed"}' }));
        const unread = async (who: string) => (await list(who)).find(c => c.id === C2)!.unread_count;
        expect([await unread(ME), await unread(LEO)]).toEqual([2, 2]);
        await run(markMessagesAsRead, ME, { params: { conversationId: C2 } });
        expect([await unread(ME), await unread(LEO)]).toEqual([0, 2]);
        expect((await list()).find(c => c.id === C2)!.last_message.content).toContain('completed');
    });
});

describe('hiding and deleting', () => {
    it('hides on every device until something new is written, and only for the one who did it', async () => {
        await run(markConversations, ME, { body: { ids: [C1, C2, id(99)], hidden: true } });
        expect((await list()).map(c => c.hidden)).toEqual([true, true, false]);
        expect((await list(ANA)).every(c => !c.hidden)).toBe(true);
        await run(markConversations, ME, { body: { ids: [C2], hidden: false } });
        expect((await list()).find(c => c.id === C2)!.hidden).toBe(false);
        await new Promise(done => setTimeout(done, 5));
        await run(sendMessage, ANA, { body: { conversation_id: C1, text: '¿Y hoy?' } });
        expect((await list()).find(c => c.id === C1)).toMatchObject({ hidden: false, unread_count: 2 });
    });
    it('reading does not bring back what was hidden', async () => {
        await run(markConversations, ME, { body: { ids: [C1], hidden: true } });
        await run(markMessagesAsRead, ME, { params: { conversationId: C1 } });
        expect((await list()).find(c => c.id === C1)).toMatchObject({ hidden: true, unread_count: 0 });
    });
    it('deletes several at once on one side only, and never somebody else’s', async () => {
        const answer = await run(deleteConversations, LEO, { body: { ids: [C1, C2] } });
        expect(answer.body.deleted).toEqual([C2]);
        expect((await list(LEO))).toEqual([]);
        expect((await list()).map(c => c.id)).toEqual([C1, C2, C3]);
        // The last one to delete it takes the messages along: no order or report needs them.
        await run(deleteConversations, ME, { body: { ids: [C2] } });
        expect(db.conversations.map(c => c.id)).toEqual([C1, C3]);
        expect(db.messages.some(m => m.conversation_id === C2)).toBe(false);
    });
    it('what support took down is gone for both, and a new message starts afresh', async () => {
        db.conversations[0].deleted_at = ago(10);
        expect((await list()).map(c => c.id)).not.toContain(C1);
        expect((await list(ANA)).map(c => c.id)).not.toContain(C1);
        const { body } = await run(createConversation, ANA, { body: { product_id: LAMP, user1_id: ANA, user2_id: ME } });
        expect(body.id).toBe(C1);
        await run(sendMessage, ANA, { body: { conversation_id: C1, text: 'Hola otra vez' } });
        expect(db.conversations[0].deleted_at).toBeNull();
        expect((await list())[0]).toMatchObject({ id: C1, unread_count: 1, last_message: { text: 'Hola otra vez' } });
        expect((await run(getMessages, ME, { params: { conversationId: C1 }, query: { order: 'desc' } })).body.map((m: Row) => m.text)).toEqual(['Hola otra vez']);
    });
    it('a message that support took down is not shown any more', async () => {
        db.messages[0].deleted_at = ago(1);
        expect((await run(getMessages, ME, { params: { conversationId: C1 } })).body).toEqual([]);
    });
});

describe('writing', () => {
    it('answers several people at once, each in their own chat, and tells them', async () => {
        const { status, body } = await run(sendMany, ME, { body: { conversation_ids: [C1, C2, id(99)], text: 'Hoy puedo a las 5' } });
        expect([status, body.sent]).toEqual([201, [C1, C2]]);
        expect(db.messages.filter(m => m.text === 'Hoy puedo a las 5').map(m => [m.conversation_id, m.sender_id])).toEqual([[C1, ME], [C2, ME]]);
        expect(sent.map(d => [d.userId, d.say.es.title, d.say.es.text, d.path, d.mail])).toEqual([[ANA, 'Linda', 'Hoy puedo a las 5', `/chat/${C1}`, false], [LEO, 'Linda', 'Hoy puedo a las 5', `/chat/${C2}`, false]]);
    });
    it('whoever was answered no longer waits in the list', async () => {
        expect((await list()).map(c => c.unread_count)).toEqual([1, 1, 0]);
        await run(sendMany, ME, { body: { conversation_ids: [C1, C2], text: 'Sigue disponible' } });
        expect((await list()).map(c => c.unread_count)).toEqual([0, 0, 0]);
        expect((await list(ANA)).find(c => c.id === C1)!.unread_count).toBe(1);
    });
    it('leaves out who was blocked', async () => {
        db.blocks.push({ blocker_id: LEO, blocked_id: ME });
        expect((await run(sendMany, ME, { body: { conversation_ids: [C1, C2], text: 'Hola' } })).body.sent).toEqual([C1]);
    });
});

describe('support', () => {
    const admin = { admin: { id: id(99), email: 'admin@descu.ai' }, get: () => '', ip: '' };
    const read = async () => (await run(getAdminConversation, ME, { params: { id: C2 }, ...admin })).body.messages;
    it('sees who wrote what, and can mark a message without the two noticing', async () => {
        expect((await read()).map((m: Row) => [m.sender_role, m.sender_name, m.text, m.is_flagged])).toEqual([['buyer', 'Leo', 'Hola', false], ['seller', 'Linda', 'Dime', false]]);
        const mark = (is_flagged: boolean) => run(flagAdminMessage, ME, { params: { id: db.messages[1].id }, body: { is_flagged, flag_reason: 'insultos' }, ...admin });
        expect((await mark(true)).status).toBe(200);
        expect((await mark(true)).status).toBe(200);
        expect((await read()).map((m: Row) => [m.is_flagged, m.flag_reason])).toEqual([[true, 'insultos'], [false, null]]);
        expect(JSON.stringify((await run(getMessages, LEO, { params: { conversationId: C2 } })).body)).not.toMatch(/insultos|flag/);
        expect((await mark(false)).status).toBe(200);
        expect(db.message_flags).toHaveLength(0);
    });
});

describe('"can you ship it?"', () => {
    const talk = (who: string, chat: string, action: string, more: object = {}) => run(talkShipping, who, { params: { conversationId: chat }, body: { action, text: 'x', ...more } });
    const noticesOf = (event: string) => db.notifications.filter(n => n.data.event === event).map(n => n.user_id);
    it('a yes turns shipping on and answers everybody who asked', async () => {
        expect((await talk(ANA, C1, 'ask')).status).toBe(201);
        await talk(LEO, C2, 'ask');
        expect((await talk(ANA, C1, 'ask')).body).toMatchObject({ asked: true, answer: null });
        expect(noticesOf('ships_asked')).toEqual([ME, ME]);
        expect((await talk(ANA, C1, 'yes')).status).toBe(403);
        expect((await talk(ME, C1, 'yes', { parcel: 'm' })).body).toMatchObject({ answer: 'yes', told: 2 });
        expect(db.products[0]).toMatchObject({ delivery_type: 'both', parcel: 'm', no_shipping_at: null });
        expect(noticesOf('ships_yes').sort()).toEqual([ANA, LEO].sort());
        expect(db.messages.filter(m => m.content?.includes('"answer":"yes"'))).toHaveLength(4);
        expect(db.messages.some(m => m.content?.includes('"answer":null'))).toBe(false);
        expect((await talk(ANA, C1, 'ask')).status).toBe(409);
    });
    it('a no holds for whoever asks next', async () => {
        await talk(ANA, C1, 'ask');
        await talk(ME, C1, 'no');
        expect(db.products[0].delivery_type).toBe('meetup');
        expect(noticesOf('ships_no')).toEqual([ANA]);
        const before = db.messages.length;
        expect((await talk(LEO, C2, 'ask')).body).toMatchObject({ answer: 'no' });
        expect(db.messages).toHaveLength(before);
    });
});

describe('e-mails about messages nobody has read', () => {
    it('one for each person, none twice about the same chat until it was read', async () => {
        db.messages.push(message(C2, LEO, '¿Entonces?', 20));
        expect(await mailWaiting(now)).toEqual({ people: 2, mailed: 2 });
        const mine = sent.find(d => d.userId === ME);
        expect(mine).toMatchObject({ path: '/chat', mail: true, push: false });
        expect(mine.say.es.title).toBe('2 personas esperan tu respuesta');
        expect(mine.lines('es')).toEqual(['Leo: ¿Entonces?', 'Ana: ¿Sigue disponible?']);
        expect(sent.find(d => d.userId === ANA)).toMatchObject({ path: `/chat/${C3}`, say: { es: { title: 'Linda te escribió', text: '¿Es de barro?' } }, product: 'Taza' });
        expect(await mailWaiting(now)).toEqual({ people: 0, mailed: 0 });
        await new Promise(done => setTimeout(done, 5));
        await run(markMessagesAsRead, ME, { params: { conversationId: C1 } });
        db.messages.push(message(C1, ANA, 'Voy en camino', 11));
        expect((await mailWaiting(Date.now())).people).toBe(1);
    });
    it('waits ten minutes, and leaves chats where the person wrote last', async () => {
        db.messages.splice(0, db.messages.length, message(C1, ANA, 'Hola', 3), message(C2, LEO, 'Hola', 40), message(C2, ME, 'Dime', 30));
        expect((await mailWaiting(now)).people).toBe(0 + 1); // Leo has not read "Dime"
        expect(sent.map(d => d.userId)).toEqual([LEO]);
    });
});
