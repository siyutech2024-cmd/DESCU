import React from 'react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { ChoiceChip } from '@/components/ui/primitives';
import { WHOLESALE_SHIPPING, minimum, type WholesaleProduct } from './order';
import { nameOf, sizeLabel } from './catalogue';

export const ProductPhotos: React.FC<{ product: WholesaleProduct; className?: string }> = ({ product, className = '' }) => {
    const { language } = useLanguage();
    if (product.images.length === 0) return null;
    return (
        <div className={`no-scrollbar flex snap-x snap-mandatory gap-2 overflow-x-auto ${className}`}>
            {product.images.map((src, i) => <span key={src} className="block aspect-square w-full flex-shrink-0 snap-center overflow-hidden rounded-3xl bg-gray-100"><img src={getOptimizedImageUrl(src, 'medium')} alt={i === 0 ? nameOf(product, language) : ''} className="h-full w-full object-contain mix-blend-multiply" /></span>)}
        </div>
    );
};

/** What a shop wants to know about one product: its sizes, prices by quantity, how it is packed and shipped. */
export const ProductFacts: React.FC<{ product: WholesaleProduct; sizes: WholesaleProduct[]; onSize: (p: WholesaleProduct) => void }> = ({ product: p, sizes, onSize }) => {
    const c = useCopy();
    const { language } = useLanguage();
    const { formatCurrency } = useRegion();
    const money = (n: number) => formatCurrency(n, 'MXN');
    const row = (label: string, value: string) => <div className="flex gap-4 border-t border-gray-200 py-3 text-[15px] leading-[22px]"><dt className="w-[104px] flex-shrink-0 text-gray-500">{label}</dt><dd className="min-w-0 flex-1">{value}</dd></div>;
    return (
        <>
            {sizes.length > 1 && (
                <div role="group" aria-label={c('Tamaños', 'Sizes', '尺寸')} className="mt-4 flex flex-wrap gap-2">
                    {sizes.map(s => <ChoiceChip key={s.id} selected={s.id === p.id} onClick={() => onSize(s)}>{sizeLabel(s, language)}</ChoiceChip>)}
                </div>
            )}
            {p.description_es && (
                <div className="mt-4">
                    {language !== 'es' && <p className="text-[13px] text-gray-500">{c('', 'Description, in Spanish', '商品介绍（西语）')}</p>}
                    <p lang="es" className="whitespace-pre-wrap text-[15px] leading-[23px]">{p.description_es}</p>
                </div>
            )}
            {p.tiers.length > 1 && (
                <table className="mt-4 w-full text-[15px]">
                    <thead><tr className="text-left text-[13px] text-gray-500"><th className="pb-1.5 font-medium">{c('Piezas', 'Pieces', '数量')}</th><th className="pb-1.5 text-right font-medium">{c('Precio c/u', 'Price each', '单价')}</th></tr></thead>
                    <tbody>{p.tiers.map((tier, i) => <tr key={tier.min} className="border-t border-gray-200"><td className="py-2.5">{p.tiers[i + 1] ? `${tier.min} – ${p.tiers[i + 1].min - 1}` : c(`${tier.min} o más`, `${tier.min} or more`, `${tier.min} 件以上`)}</td><td className="py-2.5 text-right font-bold">{money(tier.price)}</td></tr>)}</tbody>
                </table>
            )}
            <dl className="mt-4 border-b border-gray-200">
                {row(c('Mínimo', 'Smallest order', '起订'), c(`${minimum(p)} piezas, ${money(minimum(p) * (p.tiers[0]?.price ?? 0))}`, `${minimum(p)} pieces, ${money(minimum(p) * (p.tiers[0]?.price ?? 0))}`, `${minimum(p)} 件，共 ${money(minimum(p) * (p.tiers[0]?.price ?? 0))}`))}
                {p.box_units ? row(c('Caja', 'Box', '整箱'), [c(`${p.box_units} piezas`, `${p.box_units} pieces`, `${p.box_units} 件`), p.box_weight_kg ? `${p.box_weight_kg} kg` : ''].filter(Boolean).join(' · ')) : null}
                {row(c('Envío', 'Shipping', '运费'), c(`Aparte, desde ${money(WHOLESALE_SHIPPING.fromMxn)} por paquete de hasta ${WHOLESALE_SHIPPING.parcelKg} kg`, `Extra, from ${money(WHOLESALE_SHIPPING.fromMxn)} per parcel of up to ${WHOLESALE_SHIPPING.parcelKg} kg`, `另算，每个包裹（最重 ${WHOLESALE_SHIPPING.parcelKg} 公斤）${money(WHOLESALE_SHIPPING.fromMxn)} 起`))}
                {row(c('Código', 'Code', '编号'), p.code)}
            </dl>
            {!p.in_stock && <p className="mt-3 text-[15px] font-semibold text-gray-500">{c('Agotado', 'Out of stock', '缺货')}</p>}
        </>
    );
};
