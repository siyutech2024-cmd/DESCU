process.env.SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'a secret that only the server has';
import { db, postgres, resetDb } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));
const pushed: any[] = [];
let answer = 201;
// Shaped like the library: named exports, no default one.
jest.mock('web-push', () => ({ __esModule: true, sendNotification: async (to: any, body: string, how: any) => { pushed.push({ to: to.endpoint, ...JSON.parse(body), how }); if (answer >= 300) throw Object.assign(new Error('gone'), { statusCode: answer }); } }), { virtual: true });

import { deliver, type Delivery } from '../services/noticeDelivery';
import { createNotifications } from '../services/notificationService';
import { notifyOrderStatus } from '../services/orderNotificationService';
import { addDevice, getSettings, isPushAddress, putSettings, removeDevice, stopMails } from '../controllers/noticeSettingsController';
import { mailHtml, mailText, subjectOf } from '../domain/noticeMail';
import { isStopKey, pushKeys, stopKey } from '../lib/noticeKeys';

const BUYER = '30000000-0000-4000-8000-000000000001', SELLER = '30000000-0000-4000-8000-000000000002';
const mails: any[] = [];
let mailStatus = 200;
beforeEach(() => {
    postgres.ids = true;
    process.env.RESEND_API_KEY = 're_test';
    mails.length = pushed.length = 0; mailStatus = 200; answer = 201;
    global.fetch = (async (url: string, init: any) => { mails.push({ url, headers: init.headers, ...JSON.parse(init.body) }); return new Response(JSON.stringify({ message: 'The descu.ai domain is not verified' }), { status: mailStatus }); }) as any;
    resetDb({
        users: [{ id: BUYER, name: 'Ana', email: 'ana@x.mx' }, { id: SELLER, name: 'Linda', email: 'linda@x.mx' }],
        push_devices: [{ id: 'd1', user_id: SELLER, kind: 'web', address: 'https://fcm.googleapis.com/fcm/send/1', keys: { p256dh: 'p', auth: 'a' } }],
        notice_settings: [], notice_log: [], notifications: [], messages: [], conversations: [], order_timeline: [], sellers: [],
        products: [{ id: 'p', title: 'Lentes "vintage" <b>', images: ['a.webp'] }],
        orders: [{ id: 'o', product_id: 'p', buyer_id: BUYER, seller_id: SELLER, status: 'paid', order_type: 'shipping', payment_method: 'online', payment_captured: true, total_amount: 522.5, platform_fee: 22.5, seller_fee: 27.5, currency: 'MXN', closes_at: '2026-12-30T18:00:00Z', product: { id: 'p', title: 'Lentes "vintage" <b>', images: ['a.webp'] } }],
    });
});
afterAll(() => { delete process.env.RESEND_API_KEY; postgres.ids = false; });
const settle = () => new Promise(done => setTimeout(done, 20));
const say = (text: string) => ({ title: `T ${text}`, text, button: 'B' });
const one = (d: Partial<Delivery> = {}): Delivery => ({ userId: SELLER, kind: 'order_event', path: '/orders?id=o', say: { es: say('es'), en: say('en'), zh: say('zh') }, mail: true, ...d });

describe('taking a notice to a person', () => {
    it('goes to the browser and by e-mail, in their language', async () => {
        db.notice_settings.push({ user_id: SELLER, email: true, push: true, language: 'zh' });
        expect(await deliver([one({ product: 'Lentes', tag: 'order:o' })])).toEqual({ pushed: 1, mailed: 1, failed: [], full: false });
        expect(pushed[0]).toMatchObject({ title: 'T zh', body: 'Lentes\nzh', url: '/orders?id=o', tag: 'order:o', how: { vapidDetails: { subject: 'https://descu.ai', publicKey: pushKeys()!.publicKey } } });
        expect(mails[0]).toMatchObject({ url: 'https://api.resend.com/emails', from: 'DESCU <avisos@descu.ai>', to: ['linda@x.mx'], subject: 'T zh: Lentes', reply_to: 'ventas@descu.ai' });
        expect(mails[0].headers['List-Unsubscribe']).toBe(`<https://descu.ai/api/notices/stop?u=${SELLER}&k=${stopKey(SELLER)}>`);
        expect(mails[0].html).toContain('lang="zh"');
        expect(db.notice_log.map(l => l.channel)).toEqual(['push', 'email']);
    });
    it('not where they do not want it, and not at all where nothing is set up', async () => {
        db.notice_settings.push({ user_id: SELLER, email: false, push: false, language: 'es' });
        expect(await deliver([one()])).toMatchObject({ pushed: 0, mailed: 0 });
        db.notice_settings.length = 0;
        delete process.env.RESEND_API_KEY;
        expect(await deliver([one()])).toMatchObject({ pushed: 1, mailed: 0, failed: [] });
        expect(mails).toEqual([]);
    });
    it('forgets a browser that is gone, keeps one that is only busy', async () => {
        answer = 503;
        await deliver([one()]);
        expect(db.push_devices).toHaveLength(1);
        answer = 410;
        await deliver([one()]);
        expect(db.push_devices).toEqual([]);
    });
    it('stops at the daily limit, small news first', async () => {
        process.env.MAIL_DAILY_MAX = '3';
        db.notice_log.push(...[1, 2].map(id => ({ id, channel: 'email', created_at: new Date().toISOString() })));
        expect(await deliver([one({ minor: true })])).toMatchObject({ mailed: 0, full: true });
        expect(await deliver([one(), one({ path: '/x' })])).toMatchObject({ mailed: 1, full: true });
        delete process.env.MAIL_DAILY_MAX;
    });
    it('a refusal of the mail service is said and stops nothing', async () => {
        mailStatus = 403;
        expect(await deliver([one(), one({ userId: BUYER })])).toMatchObject({ mailed: 0, failed: ['The descu.ai domain is not verified', 'The descu.ai domain is not verified'] });
    });
});

describe('an order event', () => {
    it('is a card in the chat, a notice for the seller and a receipt for the buyer', async () => {
        await notifyOrderStatus('o', 'paid', {}, BUYER);
        await settle();
        expect(db.conversations).toHaveLength(1);
        expect(db.messages[0]).toMatchObject({ sender_id: BUYER, message_type: 'order_status', text: 'Pago recibido', is_read: false });
        expect(JSON.parse(db.messages[0].content)).toMatchObject({ eventType: 'paid', orderId: 'o', amount: 522.5, net: 472.5, noAccount: true, until: '2026-12-30T18:00:00Z', buyerId: BUYER, sellerId: SELLER });
        expect(db.notifications.map(n => [n.user_id, n.title, n.data.role])).toEqual([[SELLER, 'Pago recibido', 'seller']]);
        expect(pushed.map(p => p.url)).toEqual(['/orders?id=o']);
        expect(mails.map(m => [m.to[0], m.subject]).sort()).toEqual([['ana@x.mx', 'Pago recibido: Lentes "vintage" <b>'], ['linda@x.mx', 'Pago recibido: Lentes "vintage" <b>']]);
        expect(mails.find(m => m.to[0] === 'ana@x.mx').text).toContain('Guardamos tu pago de MX$522.50');
        expect(mails.find(m => m.to[0] === 'linda@x.mx').text).toContain('Falta tu cuenta para depositarte');
        // The picture is a JPEG of ours: mail programs do not show WebP.
        expect(mails[0].html).toContain('https://descu.ai/foto/p-chica.jpg');
        expect(mails[0].html).not.toContain('<b>"');
    });
    it('by itself or by support it comes from nobody and waits for both; a quiet one is no card', async () => {
        await notifyOrderStatus('o', 'refunded', { reason: 'not_shipped' }, null);
        await notifyOrderStatus('o', 'completed', {}, 'an-admin');
        await notifyOrderStatus('o', 'payout_sent', {}, 'an-admin');
        await notifyOrderStatus('o', 'no_such_event');
        expect(db.messages.map(m => [m.sender_id, JSON.parse(m.content).eventType])).toEqual([['system', 'refunded'], ['system', 'completed']]);
        expect(db.notifications.filter(n => n.data.event === 'payout_sent').map(n => n.user_id)).toEqual([SELLER]);
    });
});

describe('notices with facts instead of sentences', () => {
    it('get a Spanish title for the versions that are out, and lead to their place', async () => {
        await createNotifications([{ userId: SELLER, type: 'offer_event', body: 'Lentes', productId: 'p', conversationId: 'c', data: { event: 'proposed', role: 'seller', price: 180, currency: 'MXN', productTitle: 'Lentes' } }]);
        await settle();
        expect(db.notifications[0]).toMatchObject({ title: 'Te ofrecen MX$180', body: 'Lentes', related_conversation_id: 'c' });
        expect(pushed[0]).toMatchObject({ title: 'Te ofrecen MX$180', url: '/chat/c', tag: 'chat:c' });
        expect(mails).toHaveLength(1);
    });
});

describe('the letter itself', () => {
    it('is safe and complete', () => {
        const m = { lang: 'es' as const, title: 'Hola', text: 'A & B', product: '<script>', image: 'http://x/y.jpg', button: 'Ver', url: 'https://descu.ai/?a=1&b=2', stopUrl: 'https://descu.ai/stop', lines: ['Ana: "hola"'] };
        const html = mailHtml(m);
        expect(html).toContain('A &amp; B');
        expect(html).toContain('&lt;script&gt;');
        expect(html).not.toContain('http://x/y.jpg');
        expect(html).toContain('Ana: &quot;hola&quot;');
        expect(mailText(m)).toContain('Ver: https://descu.ai/?a=1&b=2');
        expect(subjectOf({ title: 'T', product: 'x'.repeat(200) }).length).toBeLessThanOrEqual(90);
    });
});

describe('how somebody wants to be told', () => {
    const run = async (handler: any, req: any) => new Promise<{ code: number; body: any }>((resolve, reject) => {
        const res: any = { code: 200, status(c: number) { this.code = c; return this; }, set() { return this; }, type() { return this; }, json(body: any) { resolve({ code: this.code, body }); }, send(body: any) { resolve({ code: this.code, body }); } };
        handler({ user: { id: SELLER, email: 'linda@x.mx' }, query: {}, body: {}, method: 'GET', ...req }, res, reject);
    });
    const web = { kind: 'web', address: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } };
    it('is on until they say otherwise', async () => {
        expect((await run(getSettings, {})).body).toMatchObject({ email: true, push: true, language: null, canMail: true, publicKey: pushKeys()!.publicKey });
        await run(putSettings, { body: { language: 'zh' } });
        await run(putSettings, { body: { push: false } });
        expect(db.notice_settings).toEqual([expect.objectContaining({ user_id: SELLER, language: 'zh', push: false })]);
        await expect(run(putSettings, { body: {} })).rejects.toMatchObject({ status: 400 });
    });
    it('a browser belongs to whoever is signed in on it, and only real push services are called', async () => {
        await run(addDevice, { body: web });
        await run(addDevice, { body: web, user: { id: BUYER } });
        expect(db.push_devices.filter(d => d.address === web.address).map(d => d.user_id)).toEqual([BUYER]);
        await run(removeDevice, { body: { address: web.address } });
        expect(db.push_devices.some(d => d.address === web.address)).toBe(true);
        for (const good of [web.address, 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://db5p.notify.windows.com/w/?token=x']) expect(isPushAddress(good)).toBe(true);
        for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.mx/x', 'https://localhost/x', 'https://push.apple.com.evil.mx', 'https://fcm.googleapis.com:8443/x', 'x']) expect(isPushAddress(bad)).toBe(false);
        await expect(run(addDevice, { body: { ...web, address: 'https://evil.example/x' } })).rejects.toMatchObject({ status: 400 });
    });
    it('the link in the mail asks first, needs no sign-in and fits one person only', async () => {
        const link = (user: string, key: string, method = 'GET', more = {}) => run(stopMails, { query: { u: user, k: key, ...more }, method });
        expect((await link(SELLER, stopKey(SELLER))).body).toContain('¿Dejar de recibir correos?');
        expect(db.notice_settings).toEqual([]);
        expect((await link(SELLER, stopKey(SELLER), 'POST')).body).toContain('Listo, ya no te mandamos correos.');
        expect(db.notice_settings[0]).toMatchObject({ user_id: SELLER, email: false });
        await link(SELLER, stopKey(SELLER), 'POST', { on: '1' });
        expect(db.notice_settings[0].email).toBe(true);
        expect((await link(BUYER, stopKey(SELLER), 'POST')).code).toBe(400);
        expect((await link('x', 'y')).code).toBe(400);
        expect(isStopKey(SELLER, '')).toBe(false);
    });
});
