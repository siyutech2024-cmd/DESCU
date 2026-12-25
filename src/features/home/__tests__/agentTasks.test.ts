import { agentTasks } from '../agentTasks';

const conv = (id: string, type: string, unread = 1, from = 'other', at = 1) => ({
    id, otherUser: { id: 'other', name: 'Laura' }, productId: 'p', productTitle: 'Bici', productImage: '', messages: [], lastMessageTime: at, unreadCount: unread,
    lastMessage: { text: '', senderId: from, messageType: type, createdAt: at },
}) as any;
const order = (over: any) => ({ id: 'o1', buyer_id: 'b', seller_id: 'me', order_type: 'shipping', status: 'paid', closes_at: '2999-01-01T00:00:00Z', product: { title: 'Sofá', images: ['x'] }, ...over }) as any;
const none = { userId: 'me', orders: [], conversations: [], notifications: [] };

test('orders come before offers, offers before messages', () => {
    const t = agentTasks({ ...none, orders: [order({})], conversations: [conv('c1', 'text', 2, 'other', 9), conv('c2', 'price_negotiation')] });
    expect(t.map(x => x.kind)).toEqual(['order', 'offer', 'message']);
    expect(t[0]).toMatchObject({ step: 'ship', to: '/orders?id=o1', product: 'Sofá' });
});
test('says nothing about what is already settled', () => {
    expect(agentTasks({ ...none, orders: [order({ status: 'completed' })], conversations: [conv('c1', 'text', 0), conv('c2', 'text', 1, 'me')] })).toEqual([]);
});
test('includes saved-search matches and stops at three', () => {
    const n = (id: string, type: string) => ({ id, notification_type: type, is_read: false, related_product_id: 'p', body: 'bici', data: { count: 4 } }) as any;
    expect(agentTasks({ ...none, notifications: [n('1', 'search_match'), n('2', 'promotion_event')] })).toEqual([expect.objectContaining({ kind: 'match', count: 4, to: '/buscar?q=bici&sort=newest' })]);
    expect(agentTasks({ ...none, conversations: ['a', 'b', 'c', 'd'].map(x => conv(x, 'text')) })).toHaveLength(3);
});
test('a listing that was sent back leads to where it is corrected; one that was approved needs nothing', () => {
    const review = (data: object) => ({ id: '1', notification_type: 'listing_review', is_read: false, related_product_id: 'p', body: 'bici', data }) as any;
    expect(agentTasks({ ...none, notifications: [review({ result: 'flagged', reason: 'photos', productTitle: 'Bici' })] })).toEqual([{ kind: 'fix', id: 'n-1', to: '/ventas?id=p', product: 'Bici', count: 1 }]);
    expect(agentTasks({ ...none, notifications: [review({ result: 'approved' })] })).toEqual([]);
});
test('what nobody typed is news, and stands only once', () => {
    const news = { ...conv('c1', 'order_status'), orderId: 'o1', sellerId: 'me' };
    expect(agentTasks({ ...none, conversations: [news] })).toMatchObject([{ kind: 'news', role: 'seller', to: '/chat/c1' }]);
    expect(agentTasks({ ...none, conversations: [news], orders: [order({})] }).map(t => t.kind)).toEqual(['order']);
});
test('a meetup that is still ahead and a hidden chat ask for nothing', () => {
    const later = order({ order_type: 'meetup', status: 'meetup_arranged', meetup_location: 'Metro', meetup_time: '2999-01-01T00:00:00Z' });
    expect(agentTasks({ ...none, orders: [later], conversations: [{ ...conv('c1', 'text'), hidden: { at: 1 } }] })).toEqual([]);
});
