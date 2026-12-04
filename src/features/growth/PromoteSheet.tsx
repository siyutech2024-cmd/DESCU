import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { Check, Lock, TrendingUp, Zap } from 'lucide-react';
import { useLanguage } from '@/i18n';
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
            confirmParams: { return_url: `${window.location.origin}/profile` },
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
            {error && <p role="alert" className="text-sm font-medium text-red-600 bg-red-50 rounded-xl p-3">{error}</p>}
            <Button type="submit" size="lg" block loading={busy} disabled={!stripe} icon={<Lock size={18} />}>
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
    const { t } = useLanguage();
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
        notify.success(endsAt ? t('promo.active_until', { date: new Date(endsAt).toLocaleString() }) : t('promo.activating'));
        onPromoted?.(product.id);
        qc.invalidateQueries({ queryKey: ['products'] });
        close();
    };

    const days = (h: number) => Math.round(h / 24);

    return (
        <Sheet open={!!product} onClose={close} variant="bottom" size="md" title={<span className="flex items-center gap-2"><Zap size={20} className="text-amber-500 fill-amber-400" />{t('promo.title')}</span>}>
            {product && !supported ? (
                <p className="text-sm text-gray-600 bg-gray-50 rounded-2xl p-4">{t('promo.unavailable')}</p>
            ) : intent ? (
                <Elements stripe={getStripePromise()} options={{ clientSecret: intent.clientSecret, appearance: STRIPE_APPEARANCE }}>
                    <PayStep intent={intent} onPaid={done} />
                </Elements>
            ) : (
                <div className="space-y-4">
                    <p className="text-sm text-gray-600 flex items-start gap-2"><TrendingUp size={16} className="text-brand-600 mt-0.5 flex-shrink-0" />{t('promo.pitch')}</p>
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
                                    className={`relative min-h-[88px] rounded-2xl border-2 p-3 text-center transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${on ? 'border-brand-600 bg-brand-50' : 'border-gray-200 bg-white hover:border-brand-200'}`}
                                >
                                    {p.id === 'd3' && <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-amber-400 text-[10px] font-extrabold text-amber-950 whitespace-nowrap">{t('promo.popular')}</span>}
                                    <span className="block text-lg font-black text-gray-900">{t('promo.days', { n: days(p.hours) })}</span>
                                    <span className="block text-sm font-bold text-brand-700 tabular-nums mt-1">{formatCurrency(p.amount, p.currency)}</span>
                                    {on && <Check size={14} className="absolute top-2 right-2 text-brand-600" />}
                                </button>
                            );
                        })}
                    </div>
                    <ul className="text-xs text-gray-500 space-y-1">
                        <li>• {t('promo.note_top')}</li>
                        <li>• {t('promo.note_extend')}</li>
                        <li>• {t('promo.note_review')}</li>
                    </ul>
                    <Button size="lg" block loading={creating} disabled={plans.length === 0} onClick={start} icon={<Zap size={18} />}>{t('promo.continue')}</Button>
                </div>
            )}
        </Sheet>
    );
};
