import type { Order } from '@/types';
import { ORDER_STATUSES } from '../../../../api/_lib/domain/orderStatus';
import { requiresAction } from '../orderActions';
import { endedLine, orderNow, type OrderDeed, type OrderNow, type OrderWords } from '../orderWords';

const FAR = '2999-01-05T18:00:00Z', PAST = '2026-01-02T18:00:00Z';
const base = { id: 'o', product_id: 'p', buyer_id: 'b', seller_id: 's', currency: 'MXN', product_amount: 500, shipping_fee: 0, platform_fee: 0, total_amount: 500, created_at: '2026-01-01T00:00:00Z', closes_at: FAR } as Order;
const words = (language: OrderWords['language'] = 'es', noAccount = false): OrderWords => ({
    c: (es, en, zh) => (language === 'zh' ? zh : language === 'en' ? en : es), language, locale: language === 'zh' ? 'zh-CN' : language === 'en' ? 'en-US' : 'es-MX',
    money: n => `MX$${n}`, other: 'Ana', noAccount,
});
const deeds = (n: OrderNow): OrderDeed[] => [n.yes, n.no, ...n.more].filter((d): d is [OrderDeed, string] => !!d).map(d => d[0]);

/** Every way an order can stand, for both ways of handing over and of paying. */
const cases: [string, Order][] = [];
for (const order_type of ['shipping', 'meetup'] as const) for (const payment_method of ['online', 'cash'] as const) {
    if (order_type === 'shipping' && payment_method === 'cash') continue;
    const paid = payment_method === 'online' ? { platform_fee: 25, seller_fee: 30, total_amount: 525, payment_captured: true } : {};
    const extra: [string, Partial<Order>][] = [['', {}]];
    if (order_type === 'meetup') extra.push(
        ['proposed by the buyer', { meetup_proposal: { id: 'x', by: 'b', time: FAR, location: 'Metro' } }], ['an old proposal', { meetup_proposal: { id: 'x', by: 's', time: PAST, location: 'Metro' } }],
        ['ahead', { meetup_location: 'Metro', meetup_time: FAR }], ['over', { meetup_location: 'Metro', meetup_time: PAST }],
        ['the seller confirmed', { meetup_location: 'Metro', meetup_time: PAST, seller_confirmed_at: PAST }], ['the buyer confirmed', { meetup_location: 'Metro', meetup_time: PAST, buyer_confirmed_at: PAST }],
        ['asked to cancel', { cancel_asked_at: PAST }],
    ); else extra.push(['not here yet twice', { more_time: 2, tracking_number: '123', shipping_carrier: 'DHL' }]);
    for (const status of ORDER_STATUSES) for (const [what, over] of extra) {
        if (order_type === 'meetup' && (status === 'shipped' || status === 'delivered')) continue;
        cases.push([`${order_type} ${payment_method} ${status} ${what}`.trim(), { ...base, order_type, payment_method, status, ...(status === 'pending_payment' ? { platform_fee: paid.platform_fee ?? 0, total_amount: paid.total_amount ?? 500 } : paid), ...over } as Order]);
    }
}

describe('an order in words', () => {
    it.each(cases)('%s', (_name, order) => {
        for (const who of ['b', 's']) for (const language of ['es', 'en', 'zh'] as const) {
            const now = orderNow(order, who, words(language)), all = deeds(now);
            // Nobody is left without a way on, nothing is offered twice, and every button says something.
            expect(all.length).toBeGreaterThan(0);
            expect(new Set(all).size).toBe(all.length);
            for (const d of [now.yes, now.no, ...now.more]) if (d) expect(d[1]).toBeTruthy();
            expect(now.ask).toMatch(/[.?。？]$/);
            expect(`${now.ask} ${now.note}`).not.toMatch(/undefined|null|NaN|Invalid|\.\./);
            // What the lists call "your turn" has a button that does it.
            if (requiresAction(order, who)) expect(['pay', 'ship', 'have', 'gave', 'propose', 'accept', 'returned']).toContain(now.yes?.[0]);
            // Whoever paid online can always say that something is wrong, cancel, or ask for the money.
            if (who === 'b' && order.payment_method === 'online' && !['pending_payment', 'completed', 'completed_pending_payout', 'cancelled', 'refunded', 'disputed'].includes(order.status)) {
                expect(all.some(d => ['report', 'cancel', 'missed', 'propose', 'have'].includes(d))).toBe(true);
            }
        }
    });
    it('says what happens by itself, and on which day', () => {
        const ship = { ...base, order_type: 'shipping', payment_method: 'online', status: 'paid', total_amount: 575, platform_fee: 25, shipping_fee: 50, seller_fee: 30, payment_captured: true } as Order;
        expect(orderNow(ship, 'b', words()).note).toBe('Si no sale a más tardar el 5 de enero, te devolvemos MX$575 completos.');
        expect(orderNow(ship, 's', words()).note).toBe('Si no sale a más tardar el 5 de enero, se le devuelve el dinero. Te tocan MX$520 cuando confirme que llegó.');
        // Orders from before the deadlines promise nothing that does not happen.
        expect(orderNow({ ...ship, closes_at: null }, 'b', words()).note).toBe('Guardamos tu dinero hasta que confirmes que llegó.');
        expect(orderNow({ ...ship, closes_at: null, status: 'shipped' }, 'b', words()).note).toBe('Confirma cuando lo tengas.');
    });
    it('more time can be asked for twice, then it is a case for support', () => {
        const sent = { ...base, order_type: 'shipping', payment_method: 'online', status: 'shipped' } as Order;
        expect([0, 1, 2].map(more_time => orderNow({ ...sent, more_time }, 'b', words()).no?.[0])).toEqual(['late', 'late', 'report']);
    });
    it('a sale that is done asks for the account first, then for a rating', () => {
        const done = { ...base, order_type: 'shipping', payment_method: 'online', status: 'completed_pending_payout' } as Order;
        expect(orderNow(done, 's', words('es', true)).yes?.[0]).toBe('account');
        expect(orderNow(done, 's', words('es', false)).yes?.[0]).toBe('rate');
        expect(orderNow(done, 'b', words('es', true)).yes?.[0]).toBe('rate');
    });
    it('names what is over in one word', () => {
        const line = (status: Order['status'], who = 'b', over: Partial<Order> = {}) => endedLine({ ...base, status, payment_method: 'online', ...over } as Order, who, words());
        expect([line('completed'), line('completed', 's'), line('cancelled'), line('refunded'), line('refunded', 'b', { payment_method: 'cash' }), line('paid')]).toEqual(['Comprado', 'Vendido', 'Cancelado', 'Dinero devuelto', 'Cerrado', 'Sin movimiento']);
    });
});
