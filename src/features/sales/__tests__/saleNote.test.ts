import { needsAnswer, saleNote } from '../saleNote';

const now = Date.UTC(2026, 11, 21);
const listing = (over = {}) => ({ id: 'p', price: 80, currency: 'MXN', status: 'active', paused: false, createdAt: now - 3 * 86_400_000, views: 0, ...over }) as any;
const none = { userId: 'me', orders: [], conversations: [], now };
const chat = (type: string, over = {}) => ({ id: 'c', productId: 'p', unreadCount: 1, otherUser: { name: 'Laura' }, lastMessage: { senderId: 'other', messageType: type }, ...over }) as any;

test('a paid order beats an offer, an offer beats a message', () => {
    const order = { id: 'o', product_id: 'p', seller_id: 'me', buyer_id: 'b', order_type: 'shipping', status: 'paid', closes_at: '2999-01-01T00:00:00Z' } as any;
    expect(saleNote(listing(), { ...none, orders: [order], conversations: [chat('price_negotiation')] })).toEqual({ kind: 'order', to: '/orders?id=o', step: 'ship' });
    expect(saleNote(listing(), { ...none, conversations: [chat('text'), chat('price_negotiation')] })).toMatchObject({ kind: 'offer', name: 'Laura' });
    expect(needsAnswer(saleNote(listing(), { ...none, conversations: [chat('text')] }))).toBe(true);
});
test('suggests a lower price only for what has been listed a while', () => {
    expect(saleNote(listing({ createdAt: now - 180 * 86_400_000 }), none)).toEqual({ kind: 'stale', months: 6, price: 70 });
    expect(saleNote(listing(), none)).toBeNull();
});
test('paused and sold listings stay quiet, rejected ones do not', () => {
    expect(saleNote(listing({ paused: true, status: 'inactive', createdAt: 0 }), none)).toBeNull();
    expect(saleNote(listing({ status: 'sold', createdAt: 0 }), none)).toBeNull();
    expect(saleNote(listing({ status: 'inactive' }), none)).toEqual({ kind: 'rejected' });
    expect(saleNote(listing({ status: 'pending_review' }), none)).toEqual({ kind: 'review' });
});
test('an order that waits for the buyer is said, but asks for nothing; one that nobody has paid is not said', () => {
    const order = (over: object) => ({ id: 'o', product_id: 'p', seller_id: 'me', buyer_id: 'b', order_type: 'shipping', payment_method: 'online', status: 'shipped', closes_at: '2999-01-01T00:00:00Z', ...over }) as any;
    const sent = saleNote(listing(), { ...none, orders: [order({})] });
    expect([sent, needsAnswer(sent)]).toEqual([{ kind: 'order', to: '/orders?id=o', step: null }, false]);
    expect(saleNote(listing(), { ...none, orders: [order({ status: 'pending_payment' })] })).toBeNull();
    expect(saleNote(listing(), { ...none, orders: [order({ status: 'completed' })] })).toBeNull();
});
test('says why a listing was sent back, and hidden chats do not count', () => {
    expect(saleNote(listing({ status: 'rejected', reason: 'photos' }), none)).toEqual({ kind: 'rejected', reason: 'photos' });
    expect(saleNote(listing(), { ...none, conversations: [chat('text', { hidden: { at: 1 } })] })).toBeNull();
});
