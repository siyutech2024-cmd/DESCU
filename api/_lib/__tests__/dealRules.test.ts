import { WAITS, closesAt, dayEnd, endingOf, isForgotten, reminderOf } from '../domain/deadlines';
import { ORDER_EVENTS, audienceOf, sayEvent, type EventLang, type OrderEventName } from '../domain/orderEvents';
import { noticePath } from '../domain/noticePath';
import { NOTICE_TYPES, isMailed, sayNotice } from '../domain/noticeWords';
import { goneUntil, revived } from '../domain/chatDeletion';
import { listingPicturePath, picturePath, pictureVersion, readPictureName } from '../domain/pictureNames';
import { cheapest, readPrices, shippingFeeFor, sizeMatters } from '../domain/shippingPrices';
import { reasonOf, withReason } from '../domain/reviewReasons';

const DAY = 86_400_000, now = Date.parse('2026-12-25T18:00:00Z');
const at = (days: number) => new Date(now + days * DAY).toISOString();
/** The end of that day in Mexico City; `now` is noon there. */
const endOf = (days: number) => new Date(now + days * DAY + 12 * 3_600_000 - 1000).toISOString();
const LANGS: EventLang[] = ['es', 'en', 'zh'];

describe('when an order ends by itself', () => {
    const online = { payment_method: 'online' }, cash = { payment_method: 'cash', order_type: 'meetup' };
    it('each step has its own time', () => {
        expect(closesAt({ ...online, status: 'pending_payment' }, now)).toBe(at(1));
        expect(closesAt({ ...online, status: 'paid', order_type: 'shipping' }, now)).toBe(endOf(5));
        expect(closesAt({ ...online, status: 'shipped', order_type: 'shipping' }, now)).toBe(endOf(7));
        expect(closesAt({ ...cash, status: 'paid' }, now)).toBe(endOf(14));
        expect(closesAt({ ...cash, status: 'meetup_arranged', meetup_time: at(2) }, now)).toBe(endOf(9));
        // A date that is over already counts from today.
        expect(closesAt({ ...cash, status: 'meetup_arranged', meetup_time: at(-20) }, now)).toBe(endOf(7));
        expect(closesAt({ ...online, status: 'paid', order_type: 'meetup', cancel_asked_at: at(0) }, now)).toBe(endOf(2));
        for (const status of ['disputed', 'completed', 'cancelled', 'refunded', 'completed_pending_payout']) expect(closesAt({ ...online, status }, now)).toBeNull();
    });
    it('the day that is said counts to its last minute in Mexico City', () => {
        const end = (iso: string) => new Date(dayEnd(Date.parse(iso))).toISOString();
        expect(end('2026-12-30T03:33:24Z')).toBe('2026-12-30T05:59:59.000Z'); // the 29th, 21:33
        expect(end('2026-12-30T05:59:59.500Z')).toBe('2026-12-30T05:59:59.000Z');
        expect(end('2026-12-30T06:00:00Z')).toBe('2026-12-31T05:59:59.000Z');
        expect(end(end('2026-07-01T18:00:00Z'))).toBe('2026-07-02T05:59:59.000Z');
    });
    it('and says what happens then', () => {
        expect(endingOf({ ...online, status: 'pending_payment' })).toBe('unpaid');
        expect(endingOf({ ...online, status: 'paid', order_type: 'shipping' })).toBe('not_shipped');
        expect(endingOf({ ...online, status: 'shipped', order_type: 'shipping' })).toBe('release');
        expect(endingOf({ ...cash, status: 'paid' })).toBe('no_meetup');
        expect(endingOf({ ...online, status: 'meetup_arranged', order_type: 'meetup' })).toBe('to_support');
        expect(endingOf({ ...online, status: 'paid', order_type: 'meetup', cancel_asked_at: at(0) })).toBe('cancel_unanswered');
        // Somebody said that it changed hands: in cash either word counts, money that is held needs the buyer's.
        expect(endingOf({ ...cash, status: 'paid', seller_confirmed_at: at(0) })).toBe('release');
        expect(endingOf({ ...online, status: 'paid', order_type: 'meetup', seller_confirmed_at: at(0) })).toBe('to_support');
        expect(endingOf({ ...online, status: 'paid', order_type: 'meetup', buyer_confirmed_at: at(0) })).toBe('release');
        expect(endingOf({ ...online, status: 'disputed' })).toBeNull();
    });
    it('reminds once before that, at a sensible moment', () => {
        const due = (o: object, days: number) => reminderOf(o as any, now + days * DAY);
        const unpaid = { ...online, status: 'pending_payment', closes_at: at(1) };
        expect(due(unpaid, 0.5)).toBeNull();
        expect(due(unpaid, 0.8)).toBe('pay_reminder');
        expect(due({ ...unpaid, reminded_at: at(0.8) }, 0.9)).toBeNull();
        const toShip = { ...online, status: 'paid', order_type: 'shipping', closes_at: at(5) };
        expect(due(toShip, 1.9)).toBeNull();
        expect(due(toShip, 2.1)).toBe('ship_reminder');
        const sent = { ...online, status: 'shipped', order_type: 'shipping', closes_at: at(7) };
        expect(due(sent, 4)).toBeNull();
        expect(due(sent, 5.1)).toBe('auto_release_reminder');
        const meeting = { ...cash, status: 'meetup_arranged', meetup_time: at(1), closes_at: at(8) };
        expect(due(meeting, 1)).toBeNull();
        expect(due(meeting, 1.1)).toBe('meetup_check');
        expect(due({ ...meeting, seller_confirmed_at: at(1) }, 1.1)).toBeNull();
        const open = { ...cash, status: 'paid', closes_at: at(14) };
        expect(due(open, 2)).toBeNull();
        expect(due(open, 3.1)).toBe('arrange_reminder');
        expect(due(open, 15)).toBeNull();
        expect(reminderOf({ ...cash, status: 'paid' }, now)).toBeNull();
    });
    it('an old deal without an end that nobody moves is forgotten; one with an end never is', () => {
        const old = { status: 'paid', created_at: at(-90), updated_at: at(-60) };
        expect(isForgotten(old, now)).toBe(true);
        expect(isForgotten({ ...old, updated_at: at(-3) }, now)).toBe(false);
        expect(isForgotten({ ...old, meetup_time: at(-2) }, now)).toBe(false);
        expect(isForgotten({ ...old, closes_at: at(1) }, now)).toBe(false);
        expect(isForgotten({ ...old, status: 'shipped' }, now)).toBe(false);
        expect(isForgotten({ status: 'paid' }, now)).toBe(false);
    });
});

describe('what is said about an order', () => {
    const facts = { orderType: 'shipping', paymentMethod: 'online', currency: 'MXN', amount: 522.5, net: 472.5, until: at(5), carrier: 'Estafeta', trackingNumber: '8055 4411', location: 'Metro Hidalgo', time: at(2), noAccount: true };
    it('in three languages, for whoever hears of it', () => {
        for (const event of Object.keys(ORDER_EVENTS) as OrderEventName[]) for (const { role } of audienceOf(event, { buyer_id: 'b', seller_id: 's' }, null)) for (const lang of LANGS) {
            for (const f of [{}, facts, { ...facts, orderType: 'meetup', paymentMethod: 'cash' }]) for (const reason of [undefined, 'buyer', 'seller', 'unpaid', 'sold', 'no_meetup', 'not_shipped', 'cancel_unanswered', 'late', 'admin', 'no_confirmation']) {
                const { title, text } = sayEvent(event, role, lang, { ...f, reason });
                expect(title.length).toBeGreaterThan(2);
                expect(text.length).toBeGreaterThan(4);
                expect(`${title} ${text}`).not.toMatch(/undefined|null|NaN|Invalid|\s\s|\.\.|。。|\s[,.]/);
                if (lang !== 'zh') expect(`${title} ${text}`).not.toMatch(/[一-鿿]/);
            }
        }
    });
    it('whoever did it is not told, and the buyer always gets a receipt for a payment', () => {
        const order = { buyer_id: 'b', seller_id: 's' };
        expect(audienceOf('cancelled', order, 'b').map(a => a.role)).toEqual(['seller']);
        expect(audienceOf('cancelled', order, null).map(a => a.role)).toEqual(['buyer', 'seller']);
        expect(audienceOf('paid', order, 'b')).toEqual([{ role: 'buyer', userId: 'b', bell: false, mail: true }, { role: 'seller', userId: 's', bell: true, mail: true }]);
        expect(audienceOf('shipped', order, 's').map(a => a.role)).toEqual(['buyer']);
    });
    it('says the time of a meetup in the zone in which it was suggested', () => {
        const at = { location: 'Muelle 7', time: '2026-12-26T22:00:00Z' }, say = (zone?: string) => sayEvent('meetup_arranged', 'buyer', 'es', { ...at, zone }).text;
        expect(say()).toMatch(/4:00/); // central Mexico
        expect(say('America/Cancun')).toMatch(/5:00/);
        expect(say('America/Tijuana')).toMatch(/2:00/);
        expect(say('Nowhere/Land')).toMatch(/4:00/);
    });
    it('names the money, the day and the reason', () => {
        expect(sayEvent('paid', 'buyer', 'es', facts).text).toBe('Guardamos tu pago de MX$522.50 hasta que confirmes que llegó. Si no lo envían a más tardar el 30 de diciembre, te lo devolvemos completo.');
        expect(sayEvent('paid', 'seller', 'zh', facts).text).toContain('还没填收款账户');
        expect(sayEvent('refunded', 'buyer', 'en', { ...facts, reason: 'not_shipped' }).text).toMatch(/^It was not sent in time\. You get all of MX\$522\.50 back/);
        // A deal in cash that support closed: nobody gets money from us.
        expect(sayEvent('refunded', 'buyer', 'es', { paymentMethod: 'cash', reason: 'admin' }).text).not.toMatch(/tarjeta/);
    });
});

describe('notices', () => {
    const cases: [string, Record<string, unknown>][] = [
        ...['proposed', 'accepted', 'countered', 'rejected', 'expired', 'assistant_countered', 'assistant_question', 'ships_asked', 'ships_yes', 'ships_no'].flatMap(event => ['buyer', 'seller'].map(role => ['offer_event', { event, role, price: 180, currency: 'MXN' }] as [string, Record<string, unknown>])),
        ...['approved', 'flagged', 'delisted'].flatMap(result => [undefined, 'photos', 'text', 'contact', 'price', 'twice', 'banned', 'junk'].flatMap(reason => [1, 4].map(count => ['listing_review', { result, reason, count }] as [string, Record<string, unknown>]))),
        ...['active', 'ending', 'ended'].map(event => ['promotion_event', { event }] as [string, Record<string, unknown>]),
        ['verification_result', { result: 'approved' }], ['verification_result', { result: 'rejected', reason: 'borrosa' }],
        ['price_drop', { price: 90, currency: 'MXN' }], ['search_match', { count: 1 }], ['search_match', { count: 7 }],
        ['order_event', { event: 'shipped', role: 'buyer', facts: {} }],
    ];
    it('have words in three languages', () => {
        expect(new Set(cases.map(c => c[0])).size).toBe(NOTICE_TYPES.length);
        for (const [type, data] of cases) for (const lang of LANGS) {
            const said = sayNotice(type, data, lang)!;
            expect(said.title.length).toBeGreaterThan(2);
            expect(said.button.length).toBeGreaterThan(1);
            expect(`${said.title} ${said.text}`).not.toMatch(/undefined|null|NaN/);
        }
        expect(sayNotice('something_new', {}, 'es')).toBeNull();
        expect(sayNotice('order_event', { event: 'toString' }, 'es')).toBeNull();
        expect(sayNotice('listing_review', { result: 'flagged', reason: 'photos' }, 'es')!.text).toBe('Las fotos no muestran bien el artículo. Sube otras más claras. Lo revisamos otra vez.');
    });
    it('lead to the place where they are settled', () => {
        expect(noticePath({ type: 'order_event', orderId: 'o' })).toBe('/orders?id=o');
        expect(noticePath({ type: 'offer_event', data: { event: 'proposed' }, conversationId: 'c', productId: 'p' })).toBe('/chat/c');
        expect(noticePath({ type: 'offer_event', data: { event: 'ships_yes' }, conversationId: 'c', productId: 'p' })).toBe('/product/p?checkout=1');
        expect(noticePath({ type: 'listing_review', data: { result: 'flagged' }, productId: 'p' })).toBe('/ventas?id=p');
        expect(noticePath({ type: 'listing_review', data: { result: 'approved' }, productId: 'p' })).toBe('/product/p');
        // One match is opened, several are shown together.
        expect(noticePath({ type: 'search_match', data: { count: 1 }, productId: 'p', about: 'bici' })).toBe('/product/p');
        expect(noticePath({ type: 'search_match', data: { count: 4 }, productId: 'p', about: 'bici roja' })).toBe('/buscar?q=bici%20roja&sort=newest');
        expect(noticePath({ type: 'search_match', data: { count: 4 }, productId: 'p', about: '' })).toBe('/product/p');
        expect(isMailed('offer_event', { event: 'proposed' })).toBe(true);
        expect(isMailed('promotion_event', { event: 'ended' })).toBe(false);
    });
});

describe('small rules', () => {
    it('a chat is gone up to the later of the two deletions, and comes back for both when somebody writes', () => {
        const a = '2026-12-01T00:00:00.000Z', b = '2026-12-10T00:00:00.000Z';
        expect(goneUntil({ deleted_by: [`me@${a}`], deleted_at: b }, 'me')).toBe(b);
        expect(goneUntil({ deleted_by: [`me@${b}`], deleted_at: a }, 'me')).toBe(b);
        expect(goneUntil({ deleted_by: [`other@${b}`] }, 'me')).toBeNull();
        expect(revived({ user1_id: 'me', user2_id: 'you', deleted_by: [`me@${b}`], deleted_at: a })).toEqual({ deleted_by: [`me@${b}`, `you@${a}`], deleted_at: null });
        expect(revived({ user1_id: 'me', user2_id: 'you' })).toBeNull();
    });
    it('a picture gets a new address when it would look different', () => {
        const p = { id: '65b7083c-1111-4222-8333-444455556666', price: 450, currency: 'MXN', status: 'active', images: ['a'], title: 'Lentes', city: 'CDMX', delivery_type: 'both' };
        expect(listingPicturePath(p)).toBe(listingPicturePath({ ...p }));
        for (const change of [{ price: 400 }, { status: 'sold' }, { images: ['b'] }, { title: 'Gafas' }, { delivery_type: 'meetup' }]) expect(pictureVersion({ ...p, ...change })).not.toBe(pictureVersion(p));
        for (const kind of ['link', 'card', 'small'] as const) for (const v of [null, pictureVersion(p)]) expect(readPictureName(picturePath(p.id, v, kind).replace('/foto/', ''))).toEqual({ id: p.id, version: v, kind });
        for (const bad of ['x.jpg', `${p.id}.png`, `${p.id}-../a.jpg`, `../${p.id}.jpg`]) expect(readPictureName(bad)).toBeNull();
    });
    it('shipping prices come from the settings, and nonsense is left out', () => {
        const prices = readPrices({ s: '80', m: '150', l: 'x' });
        expect(prices).toEqual({ s: 80, m: 150, l: 50 });
        expect(readPrices({ s: '', m: null, l: -4 })).toEqual({ s: 50, m: 50, l: 50 });
        expect(shippingFeeFor(null, prices)).toBe(150);
        expect([sizeMatters(prices), sizeMatters(readPrices({}))]).toEqual([true, false]);
        expect(cheapest(prices)).toBe(50);
    });
    it('a reason stands at the start of the note', () => {
        expect(reasonOf(withReason('photos', '模糊'))).toBe('photos');
        expect([reasonOf('审核未通过'), reasonOf('[原因:nada] x'), reasonOf(null)]).toEqual([null, null, null]);
    });
    it('nobody waits longer than a month for anything', () => { for (const ms of Object.values(WAITS)) expect(ms).toBeLessThanOrEqual(30 * DAY); });
});
