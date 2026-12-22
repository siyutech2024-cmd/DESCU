import React, { useState } from 'react';
import type { Product } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { Sheet } from '@/components/ui/Sheet';
import { AgentLine, Button, Field, inputClass } from '@/components/ui/primitives';
import type { UsedPrice } from '../../../../api/_lib/domain/usedPrice';
import { checkUsedPrice } from '../analyzeApi';
import type { ApiProduct } from '../productMapper';
import { SellerFeeHint } from './SellerFeeHint';

/**
 * Edit title, price and description of your own listing. A price-only change stays live; text
 * changes go back through review (the server decides and says so).
 */
export const EditListingSheet: React.FC<{
    product: Product;
    paused?: boolean;
    onClose: () => void;
    onSaved: (id: string, change: Partial<ApiProduct>) => void;
}> = ({ product, paused = false, onClose, onSaved }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const { formatCurrency } = useRegion();
    const currency = product.currency || 'MXN';
    const [title, setTitle] = useState(product.title);
    const [price, setPrice] = useState(String(product.price));
    const [description, setDescription] = useState(product.description ?? '');
    const [busy, setBusy] = useState(false);
    const [checking, setChecking] = useState(false);
    const [advice, setAdvice] = useState<UsedPrice | 'none' | null>(null);

    const patch: Record<string, unknown> = {};
    if (title.trim() && title.trim() !== product.title) patch.title = title.trim();
    if (Number(price) > 0 && Number(price) !== Number(product.price)) patch.price = Number(price);
    if (description !== (product.description ?? '')) patch.description = description;
    const needsReview = 'title' in patch || 'description' in patch;

    const compare = async () => {
        setChecking(true);
        try {
            const r = await checkUsedPrice({ title: title.trim() || product.title, currency, productId: product.id });
            setAdvice(r.pricing ?? 'none');
        } catch {
            setAdvice('none');
        } finally {
            setChecking(false);
        }
    };

    const save = async () => {
        setBusy(true);
        try {
            const r = await api.patch<{ product?: ApiProduct; needsReview?: boolean }>(`/api/products/${product.id}`, patch, { auth: 'required' });
            onSaved(product.id, r?.product ?? (patch as Partial<ApiProduct>));
            notify.success(r?.needsReview ? t('edit.saved_review') : t('edit.saved'));
            onClose();
        } catch (err) {
            notify.fromError(err, t('toast.action_failed'));
        } finally {
            setBusy(false);
        }
    };

    const money = (n: number) => formatCurrency(n, currency);
    return (
        <Sheet
            open
            onClose={onClose}
            variant="bottom"
            size="md"
            title={t('edit.title')}
            closeLabel={t('modal.close')}
            footer={<Button size="lg" block loading={busy} disabled={Object.keys(patch).length === 0} onClick={save}>{t('profile.save')}</Button>}
        >
            <div className="space-y-5 pb-5">
                <div>
                    <Field label={`${t('modal.label.price')} (${currency})`} htmlFor="edit-price">
                        <input id="edit-price" inputMode="decimal" autoComplete="off" value={price} onChange={e => setPrice(e.target.value.replace(/,/g, '').replace(/[^\d.]/g, '').slice(0, 11))} className={`${inputClass} !text-xl font-bold`} />
                    </Field>
                    {advice === null ? (
                        <Button size="sm" variant="agent" className="mt-2.5" loading={checking} onClick={compare}>{c('¿En cuánto se vende usado?', 'What does it sell for used?', '二手能卖多少？')}</Button>
                    ) : (
                        <AgentLine className="mt-3">
                            {advice === 'none'
                                ? c('No encontré usados parecidos con qué compararlo.', "I couldn't find similar used items to compare it with.", '没找到类似的二手可以比较。')
                                : c(`Usado suele ir de ${money(advice.low)} a ${money(advice.high)}. Yo pediría ${money(advice.mid)}${advice.basis === 'estimate' ? ' (cálculo mío)' : ''}.`, `Used, it usually goes for ${money(advice.low)} to ${money(advice.high)}. I'd ask ${money(advice.mid)}${advice.basis === 'estimate' ? ' (my estimate)' : ''}.`, `二手一般 ${money(advice.low)} 到 ${money(advice.high)}，我建议标 ${money(advice.mid)}${advice.basis === 'estimate' ? '（估算）' : ''}。`)}
                        </AgentLine>
                    )}
                    {advice && advice !== 'none' && Number(price) !== advice.mid && <Button size="sm" variant="agent" className="mt-2.5" onClick={() => setPrice(String(advice.mid))}>{c(`Usar ${money(advice.mid)}`, `Use ${money(advice.mid)}`, `改成 ${money(advice.mid)}`)}</Button>}
                    <SellerFeeHint price={price} currency={currency} className="mt-3" />
                </div>
                <Field label={t('modal.label.title')} htmlFor="edit-title">
                    <input id="edit-title" value={title} maxLength={200} onChange={e => setTitle(e.target.value)} className={inputClass} />
                </Field>
                <Field label={t('modal.label.desc')} htmlFor="edit-desc">
                    <textarea id="edit-desc" rows={6} maxLength={5000} value={description} onChange={e => setDescription(e.target.value)} className={`${inputClass} resize-none`} />
                </Field>
                {needsReview && (
                    <p className="text-[13px] leading-[19px] text-gray-600">
                        {t('edit.review_note')} {paused && c('Al aprobarse vuelve a estar en venta.', 'Once approved it is on sale again.', '审核通过后会重新上架。')}
                    </p>
                )}
            </div>
        </Sheet>
    );
};
