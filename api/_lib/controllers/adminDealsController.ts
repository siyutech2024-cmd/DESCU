import { supabase } from '../db/supabase.js';
import { canTransition, isOrderStatus, isPaymentSettled } from '../domain/orders.js';
import { HttpError, asyncHandler, conflict, notFound, parseBody, parseParams, parseQuery } from '../lib/http.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import { AdminDisputesQuerySchema, AdminIdParamSchema, ResolveDisputeSchema } from '../schemas/adminGeneral.js';
import { releaseEscrow } from '../services/escrowReleaseService.js';
import { tellOrderEvent, transitionOrder } from '../services/orderTransitionService.js';
import { REFUND_PENDING, refundOrder, retryRefund } from '../services/refundService.js';
import { logAdminAction } from './adminController.js';

/** Deals that need a person: disputes with everything needed to decide them, refunds that did not go through, and how many wait. */

type Row = Record<string, any>;

/** Attaches the thing, both people and their chat to orders, with one question for each kind. */
const withDetails = async (orders: Row[]): Promise<Row[]> => {
    if (orders.length === 0) return [];
    const products = [...new Set(orders.map(o => o.product_id).filter(Boolean))], people = [...new Set(orders.flatMap(o => [o.buyer_id, o.seller_id]).filter(Boolean))];
    const [things, users, chats] = await Promise.all([
        supabase.from('products').select('id, title, images, status').in('id', products),
        supabase.from('users').select('id, name, email, avatar_url, created_at').in('id', people),
        supabase.from('conversations').select('id, product_id, user1_id, user2_id').in('product_id', products),
    ]);
    for (const r of [things, users, chats]) if (r.error) throw r.error;
    const thing = new Map((things.data ?? []).map(p => [p.id, p])), person = new Map((users.data ?? []).map(u => [u.id, u]));
    return orders.map(o => ({
        ...o, product: thing.get(o.product_id) ?? null, buyer: person.get(o.buyer_id) ?? null, seller: person.get(o.seller_id) ?? null,
        conversationId: (chats.data ?? []).find(c => c.product_id === o.product_id && [c.user1_id, c.user2_id].includes(o.buyer_id) && [c.user1_id, c.user2_id].includes(o.seller_id))?.id ?? null,
    }));
};

/** GET /api/admin/disputes?status=open|done| — with the order, the people, their chat and what each step was. */
export const getAdminDisputes = asyncHandler<AdminRequest>(async (req, res) => {
    const { page, limit, status } = parseQuery(AdminDisputesQuerySchema, req.query);
    const offset = (page - 1) * limit;

    let query = supabase.from('disputes').select('*, order:order_id(*)', { count: 'exact' });
    if (status === 'done') query = query.not('status', 'in', '(open,resolving)');
    else if (status) query = query.eq('status', status);
    const { data, error, count } = await query.order('created_at', { ascending: status === 'open' }).range(offset, offset + limit - 1);
    if (error) throw error;

    const orders = new Map((await withDetails((data ?? []).map((d: Row) => d.order).filter(Boolean))).map(o => [o.id, o]));
    const { data: steps } = orders.size > 0
        ? await supabase.from('order_timeline').select('order_id, event_type, description, created_at').in('order_id', [...orders.keys()]).order('created_at', { ascending: true })
        : { data: [] };
    res.json({
        disputes: (data ?? []).map((d: Row) => ({ ...d, order: orders.get(d.order_id) ?? d.order, steps: (steps ?? []).filter(s => s.order_id === d.order_id) })),
        total: count || 0,
    });
});

/**
 * POST /api/admin/disputes/resolve — action: 'refund' (the buyer gets the money back) | 'release' (the seller gets it).
 * A deal in cash moves no money here: 'refund' then only closes it in the buyer's favour.
 */
export const resolveDispute = asyncHandler<AdminRequest>(async (req, res) => {
    const { disputeId, action, adminNote } = parseBody(ResolveDisputeSchema, req.body);

    const { data: dispute, error: disputeError } = await supabase.from('disputes').select('*, order:order_id(*)').eq('id', disputeId).maybeSingle();
    if (disputeError) throw disputeError;
    if (!dispute || !dispute.order) throw notFound('Dispute or Order not found');
    if (dispute.status !== 'open') throw conflict(`Dispute already ${dispute.status}`);
    const order = dispute.order;
    // The ruling must be representable in the state graph *before* any money moves.
    const target = action === 'refund' ? 'refunded' : 'completed';
    if (!isOrderStatus(order.status) || !canTransition(order.status, target)) {
        throw conflict(`Order is in status "${order.status}" and cannot be ${target}; reconcile manually`);
    }

    // Claim the dispute first so a double click / concurrent admin cannot move money twice.
    const { data: claimed, error: claimError } = await supabase.from('disputes')
        .update({ status: 'resolving', admin_note: adminNote ?? null }).eq('id', disputeId).eq('status', 'open').select('id');
    if (claimError) throw claimError;
    if (!claimed || claimed.length === 0) throw conflict('Dispute is already being resolved');

    const by = req.admin?.id ?? null;
    let paidBack: boolean | null = null;
    try {
        if (action === 'refund' && order.payment_method === 'online' && isPaymentSettled(order)) {
            if (order.transferred_to_seller) throw new Error('Funds were already transferred to the seller; refund manually');
            // Whether the thing can be sold again is for the seller to say: it comes back paused.
            const outcome = await refundOrder(order, { actorId: by, because: 'admin', listing: 'pause', note: adminNote });
            if (!outcome.ok) throw new Error(outcome.error);
            paidBack = outcome.paidBack;
        } else if (action === 'refund') {
            const closed = await transitionOrder({ orderId: order.id, from: order.status, to: 'refunded', patch: { closed_reason: 'admin', closes_at: null, reminded_at: null }, select: 'id' });
            if (!closed.ok) throw new Error(closed.error);
            tellOrderEvent(order.id, 'refunded', { reason: 'admin' }, by);
        } else {
            // Release to the seller through the shared escrow path (transfer / manual payout queue / cash).
            const outcome = await releaseEscrow(order, { actorId: by, source: 'dispute', description: adminNote || 'Dispute resolved in favour of the seller' });
            if (!outcome.ok) throw new Error(outcome.error);
        }
    } catch (moneyError: any) {
        // Nothing moved: reopen the dispute so it can be decided again, then surface a generic
        // failure (the Stripe / state-machine detail stays in the log, never in the response).
        await supabase.from('disputes').update({ status: 'open' }).eq('id', disputeId).eq('status', 'resolving');
        console.error('裁决失败:', moneyError);
        throw new HttpError(500, 'Failed to resolve dispute');
    }

    await supabase.from('disputes').update({ status: action === 'refund' ? 'resolved_refund' : 'resolved_release' }).eq('id', disputeId);
    await supabase.from('order_timeline').insert({
        order_id: order.id, event_type: action === 'refund' ? 'dispute_refunded' : 'dispute_released',
        description: adminNote || `Dispute resolved: ${action}`, created_by: by, metadata: { dispute_id: disputeId, action },
    });
    if (req.admin) await logAdminAction(req.admin.id, req.admin.email, 'resolve_dispute', 'dispute', disputeId, { action, adminNote });

    // `paidBack` false: the order says refunded, Stripe refused for now, and it is tried again every hour.
    res.json({ success: true, action, paidBack });
});

/** GET /api/admin/attention — how many deals wait for a person: for the numbers in the menu. */
export const getAttention = asyncHandler<AdminRequest>(async (_req, res) => {
    const count = async (q: PromiseLike<{ count: number | null; error: unknown }>) => { const { count: n, error } = await q; return error ? 0 : n ?? 0; };
    const [disputes, payouts, refunds] = await Promise.all([
        count(supabase.from('disputes').select('id', { count: 'exact', head: true }).eq('status', 'open')),
        count(supabase.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'completed_pending_payout')),
        count(supabase.from('orders').select('id', { count: 'exact', head: true }).not('refund_error', 'is', null)),
    ]);
    res.json({ disputes, payouts, refunds });
});

/** GET /api/admin/refunds — refunds that did not go through, with why. */
export const getRefundProblems = asyncHandler<AdminRequest>(async (_req, res) => {
    const { data, error } = await supabase.from('orders').select('id, status, total_amount, currency, escrow_status, refund_error, stripe_payment_intent_id, product_id, buyer_id, seller_id, updated_at')
        .not('refund_error', 'is', null).order('updated_at', { ascending: true }).limit(100);
    if (error) throw error;
    res.json({ orders: (await withDetails(data ?? [])).map(o => ({ ...o, retry: o.escrow_status === REFUND_PENDING })) });
});

/** POST /api/admin/orders/:id/refund-again */
export const refundAgain = asyncHandler<AdminRequest>(async (req, res) => {
    const { id } = parseParams(AdminIdParamSchema, req.params);
    const { ok, found } = await retryRefund(id);
    if (!found) throw conflict('Nothing is waiting to be refunded for this order');
    if (req.admin) await logAdminAction(req.admin.id, req.admin.email, 'refund_again', 'order', id, { ok });
    const { data } = await supabase.from('orders').select('refund_error').eq('id', id).maybeSingle();
    res.json({ success: ok, why: ok ? null : data?.refund_error ?? null });
});

/** POST /api/admin/orders/:id/refund-settled — somebody gave the money back by hand in Stripe: the note goes away. */
export const refundSettled = asyncHandler<AdminRequest>(async (req, res) => {
    const { id } = parseParams(AdminIdParamSchema, req.params);
    const { data: order, error: missing } = await supabase.from('orders').select('escrow_status').eq('id', id).not('refund_error', 'is', null).maybeSingle();
    if (missing) throw missing;
    if (!order) throw conflict('Nothing is waiting to be refunded for this order');
    // Only a second payment for a deal that goes on was returned: the deal itself keeps its money.
    const whole = order.escrow_status === REFUND_PENDING;
    const { error } = await supabase.from('orders').update({ refund_error: null, ...(whole ? { escrow_status: 'refunded', refunded_at: new Date().toISOString() } : {}) }).eq('id', id);
    if (error) throw error;
    await supabase.from('order_timeline').insert({ order_id: id, event_type: 'refund_sent', description: 'Refunded by hand', created_by: req.admin?.id ?? null });
    if (req.admin) await logAdminAction(req.admin.id, req.admin.email, 'refund_by_hand', 'order', id, {});
    res.json({ success: true });
});
