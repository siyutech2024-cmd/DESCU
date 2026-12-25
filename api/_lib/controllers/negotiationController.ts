import { supabase } from '../db/supabase.js';
import { asyncHandler, badRequest, forbidden, notFound, parseBody, parseParams } from '../lib/http.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';
import { isParticipant } from './chatController.js';
import { createNotifications } from '../services/notificationService.js';
import { endOffer, hasEnded, offerEnds, settleNegotiation } from '../services/negotiationService.js';
import { answerOffer } from '../services/sellerAssistantService.js';
import {
    NegotiationIdParamSchema,
    ProductIdParamSchema,
    ProposeNegotiationSchema,
    RespondNegotiationSchema,
} from '../schemas/negotiations.js';

/**
 * Price negotiation handlers: the buyer proposes inside a conversation, the seller
 * accepts / rejects / counters. Every guard here is authorization-relevant — the caller
 * must be a participant, the product must belong to the conversation, only the
 * non-seller participant may propose, only the recorded seller may respond.
 */

const PROPOSAL_PIN_MS = 48 * 60 * 60 * 1000;
/** Offers under 30% of the asking price are refused outright. */
const MIN_OFFER_RATIO = 0.3;

export const proposeNegotiation = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { conversationId, productId, proposedPrice: offeredPrice } = parseBody(ProposeNegotiationSchema, req.body);
    const userId = req.user!.id;

    const { data: conversation, error: convError } = await supabase
        .from('conversations')
        .select('id, product_id, user1_id, user2_id')
        .eq('id', conversationId)
        .maybeSingle();
    if (convError) throw convError;
    if (!conversation) throw notFound('Conversation not found');

    // Caller must be in the conversation, and the conversation must be about this product.
    if (!isParticipant(conversation, userId)) throw forbidden('Not a participant of this conversation');
    if (conversation.product_id !== productId) throw badRequest('Conversation does not belong to this product');

    const { data: product, error: productError } = await supabase
        .from('products')
        .select('id, seller_id, seller_name, price, currency, title, status')
        .eq('id', productId)
        .maybeSingle();
    if (productError) throw productError;
    if (!product) throw notFound('Product not found');
    if (product.status !== 'active') throw badRequest('Product is not available');
    // Lowball floor: below this the seller would only ever decline (the client shows the same limit).
    const minOffer = Math.ceil(Number(product.price) * MIN_OFFER_RATIO);
    if (Number(product.price) > 0 && offeredPrice < minOffer) throw badRequest(`Offer too low: minimum ${minOffer}`);
    if (offeredPrice >= Number(product.price)) throw badRequest('Offer must be below the asking price');

    // The seller must be one side of the conversation; the other side is the buyer.
    const sellerId: string = product.seller_id;
    if (!isParticipant(conversation, sellerId)) throw badRequest('Conversation does not include the product seller');
    const buyerId = conversation.user1_id === sellerId ? conversation.user2_id : conversation.user1_id;

    // Only the buyer may open a negotiation.
    if (buyerId !== userId) throw forbidden('Only the buyer can propose a price');

    // A new offer takes the place of the one before it. Offers from before there was an end stay as they are.
    const { data: earlier } = await supabase.from('price_negotiations').select('id, conversation_id, status')
        .eq('conversation_id', conversationId).in('status', ['pending', 'countered']).not('expires_at', 'is', null).is('expired_at', null);
    for (const offer of earlier ?? []) await endOffer(offer);

    const { data: negotiation, error: negError } = await supabase
        .from('price_negotiations')
        .insert({
            conversation_id: conversationId,
            product_id: productId,
            buyer_id: buyerId,
            seller_id: sellerId,
            original_price: product.price,
            offered_price: offeredPrice,
            proposed_by: userId,
            status: 'pending',
            expires_at: offerEnds(),
        })
        .select()
        .single();
    if (negError) throw negError;

    // Pinned negotiation card in the chat; a failure here must not undo the negotiation itself.
    const { error: messageError } = await supabase.from('messages').insert({
        conversation_id: conversationId,
        sender_id: userId,
        text: `💰 ${offeredPrice} (${product.price})`,
        message_type: 'price_negotiation',
        content: JSON.stringify({
            negotiationId: negotiation.id,
            originalPrice: product.price,
            proposedPrice: offeredPrice,
            productTitle: product.title,
            status: 'pending',
            expiresAt: negotiation.expires_at ?? null,
        }),
        is_pinned: true,
        pinned_until: new Date(Date.now() + PROPOSAL_PIN_MS),
    });
    if (messageError) console.error(`[Negotiation] Failed to insert proposal message for ${negotiation.id}:`, messageError);
    // The seller's assistant may counter low offers on its own; everything else waits for the seller.
    const countered = await answerOffer({ negotiation, product });
    if (!countered) {
        await createNotifications([{
            userId: sellerId, type: 'offer_event', body: product.title ?? '',
            productId, conversationId, data: { event: 'proposed', role: 'seller', price: offeredPrice, currency: product.currency ?? 'MXN', productTitle: product.title ?? null },
        }]);
    }

    res.json({ negotiation: countered ? { ...negotiation, ...countered } : negotiation });
});

export const respondToNegotiation = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { id } = parseParams(NegotiationIdParamSchema, req.params);
    const { action, counterPrice } = parseBody(RespondNegotiationSchema, req.body);
    const userId = req.user!.id;

    const { data: negotiation, error: negError } = await supabase
        .from('price_negotiations')
        .select('*')
        .eq('id', id)
        .maybeSingle();
    if (negError) throw negError;
    if (!negotiation) throw notFound('Negotiation not found');

    if (hasEnded(negotiation)) throw badRequest('This offer has ended');
    // A counter is a seller offer: only its original buyer can settle it.
    const counter = negotiation.status === 'countered';
    if (counter) {
        if (negotiation.buyer_id !== userId || action === 'counter') throw forbidden('Only the buyer may accept or decline this counter');
        if (action === 'accept' && !(Number(negotiation.counter_price) > 0 && Number(negotiation.counter_price) <= Number(negotiation.original_price))) throw badRequest('Invalid price');
    } else {
        if (negotiation.seller_id !== userId) throw forbidden('Only seller can respond');
        if (negotiation.status !== 'pending') throw badRequest('Negotiation already processed');
    }
    if (action === 'counter' && Number(counterPrice) > Number(negotiation.original_price)) throw badRequest('Invalid price');
    const updateData = await settleNegotiation({ negotiation, action, counterPrice, actorId: userId });
    if (!updateData) throw badRequest('Negotiation already processed');

    res.json({ success: true, action, negotiation: updateData });
});

/** Negotiation history for a product, restricted to conversations the caller participates in. */
export const getProductNegotiations = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { productId } = parseParams(ProductIdParamSchema, req.params);
    const userId = req.user!.id;

    const { data: negotiations, error } = await supabase
        .from('price_negotiations')
        .select('*, conversation:conversations(*)')
        .eq('product_id', productId)
        .order('created_at', { ascending: false });
    if (error) throw error;

    const filtered = (negotiations || []).filter(n => n.conversation && isParticipant(n.conversation, userId));

    res.json({ negotiations: filtered });
});
