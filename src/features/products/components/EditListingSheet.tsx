import React, { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { useLanguage } from '@/i18n';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { Sheet } from '@/components/ui/Sheet';
import { Button, Field, inputClass } from '@/components/ui/primitives';
import type { Product } from '@/types';
import { SellerFeeHint } from './SellerFeeHint';

/**
 * Edit title / price / description of your own listing. A price-only change stays live;
 * text changes go back through review (the server decides and says so).
 */
export const EditListingSheet: React.FC<{ product: Product | null; onClose: () => void; onSaved: (p: Partial<Product> & { id: string }) => void }> = ({ product, onClose, onSaved }) => {
    const { t } = useLanguage();
    const [title, setTitle] = useState('');
    const [price, setPrice] = useState('');
    const [description, setDescription] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!product) return;
        setTitle(product.title);
        setPrice(String(product.price));
        setDescription(product.description ?? '');
    }, [product]);

    if (!product) return null;

    const patch: Record<string, unknown> = {};
    if (title.trim() && title.trim() !== product.title) patch.title = title.trim();
    if (Number(price) > 0 && Number(price) !== Number(product.price)) patch.price = Number(price);
    if (description !== (product.description ?? '')) patch.description = description;
    const changed = Object.keys(patch).length > 0;
    const needsReview = 'title' in patch || 'description' in patch;

    const save = async () => {
        setBusy(true);
        try {
            const updated = await api.patch<any>(`/api/products/${product.id}`, patch, { auth: 'required' });
            onSaved({ id: product.id, title: updated?.title ?? title, price: updated?.price ?? Number(price), description: updated?.description ?? description, status: updated?.status ?? product.status });
            notify.success(needsReview ? t('edit.saved_review') : t('edit.saved'));
            onClose();
        } catch (err) {
            notify.fromError(err, t('toast.action_failed'));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Sheet open onClose={onClose} variant="bottom" size="md" title={<span className="flex items-center gap-2"><Pencil size={18} className="text-brand-600" />{t('edit.title')}</span>}>
            <div className="space-y-4">
                <Field label={t('modal.label.title')} htmlFor="edit-title">
                    <input id="edit-title" value={title} maxLength={200} onChange={e => setTitle(e.target.value)} className={inputClass} />
                </Field>
                <Field label={`${t('modal.label.price')} (${product.currency || 'MXN'})`} htmlFor="edit-price">
                    <input id="edit-price" type="number" inputMode="decimal" min={1} value={price} onChange={e => setPrice(e.target.value)} className={`${inputClass} text-lg font-bold tabular-nums`} />
                </Field>
                <SellerFeeHint price={price} currency={product.currency || 'MXN'} className="-mt-2" />
                <Field label={t('modal.label.desc')} htmlFor="edit-desc">
                    <textarea id="edit-desc" rows={5} maxLength={5000} value={description} onChange={e => setDescription(e.target.value)} className={`${inputClass} h-auto py-3 resize-none`} />
                </Field>
                {needsReview && <p className="text-xs font-medium text-amber-700 bg-amber-50 rounded-xl p-3">{t('edit.review_note')}</p>}
                <Button size="lg" block loading={busy} disabled={!changed} onClick={save}>{t('profile.save')}</Button>
            </div>
        </Sheet>
    );
};
