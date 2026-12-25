import { db, resetDb } from './helpers/fakeSupabase';
import { respondToNegotiation } from '../controllers/negotiationController';
import { arrangeMeetup, acceptedOfferFor, createOrder } from '../controllers/orderController';
import { streamJson } from '../lib/gemini';
import { interpret, save, savedQuery, updateSaved } from '../controllers/discoveryController';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));
jest.mock('../services/notificationService', () => ({
    notify: jest.fn(),
    createNotifications: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../services/orderNotificationService', () => ({
    notifyOrderStatus: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../services/escrowReleaseService', () => ({}));
jest.mock('../controllers/chatController', () => ({}));
jest.mock('../lib/gemini', () => ({ generateJson: jest.fn(), streamJson: jest.fn(), isAiConfigured: () => true }));

const id = '00000000-0000-4000-8000-000000000003';
const buyer = 'buyer',
    seller = 'seller';
function run(handler: typeof arrangeMeetup, user: string, body: object, method = 'POST') {
    return new Promise((resolve, reject) =>
        handler({ user: { id: user }, body, params: { id }, method } as any, { json: resolve } as any, reject),
    );
}

beforeEach(() =>
    resetDb({
        products: [{ id, seller_id: seller, price: 135, currency: 'MXN', status: 'active' }],
        price_negotiations: [
            {
                id,
                product_id: id,
                seller_id: seller,
                buyer_id: buyer,
                conversation_id: id,
                original_price: 135,
                offered_price: 110,
                status: 'pending',
            },
        ],
        orders: [
            {
                id,
                buyer_id: buyer,
                seller_id: seller,
                status: 'paid',
                order_type: 'meetup',
                meetup_location: 'Original',
            },
        ],
    }),
);

test('only the buyer can settle a counter, at the persisted price and only once', async () => {
    await run(respondToNegotiation, seller, { action: 'counter', counterPrice: 125 });
    for (const user of [seller, 'stranger'])
        await expect(run(respondToNegotiation, user, { action: 'accept' })).rejects.toMatchObject({ status: 403 });
    await run(respondToNegotiation, buyer, { action: 'accept', counterPrice: 1 });
    expect(await acceptedOfferFor(id, buyer)).toMatchObject({ offered_price: 125 });
    expect(await acceptedOfferFor(id, 'other')).toBeNull();
    await expect(run(respondToNegotiation, buyer, { action: 'accept' })).rejects.toThrow();
    expect(db.messages).toHaveLength(2);
});

test('price alerts are anchored to the current listing, with no implicit consent to price changes', async () => {
    const alert = {
        q: '',
        category: 'all',
        product_id: id,
        region: 'MX',
        frequency: 'hourly',
        days: 7,
        max_price: 135,
    };
    await expect(run(save, seller, alert)).rejects.toMatchObject({ status: 400 });
    await expect(run(save, buyer, { ...alert, max_price: 140 })).rejects.toMatchObject({ status: 409 });
    await run(save, buyer, alert);
    expect(db.saved_searches[0]).toMatchObject({ watch_price: 135, currency: 'MXN', product_id: id });
});

test('expired price cannot silently increase the order total', async () => {
    await run(respondToNegotiation, seller, { action: 'accept' });
    db.price_negotiations[0].responded_at = '2000-01-01T00:00:00Z';
    await expect(
        run(createOrder, buyer, { productId: id, orderType: 'meetup', paymentMethod: 'cash', expectedTotal: 110 }),
    ).rejects.toMatchObject({ status: 409 });
    expect(db.orders).toHaveLength(1);
});

test.each(['paid', 'pending_payment', 'meetup_arranged'])(
    'only the opposite party can accept the latest meeting proposal (%s)',
    async (status) => {
        const order = db.orders[0];
        order.status = status;
        const propose = (location: string) =>
            run(arrangeMeetup, buyer, { location, time: new Date(Date.now() + 3600000).toISOString() });
        const accept = (user: string, acceptId: string) =>
            run(arrangeMeetup, user, { location: 'Forged', acceptId });
        await propose('Plaza');
        const previous = order.meetup_proposal.id;
        await propose('Centro');
        const latest = order.meetup_proposal.id;
        await expect(accept(buyer, latest)).rejects.toMatchObject({ status: 409 });
        await expect(accept(seller, previous)).rejects.toMatchObject({ status: 409 });
        expect(order.meetup_location).toBe('Original');
        await accept(seller, latest);
        expect(order).toMatchObject({
            meetup_location: 'Centro',
            meetup_proposal: null,
            status: status === 'pending_payment' ? status : 'meetup_arranged',
        });
        await expect(accept(seller, latest)).rejects.toMatchObject({ status: 409 });
    },
);

test('alerts require specific criteria and save approximate coordinates only when requested', async () => {
    const criteria = { q: '', category: 'all', region: 'MX', frequency: 'hourly', days: 7 };
    expect(savedQuery.safeParse(criteria).success).toBe(false);
    expect(savedQuery.safeParse({ ...criteria, radius_km: 5 }).success).toBe(false);
    const fields = { ...criteria, q: 'Dobble', lat: 19.43267, lng: -99.123456 };
    await run(save, buyer, fields);
    await run(save, buyer, { ...fields, radius_km: 5 });
    expect(db.saved_searches[0]).toMatchObject({ lat: null, lng: null });
    expect(db.saved_searches[1]).toMatchObject({ lat: 19.43, lng: -99.12 });
    db.saved_searches[0].id = id;
    await run(updateSaved, seller, {}, 'DELETE');
    expect(db.saved_searches).toHaveLength(2);
    await run(updateSaved, buyer, {}, 'DELETE');
    expect(db.saved_searches).toHaveLength(1);
});


test('a photo search ignores price and distance in screenshots and accepts unused null fields', async () => {
    (streamJson as jest.Mock).mockResolvedValueOnce({ photo: true, clues: 'laptop with an apple on the lid', q: 'MacBook Air', words: 'macbook|laptop', max_price: 8800, radius_km: 1.2, delivery: null });
    await expect(run(interpret, buyer, { image: 'YWJj', text: '', language: 'zh' })).resolves.toEqual({ q: 'MacBook Air', words: ['macbook', 'laptop'] });
});
test('a photo with no identified product cannot silently return the entire feed', async () => {
    (streamJson as jest.Mock).mockResolvedValueOnce({ q: '', max_price: 100 });
    await expect(run(interpret, buyer, { image: 'YWJj', text: '', language: 'es' })).rejects.toMatchObject({ status: 422 });
});
