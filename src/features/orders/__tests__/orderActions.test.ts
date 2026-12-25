import type { Order } from '@/types';
import { isEnded, nextStep, requiresAction, waitingFirst } from '../orderActions';

const base: Order = {
    id: 'o1',
    product_id: 'p1',
    buyer_id: 'buyer',
    seller_id: 'seller',
    order_type: 'shipping',
    payment_method: 'online',
    status: 'paid',
    product_amount: 100,
    shipping_fee: 0,
    platform_fee: 0,
    total_amount: 100,
    currency: 'MXN',
    created_at: '2026-01-01T00:00:00Z',
    closes_at: '2999-01-01T00:00:00Z',
};

const order = (patch: Partial<Order>): Order => ({ ...base, ...patch });

describe('requiresAction', () => {
    it('is false for users not on the order', () => {
        expect(requiresAction(order({ status: 'shipped' }), 'someone-else')).toBe(false);
    });

    it('buyer must confirm receipt of a shipped order', () => {
        expect(requiresAction(order({ status: 'shipped' }), 'buyer')).toBe(true);
        expect(requiresAction(order({ status: 'shipped' }), 'seller')).toBe(false);
    });

    it('seller must ship a paid / escrow-held shipping order', () => {
        expect(requiresAction(order({ status: 'paid' }), 'seller')).toBe(true);
        expect(requiresAction(order({ status: 'escrow_held' }), 'seller')).toBe(true);
        expect(requiresAction(order({ status: 'paid' }), 'buyer')).toBe(false);
    });

    it('a meetup order without a place needs one from either side', () => {
        const placed = order({ status: 'paid', order_type: 'meetup' });
        expect(nextStep(placed, 'seller')).toBe('arrange');
        expect(nextStep(placed, 'buyer')).toBe('arrange');
        // whoever proposed waits for the other
        const proposed = order({ ...placed, meetup_proposal: { id: 'x', by: 'buyer', time: '2999-01-01T00:00:00Z', location: 'Metro' } });
        expect(nextStep(proposed, 'buyer')).toBeNull();
        expect(nextStep(proposed, 'seller')).toBe('proposal');
    });

    it('meetup_arranged needs the confirmation of whoever has not confirmed yet', () => {
        const arranged = order({ order_type: 'meetup', status: 'meetup_arranged' });
        expect(requiresAction(arranged, 'buyer')).toBe(true);
        expect(requiresAction(arranged, 'seller')).toBe(true);

        const buyerConfirmed = order({ ...arranged, buyer_confirmed_at: '2026-01-02T00:00:00Z' });
        expect(requiresAction(buyerConfirmed, 'buyer')).toBe(false);
        expect(requiresAction(buyerConfirmed, 'seller')).toBe(true);
    });

    it('a delivered shipping order still needs the buyer to confirm receipt', () => {
        expect(requiresAction(order({ status: 'delivered', order_type: 'shipping' }), 'buyer')).toBe(true);
        expect(requiresAction(order({ status: 'delivered', order_type: 'shipping' }), 'seller')).toBe(false);
    });

    it('the buyer pays an unpaid online order, whatever else is pending', () => {
        const unpaid = order({ status: 'pending_payment', order_type: 'meetup', meetup_proposal: { id: 'x', by: 'buyer', time: '2999-01-01T00:00:00Z', location: 'Metro' } });
        expect(nextStep(unpaid, 'buyer')).toBe('pay');
        expect(nextStep(unpaid, 'seller')).toBeNull();
        expect(requiresAction(order({ status: 'pending_payment' }), 'seller')).toBe(false);
    });

    it('an agreed meetup asks for nothing until it is time', () => {
        const ahead = order({ order_type: 'meetup', status: 'meetup_arranged', meetup_location: 'Metro', meetup_time: '2999-01-01T00:00:00Z' });
        expect([nextStep(ahead, 'buyer'), requiresAction(ahead, 'buyer'), requiresAction(ahead, 'seller')]).toEqual(['meet', false, false]);
        expect(requiresAction({ ...ahead, meetup_time: '2026-01-01T00:00:00Z' }, 'buyer')).toBe(true);
    });

    it('when the buyer wants out, the seller has to say whether it was handed over', () => {
        const asked = order({ order_type: 'meetup', status: 'paid', cancel_asked_at: '2026-01-02T00:00:00Z' });
        expect([nextStep(asked, 'seller'), nextStep(asked, 'buyer')]).toEqual(['cancel', null]);
    });

    it('a deal from before the deadlines that nobody has moved for a month asks for nothing', () => {
        const old = order({ order_type: 'meetup', status: 'paid', closes_at: null });
        expect([requiresAction(old, 'buyer'), requiresAction(old, 'seller'), isEnded(old)]).toEqual([false, false, true]);
        expect(isEnded({ ...old, updated_at: new Date().toISOString() })).toBe(false);
    });

    it('closed and waiting states are not actionable', () => {
        for (const status of ['completed', 'cancelled', 'refunded', 'disputed'] as Order['status'][]) {
            expect(requiresAction(order({ status }), 'buyer')).toBe(false);
            expect(requiresAction(order({ status }), 'seller')).toBe(false);
        }
    });

    it('lists what waits for you first and what is over last', () => {
        const list = [order({ id: 'over', status: 'cancelled' }), order({ id: 'sent', status: 'shipped', order_type: 'shipping' }), order({ id: 'todo', status: 'meetup_arranged', order_type: 'meetup' }), order({ id: 'todo2', status: 'meetup_arranged', order_type: 'meetup' })];
        expect(waitingFirst(list, 'seller').map(o => o.id)).toEqual(['todo', 'todo2', 'sent', 'over']);
    });
});
