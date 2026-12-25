import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api/client';
import { queryKeys } from '@/lib/queryClient';

export type BankReturn = 'booking' | 'paid' | 'returned' | 'checking' | 'refused';

/**
 * Some banks check a card on a page of their own and send the buyer back to /orders?id=…&payment_intent=…&redirect_status=….
 * The payment is booked at once instead of waiting for Stripe's message, and the address is cleaned so that a reload repeats nothing.
 */
export const useBankReturn = (userId: string | undefined): BankReturn | null => {
    const client = useQueryClient();
    const [params, setParams] = useSearchParams();
    const [state, setState] = useState<BankReturn | null>(null);
    const seen = useRef('');
    const orderId = params.get('id'), paymentIntentId = params.get('payment_intent'), refused = params.get('redirect_status') === 'failed';

    useEffect(() => {
        if (!userId || !orderId || !paymentIntentId || seen.current === paymentIntentId) return;
        seen.current = paymentIntentId;
        setParams({ id: orderId }, { replace: true });
        if (refused) { setState('refused'); return; }
        setState('booking');
        api.post<{ returned?: boolean }>('/api/stripe/confirm-payment', { orderId, paymentIntentId }, { auth: 'required' })
            .then(r => setState(r.returned ? 'returned' : 'paid'))
            // Still on its way, or no connection: the order says so by itself once it is through. 400: not paid after all.
            .catch(e => setState(e instanceof ApiError && e.status === 400 && /not succeeded/i.test(e.message) ? 'refused' : 'checking'))
            .finally(() => client.invalidateQueries({ queryKey: queryKeys.orders(userId) }));
    }, [userId, orderId, paymentIntentId, refused, setParams, client]);
    return state;
};
