import React, { useState } from 'react';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { useLanguage } from '@/i18n';
import { api } from '@/lib/api/client';
import { getStripePromise, STRIPE_APPEARANCE } from '@/lib/stripe';
import { Button } from '@/components/ui/primitives';

const CardForm: React.FC<{
    orderId: string;
    onSuccess: () => void;
    /** Paid, but somebody else was faster: the money is on its way back. */
    onReturned: () => void;
    onPending: () => void;
    onCancel: () => void;
}> = ({ orderId, onSuccess, onReturned, onPending, onCancel }) => {
    const { t } = useLanguage();
    const stripe = useStripe();
    const elements = useElements();
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();

        if (!stripe || !elements || isProcessing) return;

        setIsProcessing(true);

        try {
            const { error, paymentIntent } = await stripe.confirmPayment({
                elements,
                confirmParams: {
                    // Only for banks that check the card on a page of their own; the orders page takes it from there.
                    return_url: `${window.location.origin}/orders?id=${orderId}`,
                },
                redirect: 'if_required',
            });

            if (error) {
                setErrorMessage(error.message || t('pay.failed'));
                setIsProcessing(false);
            } else if (paymentIntent?.status === 'succeeded') {
                try {
                    const { returned } = await api.post<{ returned?: boolean }>(
                        '/api/stripe/confirm-payment',
                        { orderId, paymentIntentId: paymentIntent.id },
                        { auth: 'required' },
                    );
                    if (returned) onReturned();
                    else onSuccess();
                } catch {
                    onPending();
                }
            } else {
                onPending();
            }
        } catch {
            onPending();
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-5">
            <PaymentElement />
            {errorMessage && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{errorMessage}</p>}
            <Button type="submit" block size="lg" disabled={!stripe} loading={isProcessing}>
                {isProcessing ? t('pay.processing') : t('pay.now')}
            </Button>
            <Button block variant="ghost" disabled={isProcessing} onClick={onCancel}>
                {t('chat.cancel')}
            </Button>
        </form>
    );
};

/** Card form for an order that already exists. `onPending`: charged or unclear, the order page tells. */
export const CardPayment: React.FC<{ orderId: string; clientSecret: string; onSuccess: () => void; onReturned: () => void; onPending: () => void; onCancel: () => void }> = ({ clientSecret, ...form }) => (
    <Elements stripe={getStripePromise()} options={{ clientSecret, appearance: STRIPE_APPEARANCE }}>
        <CardForm {...form} />
    </Elements>
);
