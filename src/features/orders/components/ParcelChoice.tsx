import React from 'react';
import { useCopy } from '@/i18n/useCopy';
import { useRegion } from '@/contexts/RegionContext';
import { PARCELS, type Parcel } from '../../../../api/_lib/domain/shippingPrices';
import { useShippingPrices } from '../useShippingPrices';

/** How big the packed thing is. Asked only while the sizes cost differently. */
export const ParcelChoice: React.FC<{ value: Parcel | null | undefined; onChange: (p: Parcel) => void }> = ({ value, onChange }) => {
    const c = useCopy();
    const { formatCurrency } = useRegion();
    const prices = useShippingPrices();
    const say: Record<Parcel, [string, string]> = {
        s: [c('Chico', 'Small', '小件'), c('cabe en una caja de zapatos', 'fits in a shoe box', '鞋盒装得下')],
        m: [c('Mediano', 'Medium', '中件'), c('como un microondas', 'like a microwave', '微波炉大小')],
        l: [c('Grande', 'Large', '大件'), c('más que eso', 'more than that', '比这更大')],
    };
    return (
        <div role="radiogroup" aria-label={c('Tamaño del paquete', 'Size of the parcel', '包裹大小')} className="space-y-2">
            {PARCELS.map(p => (
                <button key={p} type="button" role="radio" aria-checked={value === p} onClick={() => onChange(p)} className={`flex min-h-12 w-full items-center gap-3 rounded-2xl border-[1.5px] px-4 py-2 text-left text-[15px] transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${value === p ? 'border-gray-900 bg-gray-50' : 'border-gray-300 md:hover:border-gray-500'}`}>
                    <span aria-hidden="true" className={`flex h-[22px] w-[22px] flex-shrink-0 items-center justify-center rounded-full border-2 ${value === p ? 'border-gray-900' : 'border-gray-400'}`}>{value === p && <span className="h-2.5 w-2.5 rounded-full bg-gray-900" />}</span>
                    <span className="min-w-0 flex-1"><span className="font-semibold">{say[p][0]}</span><span className="text-gray-600">, {say[p][1]}</span></span>
                    <span className="flex-shrink-0 font-semibold">{formatCurrency(prices[p], 'MXN')}</span>
                </button>
            ))}
        </div>
    );
};
