import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Share2 } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useRegion } from '@/contexts/RegionContext';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { isSettled } from '@/lib/queryClient';
import { notify } from '@/lib/toast';
import { track } from '@/lib/track';
import { about, pressed, type Found } from '@/lib/events';
import { useLookedAt, useSeen } from '@/lib/useSeen';
import { SiteFooter } from '@/components/SiteFooter';
import { Button, EmptyState, IconButton, buttonClass } from '@/components/ui/primitives';
import { ShareSheet } from '@/features/products/components/ShareSheet';
import { MAX_LIST, lineTotal, minimum, wholesaleCategoryPath, wholesalePath, writeList } from '@/features/mayoreo/order';
import { nameOf } from '@/features/mayoreo/catalogue';
import { list as listNow } from '@/features/mayoreo/listStore';
import { ProductFacts, ProductPhotos, SizeChips, usePer } from '@/features/mayoreo/ProductFacts';
import { ProductPicture } from '@/features/mayoreo/ProductPicture';
import { Questions } from '@/features/mayoreo/Questions';
import { PageLinks } from '@/features/pages/PageLinks';
import { Stepper } from '@/features/mayoreo/Stepper';
import { useWholesaleProduct } from '@/features/mayoreo/useShelf';
import { useWholesaleList } from '@/features/mayoreo/useWholesaleList';
import { categoryById, groupById } from '../../api/_lib/domain/wholesaleGroups';
import { typePath, typesOf } from '../../api/_lib/domain/wholesaleTypes';
import { breadcrumbSchema, faqSchema } from '../../api/_lib/seo/schema';
import { crumbsToProduct, productSchema } from '../../api/_lib/seo/wholesaleSchema';
import { productText } from '../../api/_lib/seo/wholesaleText';

const crumb = 'flex min-h-11 min-w-0 items-center rounded-lg font-semibold hover:text-gray-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200';

const Similar: React.FC<{ code: string; from: Found; children: React.ReactNode }> = ({ code, from, children }) => <li ref={useSeen<HTMLLIElement>('mayoreo', code, from)} data-card className="min-w-0">{children}</li>;

/** /mayoreo/M-0001: one wholesale product, for links from search engines, assistants and other people. */
export const WholesaleProductPage: React.FC = () => {
    const c = useCopy();
    const { language, t } = useLanguage();
    const { formatCurrency } = useRegion();
    const money = (n: number) => formatCurrency(n, 'MXN'), per = usePer();
    const navigate = useNavigate();
    const goBack = useBackNavigation('/mayoreo');
    const code = (useParams().code ?? '').toUpperCase();
    const list = useWholesaleList();
    const { detail, error, isLoading, refetch } = useWholesaleProduct(code);
    const product = detail?.product.code === code ? detail.product : null;
    /** How many somebody wants, before it is on the list. */
    const [asked, setAsked] = useState<{ code: string; pieces: number } | null>(null);
    const [sharing, setSharing] = useState(false);
    useLookedAt('mayoreo', product ? code : null, 'page');
    useEffect(() => { if (code) track('view_item', { items: [{ item_id: code }] }); }, [code]);

    const text = useMemo(() => product && productText(product, language), [product, language]);
    const sizes = detail?.sizes;
    const schema = useMemo(() => (product && text ? [breadcrumbSchema(crumbsToProduct(product, language)), productSchema(product, sizes ?? [product], language), faqSchema(text.faq)] : undefined), [product, sizes, text, language]);
    const name = product ? nameOf(product, language) : c('Mayoreo', 'Wholesale', '批发');
    const each = product ? money(product.tiers[0].price) : '';
    useSEO({ title: text?.title ?? `${name} | DESCU`, description: text?.desc, image: product?.images[0], schema, noindex: !product && !!error && isSettled(error) });

    if (!product) {
        return (
            <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pt-1 md:px-6 md:pt-8">
                <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
                {isLoading ? <div className="mt-4 aspect-square max-w-md animate-pulse rounded-3xl bg-gray-100" role="status" aria-label={t('common.loading')} />
                    : isSettled(error) ? <EmptyState title={c('Este producto ya no está en el catálogo.', 'This product is no longer in the catalogue.', '这件商品已经不在目录里了。')} action={<Button onClick={() => navigate('/mayoreo')}>{c('Ver el catálogo', 'See the catalogue', '看目录')}</Button>} />
                        : <EmptyState title={c('No pude cargar este producto.', "I couldn't load this product.", '这件商品没加载出来。')} action={<Button onClick={() => refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>} />}
            </main>
        );
    }

    const group = groupById(product.group), category = categoryById(product.category), things = typesOf(product);
    const onList = list.order[product.id] ?? 0;
    const pieces = onList || (asked?.code === code ? asked.pieces : minimum(product));
    const set = (n: number) => {
        if (list.setPieces(product, n)) return true;
        notify.info(c(`Una lista lleva hasta ${MAX_LIST} productos. Manda esta y empieza otra.`, `A list holds up to ${MAX_LIST} products. Send this one and start another.`, `一份清单最多 ${MAX_LIST} 种商品，先发这份，再开一份新的。`));
        return false;
    };
    const add = () => {
        if (set(pieces)) track('add_to_cart', { currency: 'MXN', value: lineTotal(product, pieces), items: [{ item_id: product.code, item_name: product.title_es, price: product.tiers[0].price, quantity: pieces }] });
    };
    const openList = () => navigate(`/mayoreo?lista=${writeList(listNow().items)}`, { state: { own: true } });
    const cost = money(lineTotal(product, pieces));
    const actions = product.in_stock ? (
        <div className="flex items-center gap-3">
            <Stepper fixed={!onList} product={product} pieces={pieces} name={name} onChange={n => (onList ? set(n) : setAsked({ code, pieces: Math.max(minimum(product), n) }))} />
            {onList ? <Button size="lg" className="min-w-0 flex-1 !px-4" onClick={openList}>{c(`Ver mi lista (${list.lines.length})`, `See my list (${list.lines.length})`, `看清单（${list.lines.length}）`)}</Button>
                : <Button size="lg" className="min-w-0 flex-1 !px-4" onClick={add}>{c(`Agregar · ${cost}`, `Add · ${cost}`, `加入清单 · ${cost}`)}</Button>}
        </div>
    ) : <Link to={group ? wholesaleCategoryPath(group.id) : '/mayoreo'} className={buttonClass('primary', 'lg', 'w-full')}>{c('Ver otros parecidos', 'See others like it', '看类似的')}</Link>;

    return (
        <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] pt-1 md:px-6 md:pb-10 md:pt-8">
            <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1">
                    <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
                    <nav aria-label={c('Dónde estás', 'Where you are', '所在位置')} className="flex min-w-0 items-center gap-1.5 text-sm text-gray-600">
                        <Link to="/mayoreo" className={`${crumb} flex-shrink-0`}>{c('Mayoreo', 'Wholesale', '批发')}</Link>
                        {group && category && <><span aria-hidden="true">›</span><Link to={wholesaleCategoryPath(group.id)} className={crumb}><span className="truncate">{(group.id.endsWith('-otros') ? category : group).name[language]}</span></Link></>}
                    </nav>
                </div>
                <Button variant="ghost" size="sm" className="-mr-3 flex-shrink-0" icon={<Share2 size={18} />} onClick={() => { about('share', 'mayoreo', code); setSharing(true); }}>{t('product.share')}</Button>
            </div>
            <div className="mt-1 md:mt-3 md:grid md:grid-cols-2 md:gap-10">
                <ProductPhotos product={product} />
                <div className="mt-5 min-w-0 md:mt-0">
                    <p className="text-[32px] font-bold leading-none tracking-[-0.02em]">{each} <span className="text-base font-medium tracking-normal text-gray-500">{per(product)}</span></p>
                    <h1 className="mt-2 break-words text-xl font-semibold leading-[26px]">{name}</h1>
                    {onList > 0 && <p aria-live="polite" className="mt-1.5 text-[13px] font-semibold text-brand-700">{c(`${onList} en tu lista`, `${onList} on your list`, `清单里有 ${onList} 件`)}</p>}
                    <SizeChips product={product} sizes={detail!.sizes} onSize={p => navigate(wholesalePath(p.code), { replace: true })} />
                    <ProductFacts product={product} />
                    <div className="mt-6 hidden md:block">{actions}</div>
                    <p className="mt-4 text-[13px] leading-[19px] text-gray-500">{c('Junta tu lista y mándala por WhatsApp. Te confirmamos existencia, envío y total antes de que pagues.', 'Put your list together and send it on WhatsApp. We confirm stock, shipping and total before you pay.', '选好之后用 WhatsApp 把清单发给我们。确认库存、运费和总价后再付款。')}</p>
                </div>
            </div>
            {detail!.similar.length > 0 && (
                <section className="mt-10 md:mt-14">
                    <h2 className="mb-3.5 text-base font-bold md:text-xl">{c('Parecidas', 'Similar', '类似的')}</h2>
                    <ul className="grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4 md:gap-x-5">
                        {detail!.similar.map((p, i) => (
                            <Similar key={p.id} code={p.code} from={{ surface: 'similar', grp: product.group, pos: i + 1 }}>
                                <Link to={wholesalePath(p.code)} onClick={() => pressed('mayoreo', p.code, { surface: 'similar', grp: product.group, pos: i + 1 })} className="block rounded-[20px] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                    <ProductPicture product={p} className="block aspect-square w-full rounded-[20px]" />
                                    <span className="mt-2 block text-base font-bold">{money(p.tiers[0].price)} <span className="text-[13px] font-medium text-gray-500">{per(p)}</span></span>
                                    <span className="line-clamp-2 text-sm leading-[19px]">{nameOf(p, language)}</span>
                                </Link>
                            </Similar>
                        ))}
                    </ul>
                </section>
            )}
            {things.length > 0 && (
                <ul className="mt-9 flex flex-wrap gap-2.5">
                    {things.map(x => <li key={x.slug}><Link to={typePath(x)} className="flex min-h-11 items-center rounded-full border-[1.5px] border-gray-300 px-4 py-2 text-sm font-semibold transition-colors hover:border-gray-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">{c(`${x.name.es} al mayoreo`, `${x.name.en}, wholesale`, `${x.name.zh}批发`)}</Link></li>)}
                </ul>
            )}
            {text && <Questions faq={text.faq} />}
            <PageLinks about={product.group ?? product.category} many={3} className="mt-10" />
            <SiteFooter className="mt-12" />
            <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-gray-200 bg-white px-4 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] pt-3 md:hidden">{actions}</div>
            <ShareSheet open={sharing} onClose={() => setSharing(false)} path={wholesalePath(product.code)} text={`${name} · ${each} ${per(product)} ${c('de mayoreo', 'wholesale', '批发')}`} />
        </main>
    );
};
