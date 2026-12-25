import { supabase } from '../db/supabase.js';
import { endingOf, reminderOf, type Ending } from '../domain/deadlines.js';
import type { OrderStatus } from '../domain/orderStatus.js';
import { closeOrder, tellOrderEvent, transitionOrder } from './orderTransitionService.js';
import { refundOrder } from './refundService.js';
import { releaseEscrow } from './escrowReleaseService.js';
import { endOffer } from './negotiationService.js';
import { createNotifications } from './notificationService.js';

/**
 * Every hour: what happens to orders and offers by themselves once their time is up, and the reminders before that.
 * The rules are in domain/deadlines.ts; every step here goes through the same services as when a person does it.
 * One order that fails does not stop the others and comes up again an hour later.
 */
type Row = Record<string, any> & { id: string; status: string };
export interface DeadlineResult { ended: Partial<Record<Ending, number>>; reminded: number; offers: number; accounts: number; errors: number }

/** Paid online for a deal in person and nobody says whether it took place: support decides. */
export const toSupport = async (order: Row, reason: string, description: string, by: string | null): Promise<boolean> => {
    // The case first: an order that says "disputed" without one would wait for a decision nobody can see.
    const { data: dispute, error } = await supabase.from('disputes').insert({ order_id: order.id, status: 'open', reason, description, created_by: by }).select('id').single();
    if (error) throw error;
    const outcome = await transitionOrder({
        orderId: order.id, from: order.status as OrderStatus, to: 'disputed',
        patch: { closes_at: null, reminded_at: null, cancel_asked_at: null },
        timeline: { event_type: 'dispute_opened', description: reason, created_by: by, metadata: { reason, dispute_id: dispute.id } },
        select: 'id',
    }).catch(async err => { await supabase.from('disputes').delete().eq('id', dispute.id); throw err; });
    if (!outcome.ok) {
        await supabase.from('disputes').delete().eq('id', dispute.id);
        return false;
    }
    tellOrderEvent(order.id, 'disputed', { reason }, by);
    return true;
};

const end = async (order: Row): Promise<Ending | null> => {
    const how = endingOf(order);
    switch (how) {
        case 'unpaid':
            if (!(await closeOrder(order as Parameters<typeof closeOrder>[0], 'unpaid', { description: 'Closed: not paid within 24 hours' }))) return null;
            tellOrderEvent(order.id, 'cancelled', { reason: 'unpaid' });
            return how;
        case 'no_meetup':
            if (!(await closeOrder(order as Parameters<typeof closeOrder>[0], 'no_meetup', { description: 'Closed: nobody confirmed the meetup' }))) return null;
            tellOrderEvent(order.id, 'cancelled', { reason: 'no_meetup' });
            return how;
        case 'not_shipped':
        case 'cancel_unanswered': {
            const outcome = await refundOrder(order as Parameters<typeof refundOrder>[0], { actorId: null, because: how, listing: how === 'not_shipped' ? 'pause' : 'sale' });
            return outcome.ok ? how : null;
        }
        case 'to_support':
            return await toSupport(order, 'no_confirmation', 'Nobody confirmed the meetup of an order paid online', null) ? how : null;
        case 'release': {
            const outcome = await releaseEscrow(order as Parameters<typeof releaseEscrow>[0], order.order_type === 'shipping'
                ? { actorId: null, source: 'auto_release_shipped', description: 'El comprador no confirmó ni reportó un problema a tiempo: pedido completado automáticamente' }
                : { actorId: null, source: 'auto_complete_one_sided', description: 'Una de las partes confirmó y la otra no respondió: pedido completado automáticamente' });
            return outcome.ok ? how : null;
        }
        default: return null;
    }
};

export const runDeadlines = async (limit = 60, now = Date.now()): Promise<DeadlineResult> => {
    const result: DeadlineResult = { ended: {}, reminded: 0, offers: 0, accounts: 0, errors: 0 };
    const iso = new Date(now).toISOString();
    const attempt = async (what: string, work: () => Promise<void>) => { try { await work(); } catch (err) { result.errors++; console.error(`[Deadlines] ${what}:`, (err as Error)?.message ?? err); } };

    // 1. Time is up.
    const { data: over, error } = await supabase.from('orders').select('*').lt('closes_at', iso).order('closes_at', { ascending: true }).limit(limit);
    if (error) throw error;
    for (const order of over ?? []) await attempt(`order ${order.id}`, async () => {
        const how = await end(order);
        if (how) result.ended[how] = (result.ended[how] ?? 0) + 1;
    });

    // 2. Reminders, once for each step.
    const { data: open, error: openError } = await supabase.from('orders')
        .select('id, status, order_type, payment_method, payment_captured, escrow_status, meetup_time, cancel_asked_at, closes_at, reminded_at, buyer_confirmed_at, seller_confirmed_at')
        .gt('closes_at', iso).is('reminded_at', null).order('closes_at', { ascending: true }).limit(500);
    if (openError) throw openError;
    for (const order of open ?? []) await attempt(`reminder ${order.id}`, async () => {
        const which = reminderOf(order, now);
        if (!which) return;
        const { data: mine } = await supabase.from('orders').update({ reminded_at: iso }).eq('id', order.id).is('reminded_at', null).select('id');
        if (!mine?.length) return;
        await supabase.from('order_timeline').insert({ order_id: order.id, event_type: which, description: `Reminder: ${which}` });
        tellOrderEvent(order.id, which);
        result.reminded++;
    });

    // 3. Offers nobody answered.
    const { data: offers, error: offersError } = await supabase.from('price_negotiations')
        .select('id, conversation_id, product_id, buyer_id, seller_id, offered_price, counter_price, status')
        .in('status', ['pending', 'countered']).lt('expires_at', iso).is('expired_at', null).limit(200);
    if (offersError) throw offersError;
    for (const offer of offers ?? []) await attempt(`offer ${offer.id}`, async () => {
        if (!(await endOffer(offer))) return;
        const { data: product } = await supabase.from('products').select('title, currency').eq('id', offer.product_id).maybeSingle();
        const countered = offer.status === 'countered';
        // Told is whoever waited: the buyer for an offer, the seller for a price suggested back.
        await createNotifications([{
            userId: countered ? offer.seller_id : offer.buyer_id, type: 'offer_event', body: product?.title ?? '', productId: offer.product_id, conversationId: offer.conversation_id,
            data: { event: 'expired', role: countered ? 'seller' : 'buyer', price: Number(countered ? offer.counter_price : offer.offered_price), currency: product?.currency ?? 'MXN', productTitle: product?.title ?? null },
        }]);
        result.offers++;
    });

    // 4. Money that waits for an account to go to: asked for once more two days after the deal.
    const { data: unpaid, error: unpaidError } = await supabase.from('orders').select('id, seller_id')
        .eq('status', 'completed_pending_payout').not('paid_at', 'is', null).is('reminded_at', null)
        .lt('completed_at', new Date(now - 2 * 86_400_000).toISOString()).limit(100);
    if (unpaidError) throw unpaidError;
    if (unpaid?.length) {
        const { data: accounts } = await supabase.from('sellers').select('user_id, bank_clabe').in('user_id', [...new Set(unpaid.map(o => o.seller_id))]);
        const known = new Set((accounts ?? []).filter(a => a.bank_clabe).map(a => a.user_id));
        for (const order of unpaid.filter(o => !known.has(o.seller_id))) await attempt(`account ${order.id}`, async () => {
            await supabase.from('orders').update({ reminded_at: iso }).eq('id', order.id);
            tellOrderEvent(order.id, 'account_reminder');
            result.accounts++;
        });
    }
    return result;
};
