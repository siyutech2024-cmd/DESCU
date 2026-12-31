process.env.SUPABASE_SERVICE_ROLE_KEY = 'a secret that only the server has';
import { migration, openPostgres } from './helpers/postgres';
import { pgSupabase } from './helpers/pgSupabase';

let real: ReturnType<typeof pgSupabase>;
jest.mock('../db/supabase', () => ({ get supabase() { return real; } }));
const pushed: any[] = [], delivered: any[] = [];
let pushAnswer = 201;
jest.mock('web-push', () => ({ __esModule: true, default: { sendNotification: async (to: any, body: string) => { pushed.push({ to: to.endpoint, ...JSON.parse(body) }); if (pushAnswer >= 300) throw Object.assign(new Error('gone'), { statusCode: pushAnswer }); } } }), { virtual: true });
let mails = true;
jest.mock('../services/noticeDelivery', () => ({ canMail: () => true, deliver: async (list: any[]) => { delivered.push(...list); const n = list.filter(d => d.mail).length; return { pushed: list.length - n, mailed: mails ? n : 0, failed: [], full: !mails }; } }));
let translate: (contents: string) => { text?: unknown } = () => ({ text: '你好' });
jest.mock('../lib/gemini', () => ({ isAiConfigured: () => true, generateJson: async ({ contents }: any) => translate(contents) }));

import {
    adminAnswerChat, adminChangeChat, adminDeleteChat, adminListChats, adminOpenChat, adminReadChat, adminTranslate, adminWatchChats, lookIntoChat, reachMe, sayInChat,
} from '../controllers/wholesaleChatController';
import { hasChinese, isHere, keepsNumbers, lineOf, saysNothing } from '../domain/wholesaleChat';
import { errorMiddleware } from '../lib/http';
import { mailWaitingChats } from '../services/wholesaleChatNotices';
import { linkOf, readLink } from '../services/wholesaleChats';

jest.setTimeout(60_000);
let pg: Awaited<ReturnType<typeof openPostgres>>;
const NAME = '2026-12-30_wholesale_chats.sql';
beforeAll(async () => {
    pg = await openPostgres();
    await pg.sql('create role anon; create role authenticated; create role service_role; create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);');
    await pg.sql(migration('2026-12-22_wholesale_orders.sql'));
    await pg.sql(migration('2026-12-24_wholesale_orders_loop.sql'));
    await pg.sql(migration(NAME));
    real = pgSupabase(pg.sql);
});
afterAll(() => pg.close());
// What could not be translated is written down; here that is meant to happen.
beforeAll(() => { jest.spyOn(console, 'error').mockImplementation(() => undefined); });
afterAll(() => { jest.restoreAllMocks(); });

const ADMIN = '30000000-0000-4000-8000-000000000001', FORMER = '30000000-0000-4000-8000-000000000002';
beforeEach(async () => {
    await pg.sql('truncate public.wholesale_chats, public.wholesale_messages, public.wholesale_watchers, public.wholesale_orders restart identity cascade');
    pushed.length = delivered.length = 0;
    pushAnswer = 201;
    mails = true;
    translate = () => ({ text: '你好' });
    real.files.clear();
    real.people.clear();
    real.people.set(ADMIN, 'super_admin');
});

const run = (handler: any, req: any = {}) => new Promise<{ status: number; body: any }>(resolve => {
    const res: any = { headersSent: false, code: 200, set() { return this; }, status(c: number) { this.code = c; return this; }, json(body: any) { resolve({ status: this.code, body }); return this; } };
    const full = { method: 'POST', path: '/x', originalUrl: '/x', query: {}, params: {}, body: {}, headers: {}, socket: {}, admin: { id: ADMIN, email: 'a@descu.ai', role: 'super_admin' }, ...req };
    handler(full, res, (err: unknown) => errorMiddleware(err, full, res, () => undefined));
});
let marks = 0;
const mark = () => `mark-${String(++marks).padStart(6, '0')}`;
/** What a browser makes for itself before it asks for the first time. */
let browsers = 0;
const spare = () => `browser-${String(++browsers).padStart(35, '0')}`;
const say = (body: object) => run(sayInChat, { body: { mark: mark(), spare: spare(), language: 'es', ...body } });
const look = (body: object = {}) => run(lookIntoChat, { body: { language: 'es', spare: spare(), ...body } });
const answer = (id: string, body: object) => run(adminAnswerChat, { params: { id }, body: { mark: mark(), ...body } });
const list = (query: object = {}) => run(adminListChats, { query });
const read = (id: string, query: object = {}) => run(adminReadChat, { params: { id }, query });
const change = (id: string, body: object) => run(adminChangeChat, { params: { id }, body });
/** What goes on behind an answer. */
const settle = () => new Promise(done => setTimeout(done, 60));
const begin = async (body: object = {}) => { const { body: { key } } = await say({ text: 'Hola, ¿tienen repisas?', ...body }); const [chat] = (await list()).body.chats; return { key: key as string, id: chat.id as string }; };

const LINES = [
    { code: 'M-96483', title_es: 'Repisa', title_zh: '置物架', pieces: 16, unit_price: 171, total: 2736, depot: '24', cost: 150, sku: 'KK-1' },
    { code: 'M-94748', title_es: 'Repisa grande', title_zh: '大置物架', pieces: 10, unit_price: 364, total: 3640, depot: '24', cost: 320 },
];
const LIST = 'M-96483.16_M-94748.10';
const order = (over: Record<string, unknown> = {}) => {
    const o = { number: '1230-CJ9M', city: 'Veracruz', items: LINES, total: 6376, history: [{ status: 'new', at: '2026-12-31T01:03:00Z', from: 'google.com' }], ...over } as Record<string, unknown>;
    return pg.sql(`insert into public.wholesale_orders (${Object.keys(o).join(', ')}) select ${Object.keys(o).join(', ')} from jsonb_populate_record(null::public.wholesale_orders, $1::jsonb)`, [JSON.stringify(o)]);
};

describe('the tables', () => {
    it('can be made twice, belong to the server alone, and photos have no public address', async () => {
        await pg.sql(migration(NAME));
        const rows = await pg.sql(`select t, r, has_table_privilege(r, 'public.' || t, 'select') as reads from unnest(array['wholesale_chats','wholesale_messages','wholesale_watchers']) t cross join unnest(array['anon','authenticated','service_role']) r`);
        expect(rows).toHaveLength(9);
        for (const { r, reads } of rows) expect(reads).toBe(r === 'service_role');
        expect(await pg.sql("select public from storage.buckets where id = 'mayoreo-chat'")).toEqual([{ public: false }]);
    });
});

describe('a customer writes', () => {
    it('needs no account: the first message begins the conversation, and only the key opens it again', async () => {
        const first = await say({ text: ' Hola, ¿cuánto sale el envío a Puebla? ', city: 'Puebla', shop: 'papeleria', source: 'facebook / grupo', about: 'm-96483' });
        expect(first).toMatchObject({ status: 201, body: { message: { side: 'customer', text: 'Hola, ¿cuánto sale el envío a Puebla?', about: 'M-96483', photo: null, order: null } } });
        const { key } = first.body;
        expect(key).toMatch(/^[\w-]{43}$/);
        expect((await say({ key, text: 'Son 3 cajas' })).body.key).toBeUndefined();
        const news = (await look({ key })).body;
        expect(news.messages.map((m: any) => m.text)).toEqual(['Hola, ¿cuánto sale el envío a Puebla?', 'Son 3 cajas']);
        expect(news).toMatchObject({ unread: 0, contact: '', notices: false, orders: [] });
        expect((await look({ key, after: news.messages[0].id })).body.messages).toHaveLength(1);
        // Somebody else sees nothing, and what is stored does not open it either.
        expect((await look({ key: 'A'.repeat(43) })).body).toMatchObject({ gone: true, messages: [] });
        const [row] = await pg.sql('select * from public.wholesale_chats');
        expect(JSON.stringify(row)).not.toContain(key);
        expect(row).toMatchObject({ city: 'Puebla', shop: 'papeleria', source: 'facebook / grupo', last_text: 'Son 3 cajas' });
    });
    it('the same message sent twice is there once, also when the first answer never arrived', async () => {
        const once = { mark: mark(), spare: spare(), text: 'Hola' };
        const first = await say(once), again = await say(once);
        expect(again.body.message.id).toBe(first.body.message.id);
        expect(again.body.key).toBe(once.spare);
        expect((await list()).body.chats).toHaveLength(1);
        expect((await look({ key: once.spare })).body.messages).toHaveLength(1);
        expect((await say({ ...once, key: once.spare })).body.message.id).toBe(first.body.message.id);
        // The page asks for news without knowing that it has a conversation already.
        expect((await look({ spare: once.spare })).body).toMatchObject({ key: once.spare, messages: [{ text: 'Hola' }] });
    });
    it('what happens at the same moment begins one conversation, not two', async () => {
        const mine = spare();
        const all = await Promise.all([1, 2, 3, 4].map(n => say({ spare: mine, text: `Mensaje ${n}` })));
        expect(all.map(a => a.status)).toEqual([201, 201, 201, 201]);
        expect((await list()).body.chats).toHaveLength(1);
        expect((await look({ key: mine })).body.messages).toHaveLength(4);
    });
    it.each<[string, object]>([
        ['nothing', {}], ['only spaces', { text: '   ' }], ['a book', { text: 'x'.repeat(2001) }], ['a key that is none', { text: 'Hola', key: 'short' }],
        ['the mark of an order', { text: 'Hola', mark: 'order:1230-CJ9M' }], ['a picture that is none', { photo: '<svg>' }],
    ])('refuses %s', async (_what, bad) => {
        expect((await say(bad)).status).toBe(400);
        expect(await pg.sql('select count(*)::int as n from public.wholesale_chats')).toEqual([{ n: 0 }]);
    });
    it('what the page says besides is never worth losing a message for', async () => {
        expect((await say({ text: 'Hola', language: 'fr', shop: 'banco', city: 5, about: '???', source: { a: 1 } })).status).toBe(201);
    });
    it('a photo is drawn anew and kept in the private folder; a file that is none leaves nothing behind', async () => {
        const { default: sharp } = await import('sharp');
        const picture = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#d02060' } }).withExif({ IFD0: { Copyright: 'secret place' } }).png().toBuffer();
        const { body } = await say({ photo: picture.toString('base64') });
        expect(body.message.photo).toMatch(/^https:\/\/files\.test\/mayoreo-chat\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg\?token=x$/);
        const [kept] = [...real.files.values()], meta = await sharp(kept).metadata();
        expect(meta).toMatchObject({ format: 'jpeg', width: 1600, height: 800 });
        expect(kept.includes('secret place')).toBe(false);
        expect((await list()).body.chats[0].last_text).toBe('📷');
        expect((await say({ photo: Buffer.from('not a picture at all').toString('base64') })).status).toBe(400);
        expect(await pg.sql('select count(*)::int as n from public.wholesale_chats')).toEqual([{ n: 1 }]);
    });
    it('leaves a telephone or an e-mail address, and nothing else', async () => {
        const { key, id } = await begin();
        expect((await run(reachMe, { body: { key, contact: '+52 1 222 123 4567' } })).body).toEqual({ contact: '522221234567', notices: false });
        expect((await list({ q: '222 123' })).body.chats).toMatchObject([{ id, contact: '522221234567', contact_kind: 'whatsapp' }]);
        expect((await run(reachMe, { body: { key, contact: 'Ana@Tienda.mx' } })).body.contact).toBe('ana@tienda.mx');
        expect((await run(reachMe, { body: { key, contact: 'mañana te digo' } })).status).toBe(400);
        expect((await run(reachMe, { body: { key: 'B'.repeat(43), contact: '2221234567' } })).status).toBe(404);
    });
});

describe('the desk', () => {
    it('shows who waits longest first, and an answer ends the waiting', async () => {
        const a = await begin({ text: 'Primera' }), second = await say({ text: 'Segunda' });
        expect((await list({ count: 'waiting' })).body).toEqual({ count: 2 });
        expect((await list()).body.chats.map((c: any) => c.last_text)).toEqual(['Primera', 'Segunda']);
        const sent = await answer(a.id, { text: '¡Hola! Sí hay, a $171.', zh: '你好！有货，171。' });
        expect(sent).toMatchObject({ status: 201, body: { message: { side: 'team', text: '¡Hola! Sí hay, a $171.', zh: '你好！有货，171。' }, chat: { waiting_since: null, last_side: 'team' } } });
        expect((await list()).body).toMatchObject({ waiting: 1, chats: [{ last_text: 'Segunda' }, { last_text: '¡Hola! Sí hay, a $171.' }] });
        // The customer hears it, without what is for the team.
        const news = (await look({ key: a.key })).body;
        expect(news.unread).toBe(1);
        expect(news.messages[1]).toEqual({ id: expect.any(Number), side: 'team', text: '¡Hola! Sí hay, a $171.', at: expect.any(String), photo: null, about: null, order: null });
        expect((await look({ key: a.key, read: news.messages[1].id })).body.unread).toBe(0);
        expect((await read(a.id)).body.chat.read_to).toBe(news.messages[1].id);
        expect((await look({ key: second.body.key })).body.messages).toHaveLength(1);
    });
    it('knows how long somebody waits from the first message without an answer', async () => {
        const { key, id } = await begin();
        const [{ waiting_since }] = (await list()).body.chats;
        await say({ key, text: '¿Hola?' });
        expect((await list()).body.chats[0].waiting_since).toBe(waiting_since);
        await change(id, { waiting: false });
        expect((await list()).body).toMatchObject({ waiting: 0, chats: [{ id, status: 'open' }] });
    });
    it('puts away what is done until the customer writes again', async () => {
        const { key, id } = await begin();
        await change(id, { status: 'closed', name: 'Laura', note: 'paga el viernes' });
        expect((await list()).body.chats).toEqual([]);
        expect((await list({ show: 'closed' })).body.chats).toMatchObject([{ name: 'Laura', note: 'paga el viernes', waiting_since: null }]);
        expect((await list({ q: 'viernes' })).body.chats).toHaveLength(1);
        await say({ key, text: 'Ya pagué' });
        expect((await list()).body.chats).toMatchObject([{ id, status: 'open', last_text: 'Ya pagué' }]);
        await change(id, { status: 'closed' });
        await answer(id, { text: '¡Gracias!' });
        expect((await list()).body.chats).toMatchObject([{ id, status: 'open' }]);
    });
    it('never tells the customer what is only for the team', async () => {
        const { key, id } = await begin();
        await change(id, { note: 'cliente difícil' });
        await settle();
        const said = JSON.stringify((await look({ key })).body);
        expect(said).not.toMatch(/difícil|你好|secret/);
        expect((await read(id)).body.messages[0].zh).toBe('你好');
    });
    it('says no to nonsense', async () => {
        const { id } = await begin();
        for (const bad of [{}, { contact: 'x' }, { status: 'gone' }, { waiting: true }]) expect((await change(id, bad)).status).toBe(400);
        expect((await answer(id, { text: ' ' })).status).toBe(400);
        expect((await read('30000000-0000-4000-8000-0000000000ff')).status).toBe(404);
        expect((await run(adminOpenChat, { body: { order: '1230-ZZZZ' } })).status).toBe(404);
    });
    it('deletes a conversation with everything in it', async () => {
        const { default: sharp } = await import('sharp');
        const picture = (await sharp({ create: { width: 20, height: 20, channels: 3, background: '#fff' } }).jpeg().toBuffer()).toString('base64');
        const { key, id } = await begin({ photo: picture });
        expect(real.files.size).toBe(1);
        expect((await run(adminDeleteChat, { params: { id } })).body).toEqual({ success: true });
        expect(real.files.size).toBe(0);
        expect(await pg.sql('select count(*)::int as n from public.wholesale_messages')).toEqual([{ n: 0 }]);
        expect((await look({ key })).body.gone).toBe(true);
    });
});

describe('an order', () => {
    it('sent from the page begins a conversation by itself, and shows how it goes on', async () => {
        await order();
        const { body } = await look({ order: { number: '1230-CJ9M', list: LIST }, contact: '229 123 4567' });
        expect(body).toMatchObject({ known: true, key: expect.any(String), messages: [{ order: '1230-CJ9M', side: 'customer', text: '' }], orders: [{ number: '1230-CJ9M', status: 'new', products: 2, pieces: 26, goods: 6376, shipping: null }] });
        expect(JSON.stringify(body)).not.toMatch(/KK-1|"cost"|320/);
        expect((await list()).body).toMatchObject({ waiting: 1, chats: [{ order_number: '1230-CJ9M', city: 'Veracruz', contact: '522291234567', last_text: 'Pedido 1230-CJ9M', last_order: true }], orders: [{ number: '1230-CJ9M', goods: 6376 }] });
        // The same order again changes nothing.
        expect((await look({ key: body.key, order: { number: '1230-CJ9M', list: LIST } })).body.messages).toHaveLength(1);
        // Somebody works on it in the orders: nobody waits here any more.
        await pg.sql("update public.wholesale_orders set status = 'confirmed', shipping = 900");
        expect((await list()).body).toMatchObject({ waiting: 0, chats: [{ waiting_since: null }] });
        expect((await look({ key: body.key })).body.orders).toMatchObject([{ status: 'confirmed', shipping: 900, total: 7276 }]);
    });
    it('is only shown to whoever knows what is on it', async () => {
        await order();
        for (const wrong of [{ number: '1230-CJ9M', list: 'M-11111.1' }, { number: '1230-CJ9M', list: '' }]) expect((await look({ order: wrong })).body).toMatchObject({ known: false, messages: [], orders: [] });
        expect(await pg.sql('select count(*)::int as n from public.wholesale_chats')).toEqual([{ n: 0 }]);
    });
    it('begins one conversation, also when the page says it twice or the answer gets lost', async () => {
        await order();
        const mine = spare(), sent = { number: '1230-CJ9M', list: LIST };
        const [one, two] = await Promise.all([look({ spare: mine, order: sent }), look({ spare: mine, order: sent, left: true })]);
        expect([one.body.key, two.body.key]).toEqual([mine, mine]);
        expect((await look({ spare: mine, order: sent })).body).toMatchObject({ known: true, key: mine, messages: [{ order: '1230-CJ9M' }] });
        expect((await list()).body.chats).toHaveLength(1);
    });
    it('the team opens one conversation about it, however often somebody presses', async () => {
        await order();
        const opened = await Promise.all([1, 2, 3].map(() => run(adminOpenChat, { body: { order: '1230-CJ9M' } })));
        expect(new Set(opened.map(o => o.body.id)).size).toBe(1);
        await answer(opened[0].body.id, { text: 'Ya lo revisé' });
        const back = (await look({ order: { number: '1230-CJ9M', list: LIST } })).body;
        expect(back.messages.map((m: any) => m.text)).toEqual(['', 'Ya lo revisé']);
        expect(back.unread).toBe(1);
        expect((await list()).body.chats).toHaveLength(1);
    });
    it('an answer written before the customer comes back waits for them', async () => {
        await order();
        const { body: { id } } = await run(adminOpenChat, { body: { order: '1230-CJ9M' } });
        expect((await run(adminOpenChat, { body: { order: '1230-CJ9M' } })).body.id).toBe(id);
        expect((await list()).body).toMatchObject({ waiting: 0, chats: [{ id, opened: false, city: 'Veracruz', source: 'google.com' }] });
        await answer(id, { text: '¡Hola! Ya vi tu pedido.' });
        const { body } = await look({ order: { number: '1230-CJ9M', list: LIST } });
        expect(body).toMatchObject({ unread: 1, known: true, messages: [{ order: '1230-CJ9M' }, { side: 'team', text: '¡Hola! Ya vi tu pedido.' }] });
        expect((await list()).body).toMatchObject({ waiting: 0, chats: [{ id, opened: true }] });
        await settle();
        expect(delivered).toEqual([]);
    });
    it('comes together with what the customer had already written', async () => {
        await order();
        const { key, id } = await begin();
        const { body: { id: other } } = await run(adminOpenChat, { body: { order: '1230-CJ9M' } });
        await change(other, { note: 'llamar' });
        await answer(other, { text: '¡Hola! Ya vi tu pedido.' });
        const { body } = await look({ key, order: { number: '1230-CJ9M', list: LIST } });
        expect(body.key).toBeUndefined();
        expect(body.messages.map((m: any) => m.text || m.order)).toEqual(['Hola, ¿tienen repisas?', '1230-CJ9M', '¡Hola! Ya vi tu pedido.']);
        expect((await list()).body.chats).toMatchObject([{ id, note: 'llamar', order_number: '1230-CJ9M' }]);
    });
});

describe('a link the team sends', () => {
    it('opens the conversation on another phone, for thirty days', async () => {
        const { key, id } = await begin(), { link } = (await read(id)).body;
        const other = (await look({ link })).body;
        expect(other.messages).toHaveLength(1);
        expect(other.key).not.toBe(key);
        for (const k of [key, other.key]) expect((await look({ key: k })).body.messages).toHaveLength(1);
        // Begun on this phone, but the answer got lost; then the link is opened.
        const lost = spare();
        await say({ spare: lost, text: '¿Hola?' });
        expect((await look({ spare: lost, link })).body).toMatchObject({ key: lost, messages: [{ text: 'Hola, ¿tienen repisas?' }] });
        expect((await look({ key: lost })).body.messages).toHaveLength(1);
        // Whoever has it already gets no other key.
        expect((await look({ key, link })).body.key).toBeUndefined();
        expect(link.length).toBeLessThan(60);
        expect(readLink(link)).toBe(id);
        expect(readLink(link, Date.now() + 31 * 86_400_000)).toBeNull();
        for (const bad of [link.slice(0, -1), link.replace(/.$/, (x: string) => (x === 'A' ? 'B' : 'A')), linkOf(id).replace(/^./, (x: string) => (x === 'A' ? 'B' : 'A')), '']) expect(readLink(bad)).toBeNull();
        expect((await look({ link: `${link}x` })).body.messages).toEqual([]);
    });
});

describe('telling people', () => {
    const push = { address: 'https://fcm.googleapis.com/fcm/send/1', keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } };
    it('the team hears of a message in Chinese, on the devices of those who asked for it and still work here', async () => {
        await run(adminWatchChats, { body: { on: true } });
        await pg.sql(`insert into public.wholesale_watchers (user_id) values ('${FORMER}')`);
        expect((await list()).body.watching).toBe(true);
        translate = () => ({ text: '到普埃布拉运费多少？' });
        const { id } = await begin({ text: '¿Cuánto sale el envío a Puebla?', contact: '222 123 4567' });
        await settle();
        expect(delivered).toHaveLength(1);
        expect(delivered[0]).toMatchObject({ userId: ADMIN, path: `/admin/mayoreo-chats/${id}`, mail: false, say: { zh: { title: '批发客人：222 123 4567', text: '到普埃布拉运费多少？' } } });
        await run(adminWatchChats, { body: { on: false } });
        await say({ text: 'Hola' });
        await settle();
        expect(delivered).toHaveLength(1);
    });
    it('a new order says what it is', async () => {
        await run(adminWatchChats, { body: { on: true } });
        await order();
        await look({ order: { number: '1230-CJ9M', list: LIST } });
        await settle();
        expect(delivered.map(d => d.say.zh)).toMatchObject([{ title: '新批发单 1230-CJ9M', text: 'Veracruz · 2 种 26 件 · MX$6,376' }]);
    });
    it('the customer hears of an answer with the page closed, not while they look at it', async () => {
        const { key, id } = await begin();
        expect((await run(reachMe, { body: { key, push } })).body.notices).toBe(true);
        expect((await run(reachMe, { body: { key, push: { ...push, address: 'https://evil.example/x' } } })).status).toBe(400);
        await answer(id, { text: 'Uno' });
        await settle();
        expect(pushed).toEqual([]);
        await look({ key, left: true });
        await answer(id, { text: 'Dos' });
        await settle();
        expect(pushed).toMatchObject([{ to: push.address, title: 'DESCU Mayoreo', body: 'Dos', url: '/mayoreo?chat=1' }]);
        expect(JSON.stringify((await list()).body)).not.toContain('fcm.googleapis');
        pushAnswer = 410;
        await answer(id, { text: 'Tres' });
        await settle();
        expect((await list()).body.chats[0].notices).toBe(false);
    });
    it('an e-mail tells the team of whoever has waited for some minutes, once for each wait', async () => {
        const MINUTE = 60_000, ago = (id: string, minutes: number) => pg.sql(`update public.wholesale_chats set waiting_since = now() - make_interval(mins => ${minutes}) where id = '${id}'`), mailed = () => delivered.filter(d => d.mail);
        await run(adminWatchChats, { body: { on: true } });
        const { id, key } = await begin();
        await settle();
        expect(await mailWaitingChats()).toEqual({ waiting: 0, mailed: 0 });
        await ago(id, 5);
        await pg.sql(`update public.wholesale_chats set contact = '522291234567', contact_kind = 'whatsapp' where id = '${id}'`);
        // Nobody could be written to: the next run tries again.
        mails = false;
        expect(await mailWaitingChats()).toEqual({ waiting: 1, mailed: 0 });
        mails = true;
        delivered.length = 0;
        expect(await mailWaitingChats()).toEqual({ waiting: 1, mailed: 1 });
        expect(mailed()[0]).toMatchObject({ userId: ADMIN, push: false, path: `/admin/mayoreo-chats/${id}`, say: { es: { title: '有批发客人在等回复', button: '去回复' } } });
        expect(mailed()[0].lines('es')).toEqual(['229 123 4567: 你好']);
        expect(await mailWaitingChats()).toEqual({ waiting: 0, mailed: 0 });
        // Answered, and the customer writes again: that is a new wait.
        await answer(id, { text: 'Sí hay' });
        expect((await list()).body.waiting).toBe(0);
        await say({ key, text: '¿Y de cinco niveles?' });
        await settle();
        expect(await mailWaitingChats(Date.now() + 3 * MINUTE)).toEqual({ waiting: 0, mailed: 0 });
        expect(await mailWaitingChats(Date.now() + 5 * MINUTE)).toEqual({ waiting: 1, mailed: 1 });
    });
    it('an order somebody works on is no reason for an e-mail, and who switched it off gets none', async () => {
        await run(adminWatchChats, { body: { on: true, language: 'es' } });
        await order();
        await look({ order: { number: '1230-CJ9M', list: LIST } });
        await settle();
        delivered.length = 0;
        const later = Date.now() + 10 * 60_000;
        expect(await mailWaitingChats(later)).toEqual({ waiting: 1, mailed: 1 });
        expect(delivered[0].lines('es')).toEqual(['1230-CJ9M: Pedido 1230-CJ9M']);
        await pg.sql(`update public.wholesale_chats set told_at = null; update public.wholesale_orders set status = 'confirmed'`);
        expect(await mailWaitingChats(later)).toEqual({ waiting: 0, mailed: 0 });
        await pg.sql(`update public.wholesale_orders set status = 'new'; update public.wholesale_chats set waiting_since = now()`);
        await run(adminWatchChats, { body: { on: false } });
        expect(await mailWaitingChats(later)).toEqual({ waiting: 1, mailed: 0 });
    });

    it('without a translation the message goes out as it is, and can be translated later', async () => {
        await run(adminWatchChats, { body: { on: true } });
        translate = () => { throw new Error('busy'); };
        const { id } = await begin({ text: 'Quiero 24 piezas' });
        await settle();
        expect(delivered[0].say.zh.text).toBe('Quiero 24 piezas');
        const [m] = (await read(id)).body.messages;
        expect(m.zh).toBeNull();
        expect((await run(adminTranslate, { body: { text: m.text, to: 'zh', message: m.id } })).status).toBe(502);
        translate = () => ({ text: '我要 24 件' });
        expect((await run(adminTranslate, { body: { text: m.text, to: 'zh', message: m.id } })).body).toEqual({ text: '我要 24 件', sure: true });
        expect((await read(id)).body.messages[0].zh).toBe('我要 24 件');
        expect((await list()).body.chats[0].last_zh).toBe('我要 24 件');
    });
});

describe('words', () => {
    it('a price that changed on the way is noticed', async () => {
        translate = () => ({ text: 'Son $1,884 con envío, 2 paquetes' });
        expect((await run(adminTranslate, { body: { text: '含运费 1884，2 个包裹', to: 'es' } })).body).toEqual({ text: 'Son $1,884 con envío, 2 paquetes', sure: true });
        translate = () => ({ text: 'Son $1,848 con envío' });
        expect((await run(adminTranslate, { body: { text: '含运费 1884', to: 'es' } })).body.sure).toBe(false);
        translate = () => ({ text: 'Son 仓库' });
        expect((await run(adminTranslate, { body: { text: '仓库', to: 'es' } })).body.sure).toBe(false);
        translate = () => ({});
        expect((await run(adminTranslate, { body: { text: '你好', to: 'es' } })).status).toBe(502);
    });
    it('numbers, however they are written', () => {
        for (const [a, b] of [['MX$7,376', '7376 比索'], ['0.5 kg', '0.5 公斤'], ['1230-CJ9M', '订单 1230-CJ9M'], ['3 días.', '3 天'], ['12, 24 y 36', '12、24、36'], ['Hola', '你好']]) expect(keepsNumbers(a, b)).toBe(true);
        for (const [a, b] of [['2 y 2', '2'], ['1,884', '1,88'], ['15', '5'], ['300', '3,000']]) expect(keepsNumbers(a, b)).toBe(false);
    });
    it('small things', () => {
        expect(saysNothing('https://descu.ai/mayoreo/M-1 👍 24')).toBe(true);
        expect(saysNothing('ok')).toBe(false);
        expect(hasChinese('Hola')).toBe(false);
        expect(hasChinese('你好')).toBe(true);
        expect(lineOf({ text: 'a\n b', photo: null, order: null })).toBe('a b');
        expect(isHere(null)).toBe(false);
        expect(isHere(new Date().toISOString())).toBe(true);
    });
});
