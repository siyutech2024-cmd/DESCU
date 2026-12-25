import { randomUUID } from 'node:crypto';
import { supabase } from '../db/supabase.js';
import {
    ONLINE_MIN_TOTAL_MXN,
    ORDER_PAYMENT_WINDOW_MS,
    cancelWay,
    computeOrderAmounts,
    confirmBlockReason,
    initialOrderStatus,
    isOrderStatus,
    isPaymentSettled,
    isTerminal,
    listingCurrency,
    onlinePaymentBlockReason,
    orderFor,
} from '../domain/orders.js';
import { MORE_TIMES, WAITS, closesAt, dayEnd, isForgotten } from '../domain/deadlines.js';
import { HttpError, asyncHandler, badRequest, conflict, forbidden, notFound, parseBody, parseParams } from '../lib/http.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';
import { toSupport } from '../services/deadlineService.js';
import { releaseEscrow } from '../services/escrowReleaseService.js';
import { chatOf } from '../services/orderNotificationService.js';
import { cancelOrder as cancelOrderTransition, closeOrder, tellOrderEvent, transitionOrder } from '../services/orderTransitionService.js';
import { refundOrder, type AfterRefund } from '../services/refundService.js';
import { loadShippingPrices } from '../services/shippingPriceService.js';
import {
    ArrangeMeetupSchema,
    CancelAnswerSchema,
    CancelOrderSchema,
    CreateOrderSchema,
    UuidParamSchema,
} from '../schemas/orders.js';

/**
 * Order lifecycle handlers (create / detail / dual-confirm / meetup / cancel).
 * Ship, buyer-confirm, disputes and the order list live in paymentController.ts.
 * What happens by itself lives in services/deadlineService.ts.
 */

/** Accepted offers stay valid for a week; the newest one wins. */
export const OFFER_VALIDITY_MS = 7 * 24 * 60 * 60 * 1000;

export const acceptedOfferFor = async (productId: string, buyerId: string): Promise<{ id: string; offered_price: number } | null> => {
    const since = new Date(Date.now() - OFFER_VALIDITY_MS).toISOString();
    const { data, error } = await supabase
        .from('price_negotiations')
        .select('id, offered_price, responded_at')
        .eq('product_id', productId)
        .eq('buyer_id', buyerId)
        .eq('status', 'accepted')
        .gte('responded_at', since)
        .order('responded_at', { ascending: false })
        .limit(1);
    if (error) throw error;
    const deal = data?.[0];
    return deal && Number(deal.offered_price) > 0 ? { id: deal.id, offered_price: Number(deal.offered_price) } : null;
};

const OPEN_STATUSES = ['pending_payment', 'paid', 'escrow_held', 'meetup_arranged', 'shipped', 'delivered', 'disputed'];
type OrderRow = Record<string, any> & { id: string; status: string; buyer_id: string; seller_id: string; product_id: string };

/** The order of this person for this thing that is still going on, if there is one; whatever is agreed or paid comes first. */
export const openOrderFor = async (productId: string, buyerId: string): Promise<OrderRow | null> => {
    const { data, error } = await supabase.from('orders').select('*').eq('product_id', productId).eq('buyer_id', buyerId)
        .in('status', OPEN_STATUSES).order('created_at', { ascending: false }).limit(10);
    if (error) throw error;
    const open = ((data ?? []) as OrderRow[]).filter(o => !isForgotten(o));
    return open.find(o => o.status !== 'pending_payment') ?? open[0] ?? null;
};

export const createOrder = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { productId, orderType, paymentMethod, shippingAddress, expectedTotal, expectedCurrency } = parseBody(CreateOrderSchema, req.body);
    const buyerId = req.user!.id;

    const { data: product, error: pInfoError } = await supabase
        .from('products')
        .select('id, seller_id, price, currency, status, deleted_at, delivery_type, parcel')
        .eq('id', productId)
        .maybeSingle();
    if (pInfoError) throw pInfoError;
    if (!product) throw notFound('Product not found');
    if (product.seller_id === buyerId) throw badRequest('Cannot buy your own product');

    const answer = async (order: OrderRow, existing: boolean, agreedPrice: number | null = null) => res.json({
        order: orderFor(order, buyerId), success: true, existing,
        requiresPayment: order.status === 'pending_payment' && order.payment_method === 'online',
        // An unpaid order has nothing to say to the seller yet, so it opens no chat.
        conversationId: order.status === 'pending_payment' ? null : await chatOf(order), agreedPrice,
    });

    // One deal for each person and thing: what is agreed or paid already goes on.
    const open = await openOrderFor(productId, buyerId);
    if (open && open.status !== 'pending_payment') return answer(open, true);

    if (product.status !== 'active' || product.deleted_at) throw badRequest('Product is not available for purchase');
    if (product.delivery_type && product.delivery_type !== 'both' && product.delivery_type !== orderType) throw badRequest('Delivery option unavailable');
    // The order is in the listing's own currency; only peso listings can be paid online (or shipped).
    const currency = listingCurrency(product.currency);
    if (paymentMethod === 'online') {
        const blocked = onlinePaymentBlockReason(currency);
        if (blocked) throw badRequest(blocked);
    }

    // An offer the seller accepted for this buyer replaces the listing price for this order.
    const deal = await acceptedOfferFor(productId, buyerId);
    const unitPrice = deal ? Number(deal.offered_price) : Number(product.price);
    if (orderType === 'shipping') await loadShippingPrices(true);
    const { productAmount, shippingFee, platformFee, totalAmount, sellerFee } = computeOrderAmounts(unitPrice, orderType, paymentMethod, product.parcel);
    if ((expectedTotal !== undefined && expectedTotal !== totalAmount) || (expectedCurrency && expectedCurrency !== currency)) {
        throw conflict('Price changed');
    }
    if (paymentMethod === 'online' && totalAmount < ONLINE_MIN_TOTAL_MXN) throw badRequest(`Online payment starts at MX$${ONLINE_MIN_TOTAL_MXN}`);

    if (open) {
        const same = open.order_type === orderType && open.payment_method === paymentMethod
            && Number(open.total_amount) === totalAmount && listingCurrency(open.currency) === currency;
        if (same) {
            // Started before and not paid: the same order goes on, with the address as it is now.
            if (orderType !== 'shipping') return answer(open, true, deal ? unitPrice : null);
            const { data: kept, error } = await supabase.from('orders').update({ shipping_address: shippingAddress })
                .eq('id', open.id).eq('status', 'pending_payment').select().maybeSingle();
            if (error) throw error;
            if (!kept) throw conflict('Order changed state; please reload and try again');
            return answer(kept, true, deal ? unitPrice : null);
        }
        const closed = await closeOrder(open as Parameters<typeof closeOrder>[0], 'replaced', { description: 'The buyer chose other terms before paying', created_by: buyerId });
        if (!closed) throw conflict('Order changed state; please reload and try again');
    }

    const status = initialOrderStatus(paymentMethod);
    const orderData: Record<string, unknown> = {
        product_id: productId, buyer_id: buyerId, seller_id: product.seller_id,
        order_type: orderType, payment_method: paymentMethod,
        product_amount: productAmount, shipping_fee: shippingFee, platform_fee: platformFee, total_amount: totalAmount,
        // Fixed now, at the terms in force when the order was placed (null = no seller fee: cash).
        seller_fee: paymentMethod === 'online' ? sellerFee : null,
        currency, status,
        expires_at: new Date(Date.now() + ORDER_PAYMENT_WINDOW_MS).toISOString(),
        closes_at: closesAt({ status, order_type: orderType, payment_method: paymentMethod }),
    };
    if (orderType === 'shipping') orderData.shipping_address = shippingAddress;

    const { data: order, error: orderError } = await supabase.from('orders').insert(orderData).select().single();
    if (orderError?.code === '23505') {
        // Pressed twice, or in two windows: the first one counts.
        const first = await openOrderFor(productId, buyerId);
        if (first) return answer(first, true, deal ? unitPrice : null);
    }
    if (orderError) throw orderError;

    await supabase.from('order_timeline').insert({
        order_id: order.id, event_type: 'created', description: `Order Created (${orderType})`, created_by: buyerId,
        metadata: { orderType, paymentMethod, ...(deal ? { negotiation_id: deal.id, listing_price: Number(product.price), agreed_price: unitPrice } : {}) },
    });
    // A card order is news for the seller only once it is paid.
    if (paymentMethod === 'cash') tellOrderEvent(order.id, 'created', {}, buyerId);
    return answer(order, false, deal ? unitPrice : null);
});

/** GET /api/orders/open/:id — the caller's own order for this listing that is still going on, before they place a second one. */
export const getOpenOrder = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { id } = parseParams(UuidParamSchema, req.params);
    const order = await openOrderFor(id, req.user!.id);
    res.json({ order: order && { id: order.id, status: order.status, order_type: order.order_type, payment_method: order.payment_method, total_amount: order.total_amount, currency: order.currency, closes_at: order.closes_at ?? null } });
});

export const getOrder = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { id } = parseParams(UuidParamSchema, req.params);
    const userId = req.user!.id;

    // buyer_id/seller_id reference auth.users, so PostgREST cannot embed public.users — look them up separately.
    const { data: order, error } = await supabase.from('orders')
        .select('*, product:products(*), timeline:order_timeline(*)')
        .eq('id', id).maybeSingle();
    if (error) throw error;
    if (!order) throw notFound('Order not found');
    if (order.buyer_id !== userId && order.seller_id !== userId) throw forbidden('Unauthorized');

    const { data: people } = await supabase.from('users').select('id, name, avatar_url').in('id', [order.buyer_id, order.seller_id]);
    const byId = new Map((people ?? []).map(u => [u.id, u]));
    res.json({ order: { ...orderFor(order, userId), buyer: byId.get(order.buyer_id) ?? null, seller: byId.get(order.seller_id) ?? null } });
});

const loadMine = async (id: string, userId: string): Promise<{ order: OrderRow; isBuyer: boolean }> => {
    const { data: order, error } = await supabase.from('orders').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!order) throw notFound('Order not found');
    if (order.buyer_id !== userId && order.seller_id !== userId) throw forbidden('Unauthorized');
    return { order, isBuyer: order.buyer_id === userId };
};

/** Dual confirmation: each party confirms once; when both have, the order completes through the escrow release path. */
export const confirmOrderByParty = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { id } = parseParams(UuidParamSchema, req.params);
    const userId = req.user!.id;
    const { order, isBuyer } = await loadMine(id, userId);

    // Never let an unpaid / cancelled / disputed order be "completed" by two confirmations.
    const blocked = confirmBlockReason(order);
    if (blocked) throw badRequest(blocked);
    if (isBuyer ? order.buyer_confirmed_at : order.seller_confirmed_at) return res.json({ message: 'Already confirmed', order });

    // The buyer asked for the money back and the seller says it was handed over: the two disagree.
    if (!isBuyer && order.cancel_asked_at) return handedOver(order, userId, res);

    const now = new Date().toISOString();
    const { data: updatedOrder, error } = await supabase.from('orders').update({
        ...(isBuyer ? { buyer_confirmed_at: now, cancel_asked_at: null } : { seller_confirmed_at: now }),
        // Whoever stays silent has two days (services/autoCompleteService.ts); this is the latest it can take.
        ...(order.closes_at ? { closes_at: new Date(dayEnd(Date.now() + WAITS.met)).toISOString() } : {}),
        updated_at: now,
    }).eq('id', id).eq('status', order.status).select().maybeSingle();
    if (error) throw error;
    if (!updatedOrder) throw conflict('Order changed state; please reload and try again');

    const party = isBuyer ? 'buyer' : 'seller';
    await supabase.from('order_timeline').insert({
        order_id: id, event_type: `${party}_confirmed`, description: `${isBuyer ? 'Buyer' : 'Seller'} confirmed`, created_by: userId,
    });

    if (updatedOrder.buyer_confirmed_at && updatedOrder.seller_confirmed_at) {
        // Both parties confirmed: complete the order through the shared release path so an
        // online payment is actually transferred (or queued for manual payout) — never
        // just stamped 'completed' with the money still in escrow.
        const outcome = await releaseEscrow(updatedOrder, {
            actorId: userId,
            source: 'dual_confirm',
            description: 'Both parties confirmed — order completed',
        });
        if (!outcome.ok) throw new HttpError(outcome.code, outcome.error);

        const { data: completedOrder } = await supabase.from('orders').select('*').eq('id', id).single();
        return res.json({ message: 'Order Completed', order: completedOrder, completed: true, release: outcome });
    }

    tellOrderEvent(id, `${party}_confirmed`, {}, userId);
    res.json({ message: 'Confirmed, waiting for other party', order: updatedOrder, completed: false });
});

/** Nobody arranges to meet in half a year; it also keeps an order from staying open that long. */
const FARTHEST_MEETUP_MS = 60 * 86_400_000;

export const arrangeMeetup = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { id } = parseParams(UuidParamSchema, req.params);
    const input = parseBody(ArrangeMeetupSchema, req.body);
    const userId = req.user!.id;
    const { order } = await loadMine(id, userId);

    if (order.order_type !== 'meetup') throw badRequest('Not a meetup order');
    if (!isOrderStatus(order.status)) throw badRequest(`Unknown order status "${order.status}"`);

    if (!['paid', 'escrow_held', 'meetup_arranged', 'pending_payment'].includes(order.status) || order.seller_confirmed_at || order.buyer_confirmed_at) throw conflict('Order changed');
    if (!input.acceptId) {
        const at = input.time ? Date.parse(input.time) : NaN;
        if (!(at > Date.now())) throw badRequest('Choose a future time');
        if (at > Date.now() + FARTHEST_MEETUP_MS) throw badRequest('Choose a time within the next 60 days');
        const proposal = { ...input, id: randomUUID(), by: userId };
        const { data, error } = await supabase.from('orders').update({ meetup_proposal: proposal })
            .eq('id', id).eq('status', order.status).is('seller_confirmed_at', null).is('buyer_confirmed_at', null).select().maybeSingle();
        if (error) throw error;
        if (!data) throw conflict('Order changed');
        tellOrderEvent(id, 'meetup_proposed', { location: input.location, time: input.time, zone: input.zone }, userId);
        res.json({ order: data });
        return;
    }
    const proposal = order.meetup_proposal;
    if (!proposal || proposal.id !== input.acceptId || proposal.by === userId || !(Date.parse(proposal.time) > Date.now())) throw conflict('Proposal changed or expired');
    const { location, time, lat, lng, zone } = proposal;
    const meetupPatch: Record<string, unknown> = {
        meetup_proposal: null,
        meetup_location: location, meetup_time: time ?? null, meetup_location_lat: lat ?? null, meetup_location_lng: lng ?? null,
        meetup_confirmed_by_buyer: true, meetup_confirmed_by_seller: true,
    };
    const timeline = {
        event_type: 'meetup_arranged', description: `Meetup Arranged: ${location}`, created_by: userId, metadata: { location, time },
    };

    let updatedOrder: Record<string, any>;
    if (order.status === 'pending_payment') {
        // Unpaid online order: keep the meetup details but stay in pending_payment until the money arrives.
        const { data, error } = await supabase.from('orders')
            .update({ ...meetupPatch, updated_at: new Date().toISOString() })
            .eq('id', id).eq('status', 'pending_payment').eq('meetup_proposal->>id', proposal.id).select();
        if (error) throw error;
        if (!data?.length) throw conflict('Order changed state; please reload and try again');
        updatedOrder = data[0];
        await supabase.from('order_timeline').insert({ order_id: id, ...timeline });
    } else {
        // A new date starts the clock again, and takes back a request to cancel.
        const clock = order.closes_at ? { closes_at: closesAt({ ...order, status: 'meetup_arranged', meetup_time: time, cancel_asked_at: null }), reminded_at: null, cancel_asked_at: null } : {};
        // paid / escrow_held / meetup_arranged → meetup_arranged; anything else is rejected by the state machine.
        const outcome = await transitionOrder({ orderId: id, from: order.status, to: 'meetup_arranged', patch: { ...meetupPatch, ...clock }, where: q => q.eq('meetup_proposal->>id', proposal.id).is('seller_confirmed_at', null).is('buyer_confirmed_at', null), timeline });
        if (!outcome.ok) {
            const message = outcome.code === 400 ? `Cannot arrange a meetup for an order in status "${order.status}"` : outcome.error;
            throw new HttpError(outcome.code, message);
        }
        updatedOrder = outcome.order;
    }

    tellOrderEvent(id, 'meetup_arranged', { location, time, zone }, userId);
    res.json({ order: updatedOrder });
});

/**
 * POST /api/orders/:id/cancel — what it does depends on what was paid and where the thing is (domain/orderStatus.ts `cancelWay`):
 * closes the order, gives the buyer everything back, or asks the seller first.
 */
export const cancelOrder = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { id } = parseParams(UuidParamSchema, req.params);
    const { reason, relist } = parseBody(CancelOrderSchema, req.body ?? {});
    const userId = req.user!.id;
    const { order, isBuyer } = await loadMine(id, userId);

    const how = cancelWay(order, userId);
    if ('blocked' in how) throw badRequest(how.blocked);

    if (how.way === 'close') {
        // An order that was never paid was never news for the seller.
        const known = order.status !== 'pending_payment';
        const outcome = await cancelOrderTransition({ order, actorId: userId, reason });
        if (!outcome.ok) throw new HttpError(outcome.code, outcome.error);
        if (known) tellOrderEvent(id, 'cancelled', { reason: isBuyer ? 'buyer' : 'seller' }, userId);
        return res.json({ success: true, way: how.way, order: outcome.order });
    }

    if (how.way === 'refund') {
        const listing: AfterRefund = isBuyer || relist !== false ? 'sale' : 'keep';
        const outcome = await refundOrder(order as Parameters<typeof refundOrder>[0], { actorId: userId, because: isBuyer ? 'buyer' : 'seller', listing, note: reason?.trim() || null });
        if (!outcome.ok) throw new HttpError(outcome.code, outcome.error);
        const { data: now } = await supabase.from('orders').select('*').eq('id', id).maybeSingle();
        return res.json({ success: true, way: how.way, order: now });
    }

    // Paid online for a deal in person: the seller says first whether it was handed over.
    const asked = new Date().toISOString();
    const { data: waiting, error } = await supabase.from('orders')
        .update({ cancel_asked_at: asked, closes_at: closesAt({ ...order, cancel_asked_at: asked }), reminded_at: null, updated_at: asked })
        .eq('id', id).eq('status', order.status).is('cancel_asked_at', null).is('buyer_confirmed_at', null).is('seller_confirmed_at', null).select().maybeSingle();
    if (error) throw error;
    if (!waiting) throw conflict('Order changed state; please reload and try again');
    await supabase.from('order_timeline').insert({ order_id: id, event_type: 'cancel_asked', description: `Buyer asked to cancel${reason?.trim() ? `: ${reason.trim()}` : ''}`, created_by: userId });
    tellOrderEvent(id, 'cancel_asked', {}, userId);
    res.json({ success: true, way: how.way, order: waiting });
});

const handedOver = async (order: OrderRow, sellerId: string, res: { json: (body: unknown) => unknown }) => {
    if (!(await toSupport(order, 'handed_over', 'The buyer asked to cancel and the seller says that it was handed over', sellerId))) throw conflict('Order changed state; please reload and try again');
    const { data: now } = await supabase.from('orders').select('*').eq('id', order.id).maybeSingle();
    return res.json({ success: true, order: now, disputed: true });
};

/** POST /api/orders/:id/cancel-answer — the seller: "not handed over" gives the money back, "handed over" leaves it to support. */
export const answerCancel = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { id } = parseParams(UuidParamSchema, req.params);
    const { handedOver: hasIt } = parseBody(CancelAnswerSchema, req.body);
    const userId = req.user!.id;
    const { order, isBuyer } = await loadMine(id, userId);
    if (isBuyer) throw forbidden('Only the seller can answer');
    if (!order.cancel_asked_at || isTerminal(order.status)) throw conflict('Order changed state; please reload and try again');
    if (hasIt) return handedOver(order, userId, res);
    const outcome = await refundOrder(order as Parameters<typeof refundOrder>[0], { actorId: userId, because: 'buyer', listing: 'sale' });
    if (!outcome.ok) throw new HttpError(outcome.code, outcome.error);
    const { data: now } = await supabase.from('orders').select('*').eq('id', id).maybeSingle();
    res.json({ success: true, order: now });
});

/** POST /api/orders/:id/more-time — the buyer: the parcel is not here yet, so the money stays where it is for another week. */
export const askMoreTime = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { id } = parseParams(UuidParamSchema, req.params);
    const userId = req.user!.id;
    const { order, isBuyer } = await loadMine(id, userId);
    if (!isBuyer) throw forbidden('Only the buyer can ask for more time');
    if (order.status !== 'shipped' || !isPaymentSettled(order)) throw badRequest(`Not possible in status "${order.status}"`);
    const times = Number(order.more_time) || 0;
    if (!order.closes_at || times >= MORE_TIMES) throw badRequest('It has been long enough: open a dispute instead');
    const until = new Date(dayEnd(Math.max(Date.now(), Date.parse(order.closes_at)) + WAITS.moreTime)).toISOString();
    const { data: longer, error } = await supabase.from('orders').update({ closes_at: until, reminded_at: null, more_time: times + 1, updated_at: new Date().toISOString() })
        .eq('id', id).eq('status', 'shipped').eq('more_time', times).select().maybeSingle();
    if (error) throw error;
    if (!longer) throw conflict('Order changed state; please reload and try again');
    await supabase.from('order_timeline').insert({ order_id: id, event_type: 'more_time', description: `The buyer says it has not arrived; the money waits until ${until}`, created_by: userId });
    tellOrderEvent(id, 'more_time', {}, userId);
    res.json({ success: true, order: longer });
});
