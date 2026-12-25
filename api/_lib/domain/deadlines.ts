/**
 * What happens to an order by itself when nobody does anything. `orders.closes_at` holds the moment and every step sets it anew,
 * so the app shows the date as it is stored. Orders from before the column existed have none: nothing automatic touches them.
 */
const HOUR = 3_600_000, DAY = 24 * HOUR;

export const WAITS = {
    /** An unpaid card order. */
    pay: DAY,
    /** Paid, and the seller has not sent it: the money goes back. */
    ship: 5 * DAY,
    /** Sent, and the buyer says nothing: the seller gets the money. */
    receive: 7 * DAY,
    /** "It has not arrived yet." */
    moreTime: 7 * DAY,
    /** In person, and no time was agreed. */
    agree: 14 * DAY,
    /** In person, the time is over and nobody says whether they met. */
    met: 7 * DAY,
    /** A buyer who paid online asks to cancel a deal in person. */
    answerCancel: 2 * DAY,
    offer: 3 * DAY,
} as const;
/** How often the buyer can say that it has not arrived; after that it is a case for support. */
export const MORE_TIMES = 2;
/** One of the two confirmed and the other stays silent. */
export const ONE_SIDED_MS = 2 * DAY;

export interface Timed {
    status: string;
    order_type?: string | null;
    payment_method?: string | null;
    meetup_time?: string | null;
    cancel_asked_at?: string | null;
    closes_at?: string | null;
    reminded_at?: string | null;
    buyer_confirmed_at?: string | null;
    seller_confirmed_at?: string | null;
}

const BEFORE_HANDOVER = ['paid', 'escrow_held', 'meetup_arranged'];

/** People are told a day, so that day counts to its last minute. Mexico City has had one time all year (UTC-6) since 2022. */
const MEXICO = 6 * HOUR;
export const dayEnd = (ms: number): number => (Math.floor((ms - MEXICO) / DAY) + 1) * DAY + MEXICO - 1000;

/** When an order that has just come to this point ends by itself; null when it waits for support or is over. */
export const closesAt = (o: Timed, now = Date.now()): string | null => {
    const at = (ms: number) => new Date(dayEnd(ms)).toISOString();
    if (BEFORE_HANDOVER.includes(o.status)) {
        if (o.cancel_asked_at) return at(now + WAITS.answerCancel);
        if (o.order_type === 'shipping') return at(now + WAITS.ship);
        const meet = o.meetup_time ? Date.parse(o.meetup_time) : NaN;
        return at(Number.isNaN(meet) ? now + WAITS.agree : Math.max(now, meet) + WAITS.met);
    }
    if (o.status === 'pending_payment') return new Date(now + WAITS.pay).toISOString();
    if (o.status === 'shipped' || o.status === 'delivered') return at(now + WAITS.receive);
    return null;
};

/**
 * What `closes_at` means for this order:
 *   unpaid             closed, nothing was charged
 *   not_shipped        the buyer gets everything back
 *   cancel_unanswered  the same: the seller never said that it was handed over
 *   no_meetup          closed, nothing was paid here
 *   to_support         paid online and the buyer never said whether they met: a person decides
 *   release            the deal is done and the seller gets the money
 */
export type Ending = 'unpaid' | 'not_shipped' | 'cancel_unanswered' | 'no_meetup' | 'to_support' | 'release';
export const endingOf = (o: Timed): Ending | null => {
    if (o.status === 'pending_payment') return 'unpaid';
    if (o.status === 'shipped' || o.status === 'delivered') return 'release';
    if (!BEFORE_HANDOVER.includes(o.status)) return null;
    // One of the two said that it changed hands. Only the buyer's word moves money that is held.
    if (o.buyer_confirmed_at || (o.seller_confirmed_at && o.payment_method !== 'online')) return 'release';
    if (o.payment_method !== 'online') return 'no_meetup';
    if (o.cancel_asked_at) return 'cancel_unanswered';
    return o.order_type === 'shipping' ? 'not_shipped' : 'to_support';
};

export type Reminder = 'pay_reminder' | 'ship_reminder' | 'auto_release_reminder' | 'meetup_check' | 'arrange_reminder';
/** The reminder that is due, once for each step: `reminded_at` is emptied whenever the order moves on. */
export const reminderOf = (o: Timed, now = Date.now()): Reminder | null => {
    if (!o.closes_at || o.reminded_at || o.cancel_asked_at || o.buyer_confirmed_at || o.seller_confirmed_at) return null;
    const left = Date.parse(o.closes_at) - now;
    if (!(left > 0)) return null;
    if (o.status === 'pending_payment') return left <= 6 * HOUR ? 'pay_reminder' : null;
    if (o.status === 'shipped' || o.status === 'delivered') return left <= 2 * DAY ? 'auto_release_reminder' : null;
    if (!BEFORE_HANDOVER.includes(o.status)) return null;
    // Two days after the payment.
    if (o.order_type === 'shipping') return left <= WAITS.ship - 2 * DAY ? 'ship_reminder' : null;
    if (o.meetup_time) return now >= Date.parse(o.meetup_time) + 2 * HOUR ? 'meetup_check' : null;
    return left <= WAITS.agree - 3 * DAY ? 'arrange_reminder' : null;
};

/**
 * An order from before the deadlines that nobody has moved for a month. It still can be finished or closed by hand,
 * but it no longer stands on top of the list or in the counters as if it were from today.
 */
export const QUIET_MS = 30 * DAY;
export const isForgotten = (o: { status: string; closes_at?: string | null; created_at?: string | null; updated_at?: string | null; meetup_time?: string | null }, now = Date.now()): boolean => {
    if (o.closes_at || !['pending_payment', ...BEFORE_HANDOVER].includes(o.status)) return false;
    const last = Math.max(...[o.created_at, o.updated_at, o.meetup_time].map(t => (t ? Date.parse(t) : NaN)).filter(t => !Number.isNaN(t)));
    return Number.isFinite(last) && now - last > QUIET_MS;
};
