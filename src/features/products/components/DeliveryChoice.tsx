import React from 'react';
import { DeliveryType } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useRegion } from '@/contexts/RegionContext';
import { ParcelChoice } from '@/features/orders/components/ParcelChoice';
import { useShippingPrices } from '@/features/orders/useShippingPrices';
import { ChoiceChip } from '@/components/ui/primitives';
import { shippingFeeFor, sizeMatters, type Parcel } from '../../../../api/_lib/domain/shippingPrices';

/** Whether shipping needs a size before the listing can be saved. */
export const parcelMissing = (delivery: DeliveryType, parcel: Parcel | null | undefined): boolean => delivery !== DeliveryType.Meetup && sizeMatters() && !parcel;

/** What the buyer pays for shipping and who pays the rest: said before a seller offers it. */
export const ShippingTerms: React.FC<{ parcel?: Parcel | null; className?: string }> = ({ parcel, className = '' }) => {
    const c = useCopy();
    const { formatCurrency } = useRegion();
    const prices = useShippingPrices();
    if (sizeMatters(prices) && !parcel) return null;
    const fee = formatCurrency(shippingFeeFor(parcel, prices), 'MXN');
    return <p className={`text-[13px] leading-[19px] text-gray-600 ${className}`}>{c(`Te pagan en línea y recibes ${fee} para el envío junto con el precio. Tú contratas la paquetería; si cuesta más, la diferencia la pones tú.`, `They pay online and you get ${fee} for shipping along with the price. You arrange the carrier; if it costs more, you cover the difference.`, `买家线上付款，运费 ${fee} 和货款一起给你。快递由你叫，超出的部分由你承担。`)}</p>;
};

/** How a thing changes hands. Shipping exists for peso listings only. */
export const DeliveryChoice: React.FC<{ delivery: DeliveryType; parcel: Parcel | null | undefined; onChange: (v: { delivery: DeliveryType; parcel?: Parcel | null }) => void }> = ({ delivery, parcel, onChange }) => {
    const c = useCopy();
    const prices = useShippingPrices();
    const ways: { value: DeliveryType; label: string }[] = [
        { value: DeliveryType.Both, label: c('Las dos', 'Either', '都可以') },
        { value: DeliveryType.Meetup, label: c('En persona', 'In person', '当面交易') },
        { value: DeliveryType.Shipping, label: c('Por envío', 'Shipped', '邮寄') },
    ];
    return (
        <>
            <div role="group" aria-label={c('Entrega', 'Delivery', '交货方式')} className="flex flex-wrap gap-2">{ways.map(w => <ChoiceChip key={w.value} selected={delivery === w.value} onClick={() => onChange({ delivery: w.value })}>{w.label}</ChoiceChip>)}</div>
            {delivery !== DeliveryType.Meetup && sizeMatters(prices) && <div className="mt-3"><ParcelChoice value={parcel} onChange={p => onChange({ delivery, parcel: p })} /></div>}
            {delivery === DeliveryType.Meetup
                ? <p className="mt-2 text-[13px] leading-[19px] text-gray-600">{c('Así solo te compra quien vive cerca. Con envío también te compran de otras ciudades.', 'This way only people nearby buy it. With shipping, other cities can too.', '只有附近的人能买。开通快递，外地也能买。')}</p>
                : <ShippingTerms parcel={parcel} className="mt-2" />}
        </>
    );
};
