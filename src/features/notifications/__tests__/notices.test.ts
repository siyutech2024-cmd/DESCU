jest.mock('@/lib/api/client', () => ({ api: {} }));
import { NOTICE_TYPES } from '../../../../api/_lib/domain/noticeWords';
import { notificationTarget } from '../notificationTarget';
import { notificationWords } from '../notificationText';
import { keyBytes } from '../push';
import { settledBy } from '../useSeenNotices';

const notice = (over: object) => ({ id: 'n', title: 'Guardado', body: 'Termo', is_read: false, created_at: '', data: {}, ...over }) as any;

test('the key of the server reaches the browser as 65 bytes', () => {
    const raw = Uint8Array.from({ length: 65 }, (_, i) => (i * 37) % 256), key = Buffer.from(raw).toString('base64url');
    expect(key).not.toMatch(/[+/=]/);
    expect(Array.from(keyBytes(key))).toEqual(Array.from(raw));
});
test('a kind of notice this version does not know keeps its title and leads somewhere', () => {
    const later = notice({ notification_type: 'from_the_future' });
    expect(notificationWords(later, 'zh')).toEqual({ title: 'Guardado', text: '' });
    expect(notificationTarget(later)).toMatch(/^\//);
});
test('says the time of a meetup in the zone of this device', () => {
    const n = notice({ notification_type: 'order_event', data: { event: 'meetup_arranged', role: 'buyer', facts: { location: 'Metro', time: '2026-12-26T18:00:00Z', zone: 'Asia/Tokyo' } } });
    const here = new Date('2026-12-26T18:00:00Z').toLocaleString('es-MX', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '');
    expect(notificationWords(n, 'es').text.replace(/\s/g, '')).toContain(here);
});
test('a notice is settled once the page it leads to was opened', () => {
    const at = (id: string, over: object, created_at = '2026-12-25T10:00:00Z') => notice({ id, created_at, ...over });
    const list = [
        at('order', { notification_type: 'order_event', related_order_id: 'o1' }), at('other', { notification_type: 'order_event', related_order_id: 'o2' }),
        at('fix', { notification_type: 'listing_review', data: { result: 'flagged' }, related_product_id: 'p' }), at('offer', { notification_type: 'offer_event', data: { event: 'proposed' }, related_conversation_id: 'c1' }),
        at('read', { notification_type: 'order_event', related_order_id: 'o1', is_read: true }),
    ];
    expect(settledBy(list, '/orders?id=o1', new Map())).toEqual(['order']);
    expect(settledBy(list, '/ventas', new Map())).toEqual(['fix']);
    expect(settledBy(list, '/chat/c1', new Map())).toEqual(['offer']);
    expect(settledBy(list, '/orders', new Map())).toEqual([]);
    // Opened a moment ago, before the list was there: yes. What happened after that: no.
    expect(settledBy(list, '/', new Map([['/orders?id=o2', Date.parse('2026-12-25T10:00:05Z')]]))).toEqual(['other']);
    expect(settledBy(list, '/', new Map([['/orders?id=o2', Date.parse('2026-12-25T09:59:00Z')]]))).toEqual([]);
});
test('every kind has an address inside the site', () => {
    for (const type of NOTICE_TYPES) expect(notificationTarget(notice({ notification_type: type, related_order_id: 'o', related_product_id: 'p', related_conversation_id: 'c' }))).toMatch(/^\/[a-z]/);
});
