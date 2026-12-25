import type { Conversation, Order } from '@/types';
import { chatState, waitingCount } from '../chatState';
import { bestOffer, chatRows } from '../chatRows';
import { chatTag, isUnanswered, previewText, shortTime, whyEnded, type Words } from '../chatWords';

const DAY = 86_400_000, now = Date.parse('2026-12-25T18:00:00Z'), FAR = '2999-01-01T00:00:00Z';
const chat = (id: string, over: Record<string, unknown> = {}): Conversation => ({
    id, otherUser: { id: 'x', name: 'Laura' }, productId: 'p', productTitle: 'Termo', productImage: '', buyerId: 'x', sellerId: 'me', messages: [],
    lastMessageTime: now - DAY, unreadCount: 0, product: { status: 'active', currency: 'MXN' }, ...over,
    lastMessage: over.lastMessage === null ? null : { text: 'Hola', senderId: 'x', messageType: 'text', createdAt: (over.lastMessageTime as number) ?? now - DAY, ...(over.lastMessage as object) },
}) as unknown as Conversation;
const order = (over: Partial<Order> = {}): Order => ({ id: 'o', product_id: 'p', buyer_id: 'x', seller_id: 'me', order_type: 'shipping', payment_method: 'online', status: 'shipped', closes_at: FAR, created_at: '2026-12-01T00:00:00Z', ...over }) as Order;
const words = (language: Words['language'] = 'es'): Words => ({ c: (es, en, zh) => (language === 'zh' ? zh : language === 'en' ? en : es), t: k => k, language, locale: 'es-MX', money: n => `MX$${n}` });
const state = (c: Conversation, o?: Order) => chatState(c, o, 'me', now);

describe('whether a chat is still going on', () => {
    it('an unread message waits, whatever became of the thing', () => {
        expect(state(chat('1', { unreadCount: 1, product: { status: 'sold' } }))).toEqual({ ended: null, waits: true });
        expect(state(chat('1'))).toEqual({ ended: null, waits: false });
    });
    it('what is over leaves the list by itself, and says why', () => {
        expect(state(chat('1', { product: { status: 'sold' } })).ended).toBe('sold');
        expect(state(chat('1', { product: { status: 'gone' } })).ended).toBe('gone');
        expect(state(chat('1', { lastMessageTime: now - 31 * DAY, unreadCount: 2 }))).toEqual({ ended: 'quiet', waits: false });
        expect(state(chat('1', { lastMessage: null })).ended).toBe('empty');
        expect(state(chat('1'), order({ status: 'completed' })).ended).toBe('done');
        expect(state(chat('1', { lastMessage: { messageType: 'order_status' } }), order({ status: 'refunded' })).ended).toBe('refunded');
        // They go on talking after a cancelled order: it stays for a week.
        expect(state(chat('1'), order({ status: 'cancelled' })).ended).toBeNull();
        expect(state(chat('1', { lastMessageTime: now - 8 * DAY }), order({ status: 'cancelled' })).ended).toBe('cancelled');
    });
    it('a deal in progress stays, however long nobody writes', () => {
        expect(state(chat('1', { lastMessageTime: now - 40 * DAY, product: { status: 'sold' } }), order())).toEqual({ ended: null, waits: false });
        expect(state(chat('1'), order({ status: 'paid' }))).toEqual({ ended: null, waits: true });
        // Not loaded with the orders, but the chat knows that there is one.
        expect(state(chat('1', { product: { status: 'sold' }, orderStatus: 'paid' })).ended).toBeNull();
    });
    it('hidden is the reason only when there is no other', () => {
        expect(state(chat('1', { hidden: true, unreadCount: 3 }))).toEqual({ ended: 'hidden', waits: false });
        expect(state(chat('1', { hidden: true, product: { status: 'sold' } })).ended).toBe('sold');
    });
    it('an open offer waits for whoever has to answer it', () => {
        const offer = (status: string, over = false) => ({ offer: { id: 'n', status, price: 180, counter: 200, over } });
        expect(state(chat('1', offer('pending'))).waits).toBe(true);
        expect(state(chat('1', offer('pending', true))).waits).toBe(false);
        expect(state(chat('1', offer('countered'))).waits).toBe(false);
        expect(state(chat('1', { ...offer('countered'), buyerId: 'me', sellerId: 'x' })).waits).toBe(true);
    });
    it('the number in the menu counts each thing once', () => {
        const paid = order({ status: 'paid' }), other = order({ id: 'o2', status: 'paid' });
        const chats = [chat('1', { orderId: 'o', unreadCount: 2 }), chat('2', { unreadCount: 1 }), chat('3')];
        expect(waitingCount(chats, [paid], 'me', now)).toBe(2);
        expect(waitingCount(chats, [paid, other], 'me', now)).toBe(3);
    });
});

describe('rows', () => {
    const who = (id: string) => ({ otherUser: { id, name: id } });
    it('what I sell is one row for each thing, what I buy one for each seller', () => {
        const { live, ended } = chatRows([
            chat('1', { ...who('laura'), unreadCount: 1, lastMessageTime: now - 3 * DAY }), chat('2', who('diego')), chat('3', { ...who('ana'), productId: 'q', buyerId: 'me', sellerId: 'ana' }), chat('4', { ...who('ana'), productId: 'r', buyerId: 'me', sellerId: 'ana', lastMessageTime: now - 2 * DAY }),
            chat('5', { ...who('ivan'), product: { status: 'sold' }, lastMessageTime: now }), chat('6', { ...who('hugo'), hidden: true, lastMessageTime: now - 9 * DAY }), chat('7', { ...who('sofia'), lastMessage: null }),
        ], [], 'me', now);
        expect(live.map(r => [r.id, r.chats.map(c => c.chat.id), r.unread, r.waits])).toEqual([['s:p', ['1', '2'], 1, 1], ['b:ana', ['3', '4'], 0, 0]]);
        // Together as well; hidden by hand first. A chat somebody opened without writing is nothing to see.
        expect(ended.map(r => [r.id, r.chats.map(one => [one.chat.id, one.ended])])).toEqual([['s:p', [['6', 'hidden'], ['5', 'sold']]]]);
        // The same thing can stand in both lists: with those who still ask, and with those who are done.
        expect(ended[0]).toMatchObject({ unread: 0, waits: 0 });
    });
    it('knows the best open offer', () => {
        const offer = (price: number, status = 'pending', over = false) => ({ offer: { id: 'n', status, price, counter: null, over } });
        const { live } = chatRows([chat('1', offer(180)), chat('2', offer(210, 'pending', true)), chat('3', offer(195, 'accepted')), chat('4', offer(300, 'rejected'))], [], 'me', now);
        expect(bestOffer(live[0])).toBe(195);
    });
});

describe('what a row says', () => {
    const tag = (c: Conversation, o?: Order, language: Words['language'] = 'es') => chatTag({ chat: c, order: o, waits: false, ended: null }, 'me', words(language));
    it('the deal comes before the offer, the offer before the open question', () => {
        const offered = chat('1', { offer: { id: 'n', status: 'pending', price: 180, counter: null, over: false } });
        expect(tag(offered, order({ status: 'paid' }))).toEqual({ text: 'Pagado: envíalo', hot: true });
        expect(tag(offered)).toEqual({ text: 'Ofrece MX$180', hot: true });
        expect(tag(chat('1'))).toEqual({ text: 'Sin contestar', hot: false });
        expect(tag(chat('1', { lastMessage: { senderId: 'me' } }))).toBeNull();
    });
    it('every running order has a word for both sides, in three languages', () => {
        for (const status of ['pending_payment', 'paid', 'escrow_held', 'meetup_arranged', 'shipped', 'delivered', 'disputed'] as const) for (const order_type of ['shipping', 'meetup'] as const) for (const language of ['es', 'en', 'zh'] as const) {
            for (const [buyer_id, seller_id] of [['x', 'me'], ['me', 'x']]) expect(tag(chat('1'), order({ status, order_type, buyer_id, seller_id }), language)?.text).toBeTruthy();
        }
    });
    it('a card says what happened', () => {
        const said = (messageType: string, content: object, role: 'buyer' | 'seller' = 'seller') => previewText({ text: 'x', senderId: 'x', messageType, createdAt: 0, content: JSON.stringify(content) }, role, words());
        expect(said('price_negotiation', { proposedPrice: 180, status: 'pending' })).toBe('Oferta: MX$180');
        expect(said('price_negotiation', { proposedPrice: 180, status: 'expired' })).toBe('Venció la oferta de MX$180');
        expect(said('price_negotiation_response', { proposedPrice: 180, counterPrice: 200, status: 'countered' })).toBe('Contraoferta: MX$200');
        expect(said('order_status', { eventType: 'created' })).toBe('Lo quieren comprar');
        expect(said('order_status', { eventType: 'created' }, 'buyer')).toBe('Pedido hecho');
        expect(said('order_status', { eventType: 'from the future' })).toBe('chat.preview.order_update');
        expect(previewText({ text: 'x', senderId: 'x', messageType: 'price_negotiation', createdAt: 0, content: '{broken' }, 'seller', words())).toBe('chat.preview.offer');
    });
    it('an order card or a note of the system is not a question that waits', () => {
        expect(isUnanswered(chat('1'), 'me')).toBe(true);
        expect(isUnanswered(chat('1', { lastMessage: { messageType: 'order_status' } }), 'me')).toBe(false);
        expect(isUnanswered(chat('1', { lastMessage: { senderId: 'system' } }), 'me')).toBe(false);
    });
    it('gives a reason for everything that is over, and a short time', () => {
        for (const end of ['hidden', 'done', 'cancelled', 'refunded', 'sold', 'gone', 'quiet', 'empty'] as const) for (const l of ['es', 'en', 'zh'] as const) expect(whyEnded(end, words(l))).toBeTruthy();
        const noon = new Date(2026, 11, 25, 12);
        expect(shortTime(new Date(2026, 11, 25, 9, 5).getTime(), 'en-US', noon)).toBe('09:05 AM');
        expect(shortTime(new Date(2026, 11, 22, 9, 5).getTime(), 'en-US', noon)).toBe('Tue');
        expect(shortTime(new Date(2026, 8, 4).getTime(), 'en-US', noon)).toBe('Sep 4');
        expect(shortTime(0, 'en-US', noon)).toBe('');
    });
});
