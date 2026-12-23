import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Share2 } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useRegion } from '@/contexts/RegionContext';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { Button, EmptyState, IconButton } from '@/components/ui/primitives';
import { ShareSheet } from '@/features/products/components/ShareSheet';
import { lineTotal, minimum, orderable, wholesalePath, type WholesaleProduct } from '@/features/mayoreo/order';
import { designOf, nameOf, narrow, sizesOf, EVERYTHING } from '@/features/mayoreo/catalogue';
import { addToSavedList, savedList } from '@/features/mayoreo/savedList';
import { useWholesaleCatalogue } from '@/features/mayoreo/useWholesaleCatalogue';
import { ProductFacts, ProductPhotos, SizeChips } from '@/features/mayoreo/ProductFacts';
import { ProductPicture } from '@/features/mayoreo/ProductPicture';
import { Stepper } from '@/features/mayoreo/Stepper';
import { kindsOf } from '../../api/_lib/domain/wholesaleKinds';

/** /mayoreo/M-0001: one wholesale product, for links from search engines, ChatGPT and other people. */
export const WholesaleProductPage: React.FC = () => {
    const c = useCopy();
    const { language, t } = useLanguage();
    const { formatCurrency } = useRegion();
    const money = (n: number) => formatCurrency(n, 'MXN');
    const navigate = useNavigate();
    const goBack = useBackNavigation('/mayoreo');
    const { code = '' } = useParams();
    const { products, isLoading, isError, refetch } = useWholesaleCatalogue();
    const product = products.find(p => p.code.toUpperCase() === code.toUpperCase());
    const [asked, setAsked] = useState<{ id: string; pieces: number } | null>(null);
    const [sharing, setSharing] = useState(false);

    const name = product ? nameOf(product, language) : c('Mayoreo', 'Wholesale', '批发');
    const each = product ? money(product.tiers[0].price) : '';
    useSEO({
        title: `${name} | ${c('Mayoreo', 'Wholesale', '批发')} DESCU`,
        description: product ? `${each} ${c('c/u', 'each', '/件')}. ${product.description_es ?? ''}`.trim() : undefined,
        image: product?.images[0],
        noindex: !product && !isLoading && !isError,
    });

    /** Others with the same motif; the same design in other sizes is offered above. */
    const similar = useMemo<WholesaleProduct[]>(() => {
        if (!product) return [];
        const kind = kindsOf(product.title_es)[0], design = designOf(product.title_es);
        const seen = new Set([design]);
        return narrow(products, { ...EVERYTHING, category: product.category, kind: kind ?? 'all' }).filter(p => {
            const d = designOf(p.title_es) ?? p.id;
            if (!p.in_stock || p.id === product.id || seen.has(d)) return false;
            seen.add(d);
            return true;
        }).slice(0, 8);
    }, [products, product]);

    if (!product) {
        return (
            <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pt-1 md:px-6 md:pt-8">
                <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
                {isLoading ? <div className="mt-4 aspect-square max-w-md animate-pulse rounded-3xl bg-gray-100" role="status" aria-label={t('common.loading')} />
                    : isError ? <EmptyState title={c('No pude cargar este producto.', "I couldn't load this product.", '这件商品没加载出来。')} action={<Button onClick={() => refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>} />
                        : <EmptyState title={c('Este producto ya no está en el catálogo.', 'This product is no longer in the catalogue.', '这件商品已经不在目录里了。')} action={<Button onClick={() => navigate('/mayoreo', { state: { view: 'catalogue' } })}>{c('Ver el catálogo', 'See the catalogue', '看目录')}</Button>} />}
            </main>
        );
    }

    const catalogue = () => navigate('/mayoreo', { state: { view: 'catalogue' } });
    const already = savedList().items.find(i => i.code === product.code.toUpperCase())?.pieces ?? 0;
    const pieces = asked?.id === product.id ? asked.pieces : already ? orderable(product, already) : minimum(product);
    const cost = money(lineTotal(product, pieces));
    const add = () => navigate(`/mayoreo?lista=${addToSavedList(product.code, pieces)}`);
    const actions = product.in_stock ? (
        <div className="flex items-center gap-3">
            <Stepper fixed product={product} pieces={pieces} name={name} onChange={n => setAsked({ id: product.id, pieces: Math.max(minimum(product), n) })} />
            <Button size="lg" className="min-w-0 flex-1 !px-4" onClick={add}>{already ? c(`Guardar · ${cost}`, `Save · ${cost}`, `保存 · ${cost}`) : c(`Agregar · ${cost}`, `Add · ${cost}`, `加入清单 · ${cost}`)}</Button>
        </div>
    ) : <Button size="lg" block onClick={catalogue}>{c('Ver el catálogo', 'See the catalogue', '看目录')}</Button>;

    return (
        <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] pt-1 md:px-6 md:pb-10 md:pt-8">
            <div className="flex items-center justify-between">
                <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
                <Button variant="ghost" size="sm" className="-mr-3" icon={<Share2 size={18} />} onClick={() => setSharing(true)}>{t('product.share')}</Button>
            </div>
            <div className="mt-1 md:mt-3 md:grid md:grid-cols-2 md:gap-10">
                <ProductPhotos product={product} />
                <div className="mt-5 min-w-0 md:mt-0">
                    <p className="text-[32px] font-bold leading-none tracking-[-0.02em]">{each} <span className="text-base font-medium tracking-normal text-gray-500">{c('c/u', 'each', '/件')}</span></p>
                    <h1 className="mt-2 break-words text-xl font-semibold leading-[26px]">{name}</h1>
                    {already > 0 && <p className="mt-1.5 text-[13px] font-semibold text-brand-700">{c(`Ya tienes ${already} en tu lista`, `You already have ${already} on your list`, `清单里已经有 ${already} 件`)}</p>}
                    <SizeChips product={product} sizes={sizesOf(products, product)} onSize={p => navigate(wholesalePath(p.code), { replace: true })} />
                    <ProductFacts product={product} />
                    <div className="mt-6 hidden md:block">{actions}</div>
                    <p className="mt-4 text-[13px] leading-[19px] text-gray-500">{c('Junta tu lista y mándala por WhatsApp. Te confirmamos existencia, envío y total antes de que pagues.', 'Put your list together and send it on WhatsApp. We confirm stock, shipping and total before you pay.', '选好之后用 WhatsApp 把清单发给我们。确认库存、运费和总价后再付款。')}</p>
                </div>
            </div>
            {similar.length > 0 && (
                <section className="mt-10 md:mt-14">
                    <h2 className="mb-3.5 text-base font-bold md:text-xl">{c('Parecidas', 'Similar', '类似的')}</h2>
                    <ul className="grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4 md:gap-x-5">
                        {similar.map(p => (
                            <li key={p.id} className="min-w-0">
                                <Link to={wholesalePath(p.code)} className="block rounded-[20px] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                    <ProductPicture product={p} className="block aspect-square w-full rounded-[20px]" />
                                    <span className="mt-2 block text-base font-bold">{money(p.tiers[0].price)} <span className="text-[13px] font-medium text-gray-500">{c('c/u', 'each', '/件')}</span></span>
                                    <span className="line-clamp-2 text-sm leading-[19px]">{nameOf(p, language)}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-gray-200 bg-white px-4 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] pt-3 md:hidden">{actions}</div>
            <ShareSheet open={sharing} onClose={() => setSharing(false)} path={wholesalePath(product.code)} text={`${name} · ${each} ${c('c/u de mayoreo', 'each, wholesale', '/件（批发）')}`} />
        </main>
    );
};
