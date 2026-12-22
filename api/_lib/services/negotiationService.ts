import { supabase } from '../db/supabase.js';
import { createNotifications } from './notificationService.js';
import type { NegotiationAction } from '../schemas/negotiations.js';

/**
 * Recording the answer to an offer: the negotiation row, the card in the chat, the notification
 * and the state shown on the original offer card. Used by the person who answers
 * (negotiationController) and by the seller's assistant when it counters.
 */

const RESPONSE_PIN_MS = 24 * 60 * 60 * 1000;

const STATUS: Record<NegotiationAction, 'accepted' | 'rejected' | 'countered'> = {
    accept: 'accepted',
    reject: 'rejected',
    counter: 'countered',
};

export interface NegotiationRow {
    id: string;
    conversation_id: string;
    product_id: string;
    buyer_id: string;
    seller_id: string;
    original_price: number | string;
    offered_price: number | string;
    counter_price?: number | string | null;
    status: string;
}

export interface SettleInput {
    negotiation: NegotiationRow;
    action: NegotiationAction;
    counterPrice?: number;
    /** Who answers: the seller, or the buyer settling the seller's counter. */
    actorId: string;
    /** True when the seller's assistant answers (labelled as such in the chat). */
    assistant?: boolean;
}

/** Returns the changed columns, or null when somebody else settled the negotiation first. */
export const settleNegotiation = async ({ negotiation, action, counterPrice, actorId, assistant = false }: SettleInput): Promise<Record<string, unknown> | null> => {
    const id = negotiation.id;
    // Accepting a counter settles at the seller's price; accepting an offer at the buyer's.
    const settlesCounter = negotiation.status === 'countered';
    const { data: product } = await supabase
        .from('products')
        .select('title')
        .eq('id', negotiation.product_id)
        .maybeSingle();

    const now = new Date().toISOString();
    const status = STATUS[action];
    const updateData: Record<string, unknown> = { responded_at: now, updated_at: now, status };
    const messageContent: Record<string, unknown> = {
        negotiationId: id,
        originalPrice: negotiation.original_price,
        proposedPrice: negotiation.offered_price,
        respondedAt: now,
        productTitle: product?.title || 'Unknown Product',
        status,
        ...(assistant ? { assistant: true } : {}),
    };

    let responseText: string;
    switch (action) {
        case 'accept': {
            const finalPrice = settlesCounter ? negotiation.counter_price : negotiation.offered_price;
            messageContent.finalPrice = finalPrice;
            if (settlesCounter) updateData.offered_price = finalPrice;
            responseText = `✅ ${finalPrice}`;
            // The agreed price applies to THIS buyer's order only (orderController.createOrder
            // picks it up); the public listing price is untouched.
            break;
        }
        case 'reject':
            responseText = '❌';
            break;
        case 'counter':
            updateData.counter_price = counterPrice;
            messageContent.counterPrice = counterPrice;
            responseText = `💬 ${counterPrice}`;
            break;
    }

    const { data: changed, error: updateError } = await supabase
        .from('price_negotiations')
        .update(updateData)
        .eq('id', id).eq('status', negotiation.status).select('id').maybeSingle();
    if (updateError) throw updateError;
    if (!changed) return null;

    const { error: msgError } = await supabase.from('messages').insert({
        conversation_id: negotiation.conversation_id,
        sender_id: actorId,
        text: responseText,
        message_type: 'price_negotiation_response',
        content: JSON.stringify(messageContent),
        is_pinned: true,
        pinned_until: new Date(Date.now() + RESPONSE_PIN_MS),
    });
    if (msgError) console.error(`[Negotiation] Failed to insert response message for ${id}:`, msgError);

    const offerTitles = { accept: 'Aceptaron tu oferta', reject: 'Rechazaron tu oferta', counter: 'Te hicieron una contraoferta' } as const;
    await createNotifications([{
        userId: settlesCounter ? negotiation.seller_id : negotiation.buyer_id, type: 'offer_event', title: offerTitles[action], body: product?.title ?? '',
        productId: negotiation.product_id, conversationId: negotiation.conversation_id,
        data: { event: status, price: action === 'counter' ? counterPrice : messageContent.finalPrice ?? negotiation.offered_price, productTitle: product?.title ?? null },
    }]);

    // Flip the status on the original proposal card so the buyer's chat reflects the outcome.
    const { data: originalMsg } = await supabase
        .from('messages')
        .select('id, content')
        .eq('conversation_id', negotiation.conversation_id)
        .eq('message_type', 'price_negotiation')
        .ilike('content', `%${id}%`)
        .maybeSingle();

    if (originalMsg) {
        try {
            const updatedContent = JSON.parse(originalMsg.content);
            updatedContent.status = status;
            if (action === 'counter') updatedContent.counterPrice = counterPrice;
            if (action === 'accept') updatedContent.finalPrice = messageContent.finalPrice;

            await supabase
                .from('messages')
                .update({ content: JSON.stringify(updatedContent) })
                .eq('id', originalMsg.id);
        } catch (parseError) {
            console.error(`[Negotiation] Failed to update original proposal message for ${id}:`, parseError);
        }
    }
    return updateData;
};
