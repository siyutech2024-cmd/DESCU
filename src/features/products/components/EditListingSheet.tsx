import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DeliveryType } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { LoadFailed } from '@/components/LoadFailed';
import { Sheet } from '@/components/ui/Sheet';
import { AgentLine, Button, Field, inputClass } from '@/components/ui/primitives';
import type { UsedPrice } from '../../../../api/_lib/domain/usedPrice';
import type { Parcel } from '../../../../api/_lib/domain/shippingPrices';
import { checkUsedPrice } from '../analyzeApi';
import type { ApiProduct } from '../productMapper';
import { DeliveryChoice, parcelMissing } from './DeliveryChoice';
import { PhotoEditor } from './PhotoEditor';
import { SellerFeeHint } from './SellerFeeHint';

interface EditProps {
    id: string;
    paused?: boolean;
    /** What the review asked for, in the seller's language. */
    wanted?: string;
    onClose: () => void;
    onSaved: (id: string, change: Partial<ApiProduct>) => void;
}

/** Everything about one's own listing: price, how it changes hands, photos and text. The list only holds a few of these, so the rest is asked for. */
export const EditListingSheet: React.FC<EditProps> = props => {
    const c = useCopy();
    const { t } = useLanguage();
    const { data, isError, isFetching, refetch } = useQuery({
        queryKey: ['listing-to-edit', props.id], gcTime: 0, staleTime: 0,
        queryFn: () => api.get<ApiProduct>(`/api/products/${props.id}`, { auth: 'required' }),
    });
    // What was there when it opened: a refetch must not write over what is being typed.
    const [product, setProduct] = useState<ApiProduct | null>(null);
    if (data && !product) setProduct(data);
    if (product) return <EditForm {...props} product={product} />;
    return (
        <Sheet open onClose={props.onClose} variant="bottom" size="md" title={t('edit.title')} closeLabel={t('modal.close')}>
            {isError ? <LoadFailed className="!pt-0" title={c('No pude abrir tu anuncio.', "I couldn't open your listing.", '商品没加载出来。')} retry={refetch} busy={isFetching} />
                : <div className="animate-pulse space-y-3 pb-4" role="status" aria-label={t('common.loading')}><div className="h-14 rounded-2xl bg-gray-100" /><div className="h-24 rounded-2xl bg-gray-100" /><div className="h-40 rounded-2xl bg-gray-100" /></div>}
        </Sheet>
    );
};

/** A change of price or delivery stays live; photos and text go back through review (the server decides and says so). */
const EditForm: React.FC<EditProps & { product: ApiProduct }> = ({ product, paused = false, wanted, onClose, onSaved }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const { formatCurrency } = useRegion();
    const currency = product.currency || 'MXN', pesos = currency === 'MXN';
    const [title, setTitle] = useState(product.title);
    const [price, setPrice] = useState(String(product.price));
    const [description, setDescription] = useState(product.description ?? '');
    const [photos, setPhotos] = useState<string[]>(product.images ?? []);
    const [delivery, setDelivery] = useState((product.delivery_type || 'both') as DeliveryType);
    const [parcel, setParcel] = useState<Parcel | null>(product.parcel ?? null);
    const [uploading, setUploading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [checking, setChecking] = useState(false);
    const [advice, setAdvice] = useState<UsedPrice | 'none' | null>(null);

    const patch: Record<string, unknown> = {};
    if (title.trim() && title.trim() !== product.title) patch.title = title.trim();
    if (Number(price) > 0 && Number(price) !== Number(product.price)) patch.price = Number(price);
    if (description !== (product.description ?? '')) patch.description = description;
    if (JSON.stringify(photos) !== JSON.stringify(product.images ?? [])) patch.images = photos;
    if (delivery !== (product.delivery_type || 'both')) patch.delivery_type = delivery;
    if (delivery !== DeliveryType.Meetup && parcel !== (product.parcel ?? null)) patch.parcel = parcel;
    const needsReview = 'title' in patch || 'description' in patch || 'images' in patch;
    const noSize = pesos && 'delivery_type' in patch && parcelMissing(delivery, parcel);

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
            open onClose={onClose} variant="bottom" size="md" dismissible={!busy && !uploading}
            title={t('edit.title')} closeLabel={t('modal.close')}
            footer={<Button size="lg" block loading={busy} disabled={Object.keys(patch).length === 0 || uploading || noSize} onClick={save}>{noSize ? c('Falta el tamaño del paquete', 'Choose the size of the parcel', '请选包裹大小') : t('profile.save')}</Button>}
        >
            <div className="space-y-6 pb-5">
                {wanted && <AgentLine>{wanted}</AgentLine>}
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
                {pesos && (
                    <section>
                        <h3 className="mb-2 text-sm font-semibold">{c('Cómo lo entregas', 'How you hand it over', '怎么交货')}</h3>
                        <DeliveryChoice delivery={delivery} parcel={parcel} onChange={v => { setDelivery(v.delivery); if (v.parcel !== undefined) setParcel(v.parcel); }} />
                    </section>
                )}
                <section>
                    <h3 className="mb-2 text-sm font-semibold">{c('Fotos', 'Photos', '照片')}</h3>
                    <PhotoEditor photos={photos} onChange={setPhotos} onBusy={setUploading} />
                </section>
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
