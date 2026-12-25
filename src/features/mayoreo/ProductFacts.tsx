import React from 'react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { Button, ChoiceChip } from '@/components/ui/primitives';
import { SHIPS_IN_DAYS } from '../../../api/_lib/domain/wholesaleOrders';
import { WHOLESALE_SHIPPING, minimum, stepOf, unitOf, type Order, type WholesaleProduct } from './order';
import { inSizes, nameOf, optionLabels } from './catalogue';
import { Stepper } from './Stepper';

/** What a price is for: "c/u", or "/ paquete de 4" when a set is sold as one. */
export const usePer = () => {
    const c = useCopy();
    return (p: WholesaleProduct): string => (p.pack && p.pack > 1 ? c(`/ paquete de ${p.pack}`, `/ pack of ${p.pack}`, `/包（${p.pack} 件）`) : c('c/u', 'each', '/件'));
};

/** "de 12 en 12": how many pieces go together. */
export const usePacking = () => {
    const c = useCopy();
    return (p: WholesaleProduct): string => {
        const least = minimum(p), step = stepOf(p), n = p.pack && p.pack > 1 ? '包' : '件';
        if (step === 1) return least === 1 ? c('desde 1', 'from 1', `1 ${n}起`) : c(`mín. ${least}`, `min. ${least}`, `${least} ${n}起`);
        return least === step ? c(`de ${step} en ${step}`, `${step} at a time`, `每次 ${step} ${n}`) : c(`mín. ${least}, de ${step} en ${step}`, `min. ${least}, ${step} at a time`, `${least} ${n}起，每次 ${step} ${n}`);
    };
};

export const ProductPhotos: React.FC<{ product: WholesaleProduct; className?: string }> = ({ product, className = '' }) => {
    const { language } = useLanguage();
    if (product.images.length === 0) return null;
    return (
        <div className={`no-scrollbar flex snap-x snap-mandatory gap-2 overflow-x-auto ${className}`}>
            {product.images.map((src, i) => <span key={src} className="block aspect-square w-full flex-shrink-0 snap-center overflow-hidden rounded-3xl bg-gray-100"><img src={getOptimizedImageUrl(src, 'medium')} alt={i === 0 ? nameOf(product, language) : ''} loading={i === 0 ? undefined : 'lazy'} {...(i === 0 ? { fetchpriority: 'high' } : {})} className="h-full w-full object-contain mix-blend-multiply" /></span>)}
        </div>
    );
};

/** On the page of one size: the way to the others. */
export const SizeChips: React.FC<{ product: WholesaleProduct; sizes: WholesaleProduct[]; onSize: (p: WholesaleProduct) => void }> = ({ product, sizes, onSize }) => {
    const c = useCopy();
    const { language } = useLanguage();
    if (sizes.length < 2) return null;
    const labels = optionLabels(sizes, language);
    return (
        <div role="group" aria-label={inSizes(sizes) ? c('Tamaños', 'Sizes', '尺寸') : c('Opciones', 'Options', '可选款')} className="mt-4 flex flex-wrap gap-2">
            {sizes.map((s, i) => <ChoiceChip key={s.id} selected={s.id === product.id} onClick={() => onSize(s)}>{labels[i]}</ChoiceChip>)}
        </div>
    );
};

/** Every size of a design with its price, each added on its own: a shop usually takes several. */
export const SizeRows: React.FC<{ product: WholesaleProduct; sizes: WholesaleProduct[]; order: Order; onSize: (p: WholesaleProduct) => void; onPieces: (p: WholesaleProduct, n: number) => void }> = ({ product, sizes, order, onSize, onPieces }) => {
    const c = useCopy();
    const { language } = useLanguage();
    const { formatCurrency } = useRegion();
    const packing = usePacking(), per = usePer(), labels = optionLabels(sizes, language);
    return (
        <ul className="mt-4 border-b border-gray-200">
            {sizes.map((s, i) => (
                <li key={s.id} className="flex min-h-[68px] items-center gap-3 border-t border-gray-200 py-2.5">
                    <button type="button" aria-pressed={s.id === product.id} onClick={() => onSize(s)} className="min-w-0 flex-1 rounded-xl text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                        <span className={`block text-[15px] leading-5 ${s.id === product.id ? 'font-bold' : 'font-semibold'}`}>{labels[i]}</span>
                        <span className="block text-[13px] text-gray-500">{formatCurrency(s.tiers[0].price, 'MXN')} {per(s)} · {packing(s)}</span>
                    </button>
                    {order[s.id] ? <Stepper product={s} pieces={order[s.id]} name={nameOf(s, language)} onChange={n => onPieces(s, n)} />
                        : s.in_stock ? <Button size="sm" variant="subtle" onClick={() => { onSize(s); onPieces(s, minimum(s)); }} aria-label={c(`Agregar ${nameOf(s, language)}`, `Add ${nameOf(s, language)}`, `加入 ${nameOf(s, language)}`)}>{c('Agregar', 'Add', '加入')}</Button>
                            : <span className="px-3 text-sm font-semibold text-gray-500">{c('Agotado', 'Out of stock', '缺货')}</span>}
                </li>
            ))}
        </ul>
    );
};

/** What a shop wants to know about one product: prices by quantity, how it is packed and shipped, who sells it. */
export const ProductFacts: React.FC<{ product: WholesaleProduct }> = ({ product: p }) => {
    const c = useCopy();
    const { language } = useLanguage();
    const { formatCurrency } = useRegion();
    const money = (n: number) => formatCurrency(n, 'MXN');
    const parcel = money(WHOLESALE_SHIPPING.parcelMxn);
    const least = minimum(p), first = money(least * (p.tiers[0]?.price ?? 0)), pack = p.pack && p.pack > 1 ? p.pack : 0;
    const es = unitOf(p, 'es').many(least), en = unitOf(p, 'en').many(least), zh = pack ? '包' : '件';
    const row = (label: string, value: string) => <div className="flex gap-4 border-t border-gray-200 py-3 text-[15px] leading-[22px]"><dt className="w-[104px] flex-shrink-0 text-gray-500">{label}</dt><dd className="min-w-0 flex-1">{value}</dd></div>;
    return (
        <>
            {p.description_es && (
                <div className="mt-4">
                    {language !== 'es' && <p className="text-[13px] text-gray-500">{c('', 'Description, in Spanish', '商品介绍（西语）')}</p>}
                    <p lang="es" className="whitespace-pre-wrap text-[15px] leading-[23px]">{p.description_es}</p>
                </div>
            )}
            {p.tiers.length > 1 && (
                <table className="mt-4 w-full text-[15px]">
                    <thead><tr className="text-left text-[13px] text-gray-500"><th className="pb-1.5 font-medium">{pack ? c('Paquetes', 'Packs', '数量') : c('Piezas', 'Pieces', '数量')}</th><th className="pb-1.5 text-right font-medium">{c('Precio c/u', 'Price each', '单价')}</th></tr></thead>
                    <tbody>{p.tiers.map((tier, i) => <tr key={tier.min} className="border-t border-gray-200"><td className="py-2.5">{p.tiers[i + 1] ? `${tier.min} – ${p.tiers[i + 1].min - 1}` : c(`${tier.min} o más`, `${tier.min} or more`, `${tier.min} ${zh}以上`)}</td><td className="py-2.5 text-right font-bold">{money(tier.price)}</td></tr>)}</tbody>
                </table>
            )}
            <dl className="mt-4 border-b border-gray-200">
                {pack ? row(c('Paquete', 'Pack', '每包'), c(`${pack} piezas`, `${pack} pieces`, `${pack} 件`)) : null}
                {row(c('Mínimo', 'Smallest order', '起订'), c(`${least} ${es}, ${first}`, `${least} ${en}, ${first}`, `${least} ${zh}，共 ${first}`))}
                {p.box_units && p.box_units >= least ? row(c('Caja', 'Box', '整箱'), [c(`${p.box_units} ${unitOf(p, 'es').many(p.box_units)}`, `${p.box_units} ${unitOf(p, 'en').many(p.box_units)}`, `${p.box_units} ${zh}`), p.box_weight_kg ? `${p.box_weight_kg} kg` : ''].filter(Boolean).join(' · ')) : null}
                {row(c('Envío', 'Shipping', '运费'), c(`Aparte: ${parcel} por paquete de hasta ${WHOLESALE_SHIPPING.parcelKg} kg y ${WHOLESALE_SHIPPING.parcelCm} cm`, `Extra: ${parcel} per parcel of up to ${WHOLESALE_SHIPPING.parcelKg} kg and ${WHOLESALE_SHIPPING.parcelCm} cm`, `另算：每个包裹 ${parcel}，最重 ${WHOLESALE_SHIPPING.parcelKg} 公斤、${WHOLESALE_SHIPPING.parcelCm} 厘米`))}
                {row(c('Sale en', 'Leaves in', '发货时间'), c(`Hasta ${SHIPS_IN_DAYS} días después de tu pago`, `Within ${SHIPS_IN_DAYS} days of your payment`, `付款后 ${SHIPS_IN_DAYS} 天内`))}
                {p.depot ? row(c('Sale de', 'Ships from', '发货仓'), c(`Bodega ${p.depot}`, `Warehouse ${p.depot}`, `${p.depot} 号仓`)) : null}
                {row(c('Vende', 'Sold by', '卖家'), 'DESCU')}
                {row(c('Código', 'Code', '编号'), p.code)}
            </dl>
            {!p.in_stock && <p className="mt-3 text-[15px] font-semibold text-gray-500">{c('Agotado', 'Out of stock', '缺货')}</p>}
        </>
    );
};
