import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { useLanguage, useLocale } from '@/i18n';
import { useCopy } from '@/i18n/useCopy';
import { useRegion } from '@/contexts/RegionContext';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { getStripePromise, STRIPE_APPEARANCE } from '@/lib/stripe';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/primitives';
import type { Product } from '@/types';

interface Plan { id: 'd1' | 'd3' | 'd7'; hours: number; amount: number; currency: string }
interface Intent { promotionId: string; clientSecret: string; amount: number; currency: string; hours: number }

const PayStep: React.FC<{ intent: Intent; onPaid: (endsAt: string | null) => void }> = ({ intent, onPaid }) => {
    const { t } = useLanguage();
    const { formatCurrency } = useRegion();
    const stripe = useStripe();
    const elements = useElements();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const pay = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!stripe || !elements) return;
        setBusy(true);
        setError(null);
        const { error: payError, paymentIntent } = await stripe.confirmPayment({
            elements, redirect: 'if_required',
            confirmParams: { return_url: `${window.location.origin}/ventas` },
        });
        if (payError || paymentIntent?.status !== 'succeeded') {
            setError(payError?.message || t('pay.failed'));
            setBusy(false);
            return;
        }
        try {
            const res = await api.post<{ status: string; endsAt: string | null }>('/api/promotions/confirm', { promotionId: intent.promotionId }, { auth: 'required' });
            onPaid(res.endsAt);
        } catch {
            // Charged: the webhook activates it within seconds even if this call failed.
            onPaid(null);
        }
    };

    return (
        <form onSubmit={pay} className="space-y-4">
            <PaymentElement />
            {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{error}</p>}
            <Button type="submit" size="lg" block loading={busy} disabled={!stripe}>
                {t('promo.pay', { amount: formatCurrency(intent.amount, intent.currency) })}
            </Button>
        </form>
    );
};

/**
 * "Destacar": pick 1/3/7 days, pay by card, the listing is pinned to the top of the feed.
 * A still-running promotion is extended, never overlapped.
 */
export const PromoteSheet: React.FC<{ product: Product | null; onClose: () => void; onPromoted?: (id: string) => void }> = ({ product, onClose, onPromoted }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const locale = useLocale();
    const { formatCurrency } = useRegion();
    const qc = useQueryClient();
    const [selected, setSelected] = useState<Plan['id']>('d3');
    const [intent, setIntent] = useState<Intent | null>(null);
    const [creating, setCreating] = useState(false);

    const { data } = useQuery({
        queryKey: ['promotions', 'plans'],
        queryFn: () => api.get<{ plans: Plan[]; available: boolean }>('/api/promotions/plans'),
        staleTime: 60 * 60_000,
        enabled: !!product,
    });
    const plans = data?.plans ?? [];
    const supported = (product?.currency || 'MXN').toUpperCase() === 'MXN' && data?.available !== false;

    const close = () => { setIntent(null); onClose(); };

    const start = async () => {
        if (!product) return;
        setCreating(true);
        try {
            setIntent(await api.post<Intent>('/api/promotions/intent', { productId: product.id, plan: selected }, { auth: 'required' }));
        } catch (err) {
            notify.fromError(err, t('promo.start_failed'));
        } finally {
            setCreating(false);
        }
    };

    const done = (endsAt: string | null) => {
        if (!product) return;
        notify.success(endsAt ? t('promo.active_until', { date: new Date(endsAt).toLocaleDateString(locale, { day: 'numeric', month: 'long' }) }) : t('promo.activating'));
        onPromoted?.(product.id);
        qc.invalidateQueries({ queryKey: ['products'] });
        close();
    };

    const days = (h: number) => Math.round(h / 24);

    return (
        <Sheet open={!!product} onClose={close} variant="bottom" size="md" title={t('promo.title')} closeLabel={t('modal.close')}>
            {product && !supported ? (
                <p className="pb-2 text-[15px] leading-[22px] text-gray-600">{t('promo.unavailable')}</p>
            ) : intent ? (
                <Elements stripe={getStripePromise()} options={{ clientSecret: intent.clientSecret, appearance: STRIPE_APPEARANCE }}>
                    <PayStep intent={intent} onPaid={done} />
                </Elements>
            ) : (
                <div className="space-y-4">
                    <p className="text-[15px] leading-[22px] text-gray-600">{t('promo.pitch')}</p>
                    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t('promo.title')}>
                        {plans.map(p => {
                            const on = selected === p.id;
                            return (
                                <button
                                    key={p.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={on}
                                    onClick={() => setSelected(p.id)}
                                    className={`min-h-[84px] rounded-3xl border-[1.5px] p-3 text-left transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${on ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white hover:border-gray-900'}`}
                                >
                                    <span className="block text-[15px] font-semibold">{days(p.hours) === 1 ? c('1 día', '1 day', '1 天') : t('promo.days', { n: days(p.hours) })}</span>
                                    <span className="mt-0.5 block text-lg font-bold">{formatCurrency(p.amount, p.currency)}</span>
                                </button>
                            );
                        })}
                    </div>
                    <p className="text-[13px] leading-[19px] text-gray-500">{t('promo.note_top')} {t('promo.note_extend')} {t('promo.note_review')}</p>
                    <Button size="lg" block loading={creating} disabled={plans.length === 0} onClick={start}>{t('promo.continue')}</Button>
                </div>
            )}
        </Sheet>
    );
};
