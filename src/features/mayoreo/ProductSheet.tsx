import React, { useEffect } from 'react';
import { Share2 } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { track } from '@/lib/track';
import { useLookedAt } from '@/lib/useSeen';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/primitives';
import { lineTotal, minimum, unitOf, type WholesaleProduct } from './order';
import { designName, nameOf } from './catalogue';
import { ProductFacts, ProductPhotos, SizeRows } from './ProductFacts';
import { Stepper } from './Stepper';
import { useWholesaleProduct } from './useShelf';
import type { WholesaleList } from './useWholesaleList';

/** One product over the page. A design with several sizes is chosen here in one go, and stays open until everything is on the list. */
export const ProductSheet: React.FC<{
    code: string | null; list: WholesaleList; money: (n: number) => string;
    onProduct: (p: WholesaleProduct) => void; onPieces: (p: WholesaleProduct, n: number) => void; onShare: (p: WholesaleProduct) => void; onClose: () => void;
}> = ({ code, list, money, onProduct, onPieces, onShare, onClose }) => {
    const c = useCopy();
    const { language, t } = useLanguage();
    const { detail, error } = useWholesaleProduct(code);
    const p = code && detail?.product.code === code ? detail.product : null;
    const sizes = p ? detail!.sizes : [];
    const several = sizes.length > 1;
    const onList = sizes.filter(s => list.order[s.id]);
    const sum = onList.reduce((n, s) => n + lineTotal(s, list.order[s.id]), 0);
    const pieces = p ? list.order[p.id] : 0;
    useLookedAt('mayoreo', code, 'sheet');
    useEffect(() => { if (code) track('view_item', { items: [{ item_id: code }] }); }, [code]);

    const footer = !p ? undefined
        : several ? (onList.length > 0 ? <Button block size="lg" onClick={onClose}>{c(`Listo · ${money(sum)}`, `Done · ${money(sum)}`, `选好了 · ${money(sum)}`)}</Button> : undefined)
            : !p.in_stock ? undefined
                : pieces ? (
                    <div className="flex items-center gap-3">
                        <Stepper product={p} pieces={pieces} name={nameOf(p, language)} onChange={n => onPieces(p, n)} />
                        <Button size="lg" className="min-w-0 flex-1" onClick={onClose}>{c(`Listo · ${money(sum)}`, `Done · ${money(sum)}`, `选好了 · ${money(sum)}`)}</Button>
                    </div>
                ) : <Button block size="lg" onClick={() => { onPieces(p, minimum(p)); onClose(); }}>{c(`Agregar ${minimum(p)} ${unitOf(p, 'es').many(minimum(p))} · ${money(lineTotal(p, minimum(p)))}`, `Add ${minimum(p)} ${unitOf(p, 'en').many(minimum(p))} · ${money(lineTotal(p, minimum(p)))}`, `加入 ${minimum(p)} ${unitOf(p, 'zh').many(1)} · ${money(lineTotal(p, minimum(p)))}`)}</Button>;

    return (
        <Sheet open={!!code} onClose={onClose} variant="bottom" size="md" title={p ? (several ? designName(p, language, sizes) : nameOf(p, language)) : c('Producto', 'Product', '商品')} closeLabel={t('modal.close')} footer={footer}>
            {p ? (
                <div className="pb-5">
                    <ProductPhotos product={p} className="-mx-5 px-5" />
                    {several && <SizeRows product={p} sizes={sizes} order={list.order} onSize={onProduct} onPieces={onPieces} />}
                    <ProductFacts product={p} />
                    <Button size="sm" variant="secondary" className="mt-4" icon={<Share2 size={16} />} onClick={() => onShare(p)}>{t('product.share')}</Button>
                </div>
            ) : error ? <p className="pb-8 text-[15px] leading-[22px]">{c('No pude abrir este producto.', "I couldn't open this product.", '这件商品没打开。')}</p>
                : <div className="aspect-square animate-pulse rounded-3xl bg-gray-100" role="status" aria-label={t('common.loading')} />}
        </Sheet>
    );
};
