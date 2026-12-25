import React, { useState } from 'react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { DeliveryType } from '@/types';
import { Sheet } from '@/components/ui/Sheet';
import { Button, LinkRow } from '@/components/ui/primitives';
import { ParcelChoice } from '@/features/orders/components/ParcelChoice';
import { useShippingPrices } from '@/features/orders/useShippingPrices';
import { ShippingTerms } from '@/features/products/components/DeliveryChoice';
import { sizeMatters, type Parcel } from '../../../api/_lib/domain/shippingPrices';
import type { BulkAction, MyListing } from './useMyListings';

/** What can be done to the chosen listings. Shipping and deleting say first what they mean. */
export const BulkSheet: React.FC<{ chosen: MyListing[]; start?: 'ship'; busy: boolean; onRun: (action: BulkAction, parcel?: Parcel) => void; onClose: () => void }> = ({ chosen, start, busy, onRun, onClose }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const asksSize = sizeMatters(useShippingPrices());
    const [step, setStep] = useState<'choose' | 'ship' | 'delete'>(start ?? 'choose');
    const [parcel, setParcel] = useState<Parcel | null>(null);
    const n = chosen.length, some = (ok: (p: MyListing) => boolean) => chosen.some(ok);
    const things = n === 1 ? c('1 artículo', '1 item', '1 件') : c(`${n} artículos`, `${n} items`, `${n} 件`);
    const pesos = (p: MyListing) => (p.currency || 'MXN') === 'MXN' && p.status !== 'sold';

    if (step === 'ship') {
        return (
            <Sheet
                open onClose={onClose} variant="bottom" size="md" dismissible={!busy} title={c(`Ofrecer envío en ${things}`, `Offer shipping on ${things}`, `${things}开通快递`)} closeLabel={t('modal.close')}
                footer={<Button block size="lg" loading={busy} disabled={asksSize && !parcel} onClick={() => onRun('ship', parcel ?? undefined)}>{c('Ofrecer envío', 'Offer shipping', '开通快递')}</Button>}
            >
                <div className="space-y-4">
                    <p className="text-[15px] leading-[22px] text-gray-700">{c('También te compran de otras ciudades. Siguen pudiendo recogerlo en persona.', 'People in other cities can buy too. They can still pick it up in person.', '外地的人也能买，附近的人照样可以当面交易。')}</p>
                    {asksSize && <ParcelChoice value={parcel} onChange={setParcel} />}
                    <ShippingTerms parcel={parcel} />
                </div>
            </Sheet>
        );
    }
    if (step === 'delete') {
        return (
            <Sheet
                open onClose={onClose} variant="bottom" size="sm" dismissible={!busy} title={c(`¿Eliminar ${things}?`, `Delete ${things}?`, `删除 ${things}？`)} closeLabel={t('modal.close')}
                footer={<Button block size="lg" variant="danger" loading={busy} onClick={() => onRun('delete')}>{t('edit.delete_short')}</Button>}
            >
                <p className="text-[15px] leading-[22px] text-gray-700">{c('No se puede deshacer. Los que tienen un pedido en curso se quedan.', 'This cannot be undone. Those with an order under way stay.', '不能撤回。有进行中订单的会保留。')}</p>
            </Sheet>
        );
    }
    return (
        <Sheet open onClose={onClose} variant="bottom" size="sm" dismissible={!busy} title={things} closeLabel={t('modal.close')}>
            {some(p => pesos(p) && p.deliveryType === DeliveryType.Meetup) && <LinkRow disabled={busy} onClick={() => setStep('ship')} detail={c('Te compran de otras ciudades y pagan en línea', 'Other cities can buy, paid online', '外地也能买，线上付款')}>{c('Ofrecer envío', 'Offer shipping', '开通快递')}</LinkRow>}
            {some(p => p.status !== 'sold' && p.deliveryType !== DeliveryType.Meetup) && <LinkRow disabled={busy} onClick={() => onRun('meet')}>{c('Solo en persona', 'In person only', '只当面交易')}</LinkRow>}
            {some(p => p.paused) && <LinkRow disabled={busy} onClick={() => onRun('resume')}>{c('Reactivar', 'Put back on sale', '重新上架')}</LinkRow>}
            {some(p => p.status === 'active') && <LinkRow disabled={busy} onClick={() => onRun('pause')} detail={c('Nadie los ve hasta que los reactives', 'Nobody sees them until you put them back', '别人看不到，可以随时恢复')}>{c('Pausar', 'Pause', '暂停')}</LinkRow>}
            <LinkRow disabled={busy} onClick={() => setStep('delete')} className="[&_span]:!text-red-700">{t('edit.delete_short')}</LinkRow>
        </Sheet>
    );
};
