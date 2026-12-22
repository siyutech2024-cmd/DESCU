import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api/client';
import { queryKeys } from '@/lib/queryClient';
import { useLanguage, useLocale } from '@/i18n';
import { notify } from '@/lib/toast';
import { useCopy } from '@/i18n/useCopy';
import { useRegion } from '@/contexts/RegionContext';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { Button, Chip, Field, inputClass, type ChipTone } from '@/components/ui/primitives';

interface SellerPayoutCardProps {
    userId: string;
}

interface PayoutItem {
    id: string;
    total_amount: number;
    payoutAmount: number;
    status: string;
    payout_at: string | null;
    completed_at: string;
    products: {
        title: string;
        images: string[];
    };
}

interface PayoutSummary {
    totalEarned: number;
    pending: number;
    completed: number;
}

interface BankInfo {
    bank_clabe: string;
    bank_name: string;
    bank_holder_name: string;
}

interface PayoutData {
    payouts: PayoutItem[];
    summary: PayoutSummary;
}

const EMPTY_PAYOUTS: PayoutData = { payouts: [], summary: { totalEarned: 0, pending: 0, completed: 0 } };

const fetchPayouts = async (): Promise<PayoutData> => {
    try {
        const data = await api.get<{ payouts?: PayoutItem[]; summary?: PayoutSummary }>('/api/users/payouts', { auth: 'required' });
        return { payouts: data?.payouts || [], summary: data?.summary || EMPTY_PAYOUTS.summary };
    } catch (err) {
        // Old code ignored non-2xx responses (and skipped the call without a session); keep that quiet
        if (err instanceof ApiError) return EMPTY_PAYOUTS;
        throw err;
    }
};

export const SellerPayoutCard: React.FC<SellerPayoutCardProps> = ({ userId }) => {
    const { t } = useLanguage();
    const c = useCopy();
    const { formatCurrency } = useRegion();
    const locale = useLocale();
    const { data: payoutData = EMPTY_PAYOUTS, isLoading: payoutsLoading } = useQuery({
        queryKey: queryKeys.payouts(userId),
        queryFn: fetchPayouts,
        enabled: !!userId,
    });
    const { payouts, summary } = payoutData;
    const [bankInfo, setBankInfo] = useState<BankInfo | null>(null);
    const [bankLoading, setBankLoading] = useState(true);
    const [showAll, setShowAll] = useState(false);
    const [editingBank, setEditingBank] = useState(false);
    const [bankForm, setBankForm] = useState({ clabe: '', bankName: '', holderName: '' });
    const [saving, setSaving] = useState(false);
    const loading = payoutsLoading || bankLoading;

    useEffect(() => {
        let cancelled = false;
        // Fetch bank info (may fail if sellers table doesn't exist yet)
        const fetchBankInfo = async () => {
            try {
                const { bankInfo: seller } = await api.get<{ bankInfo: { bank_clabe: string; bank_name: string | null; bank_holder_name: string | null } | null }>('/api/users/bank-info', { auth: 'required' });

                if (!cancelled && seller?.bank_clabe) {
                    setBankInfo({
                        bank_clabe: seller.bank_clabe,
                        bank_name: seller.bank_name || '',
                        bank_holder_name: seller.bank_holder_name || ''
                    });
                    setBankForm({
                        clabe: seller.bank_clabe,
                        bankName: seller.bank_name || '',
                        holderName: seller.bank_holder_name || ''
                    });
                }
            } catch {
                // no bank info yet / endpoint unavailable — the form starts empty
            } finally {
                if (!cancelled) setBankLoading(false);
            }
        };
        fetchBankInfo();
        return () => {
            cancelled = true;
        };
    }, [userId]);

    const handleSaveBank = async () => {
        if (!bankForm.clabe || bankForm.clabe.length !== 18) {
            notify.error(t('payout.clabe_error'));
            return;
        }
        if (!bankForm.bankName.trim() || !bankForm.holderName.trim()) {
            notify.error(t('payout.bank_fields_required'));
            return;
        }

        setSaving(true);
        try {
            await api.post('/api/users/bank-info', {
                clabe: bankForm.clabe,
                bankName: bankForm.bankName,
                holderName: bankForm.holderName,
            }, { auth: 'required' });

            setBankInfo({
                bank_clabe: bankForm.clabe,
                bank_name: bankForm.bankName,
                bank_holder_name: bankForm.holderName
            });
            setEditingBank(false);
        } catch (err) {
            console.error('Save bank info error:', err);
            const detail = err instanceof ApiError && Array.isArray((err.body as any)?.details) ? (err.body as any).details[0]?.message : null;
            notify.error(detail || t('payout.save_error'));
        } finally {
            setSaving(false);
        }
    };

    const money = (n: number) => formatCurrency(Number(n) || 0, 'MXN');
    const STATUS: Record<string, { tone: ChipTone; text: string }> = {
        completed: { tone: 'success', text: t('payout.status_received') },
        processing: { tone: 'info', text: t('payout.status_processing') },
    };

    if (loading) return <div className="h-32 animate-pulse rounded-3xl bg-gray-100" role="status" aria-label={t('common.loading')} />;

    const shown = showAll ? payouts : payouts.slice(0, 3);
    const missing = 18 - bankForm.clabe.length;

    return (
        <div className="space-y-5">
            {summary.totalEarned > 0 && (
                <dl className="grid grid-cols-2 rounded-3xl bg-gray-100 py-4">
                    <div className="px-4"><dt className="text-[13px] text-gray-600">{t('payout.pending')}</dt><dd className="mt-0.5 text-xl font-bold">{money(summary.pending)}</dd></div>
                    <div className="border-l border-gray-300 px-4"><dt className="text-[13px] text-gray-600">{t('payout.received')}</dt><dd className="mt-0.5 text-xl font-bold">{money(summary.completed)}</dd></div>
                </dl>
            )}

            {bankInfo && !editingBank ? (
                <div className="flex items-center gap-3 rounded-3xl border border-gray-200 p-4">
                    <div className="min-w-0 flex-1">
                        <p className="text-[13px] text-gray-500">{t('payout.bank_account')}</p>
                        <p className="truncate text-[15px] font-semibold">{bankInfo.bank_name || c('Banco', 'Bank', '银行')} · {bankInfo.bank_clabe.slice(-4)}</p>
                        <p className="truncate text-[13px] text-gray-500">{bankInfo.bank_holder_name}</p>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => setEditingBank(true)}>{t('payout.edit')}</Button>
                </div>
            ) : editingBank ? (
                <form className="space-y-4 rounded-3xl border border-gray-200 p-4" onSubmit={e => { e.preventDefault(); void handleSaveBank(); }}>
                    <Field label={t('payout.clabe_label')} htmlFor="payout-clabe" hint={missing > 0 && bankForm.clabe ? t('payout.digits_remaining').replace('{0}', String(missing)) : undefined}>
                        <input id="payout-clabe" inputMode="numeric" autoComplete="off" value={bankForm.clabe} onChange={e => setBankForm({ ...bankForm, clabe: e.target.value.replace(/\D/g, '').slice(0, 18) })} placeholder={t('payout.clabe_placeholder')} className={`${inputClass} tracking-wide`} />
                    </Field>
                    <Field label={t('payout.bank_name')} htmlFor="payout-bank">
                        <input id="payout-bank" value={bankForm.bankName} onChange={e => setBankForm({ ...bankForm, bankName: e.target.value })} placeholder="BBVA, Santander…" className={inputClass} />
                    </Field>
                    <Field label={t('payout.holder_name')} htmlFor="payout-holder">
                        <input id="payout-holder" autoComplete="name" value={bankForm.holderName} onChange={e => setBankForm({ ...bankForm, holderName: e.target.value })} className={inputClass} />
                    </Field>
                    <div className="flex gap-2.5">
                        <Button
                            variant="secondary"
                            className="flex-1"
                            onClick={() => {
                                setEditingBank(false);
                                setBankForm({ clabe: bankInfo?.bank_clabe ?? '', bankName: bankInfo?.bank_name ?? '', holderName: bankInfo?.bank_holder_name ?? '' });
                            }}
                        >
                            {t('payout.cancel')}
                        </Button>
                        <Button type="submit" className="flex-1" loading={saving} disabled={missing !== 0}>{t('payout.save')}</Button>
                    </div>
                </form>
            ) : (
                <div className="rounded-3xl bg-gray-100 p-4">
                    <p className="text-[15px] leading-[22px]">{c('Las ventas en efectivo las cobras en mano. Para recibir los pagos en línea necesitamos tu CLABE.', 'Cash sales are paid to you in person. To receive online payments we need your CLABE.', '现金交易当面收款。要收线上付款，需要填写你的 CLABE。')}</p>
                    <Button size="sm" className="mt-3" onClick={() => setEditingBank(true)}>{c('Agregar mi cuenta', 'Add my account', '添加收款账户')}</Button>
                </div>
            )}

            {payouts.length > 0 && (
                <div>
                    <h3 className="text-sm font-bold">{t('payout.history')}</h3>
                    <ul className="mt-2 border-b border-gray-200">
                        {shown.map(p => {
                            const state = STATUS[p.status] ?? { tone: 'warning' as ChipTone, text: t('payout.status_pending') };
                            return (
                                <li key={p.id} className="flex items-center gap-3 border-t border-gray-200 py-3">
                                    <img src={p.products?.images?.[0] ? getOptimizedImageUrl(p.products.images[0], 'thumbnail') : undefined} alt="" className="h-12 w-12 flex-shrink-0 rounded-xl bg-gray-100 object-cover" />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-semibold">{p.products?.title || c('Artículo', 'Item', '商品')}</span>
                                        <span className="block text-[13px] text-gray-500">{new Date(p.completed_at).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                                    </span>
                                    <span className="flex flex-col items-end gap-1">
                                        <span className="text-[15px] font-bold">{money(p.payoutAmount)}</span>
                                        <Chip tone={state.tone}>{state.text}</Chip>
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                    {payouts.length > 3 && <Button variant="ghost" size="sm" className="mt-1 !px-0" onClick={() => setShowAll(!showAll)}>{showAll ? t('payout.collapse') : `${t('payout.view_all')} (${payouts.length})`}</Button>}
                </div>
            )}
        </div>
    );
};
