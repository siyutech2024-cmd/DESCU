import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Heart, MapPin, MessageCircle, Share2, Star } from 'lucide-react';
import { DeliveryType, type Product, type User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { useAuth } from '@/features/auth';
import { useUrlModal } from '@/lib/useUrlModal';
import { ONLINE_MIN_TOTAL_MXN, previewOrderAmounts } from '@/lib/pricing';
import { timeAgo } from '@/lib/timeAgo';
import { queryKeys } from '@/lib/queryClient';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { submitRating, getUserRatingStats } from '@/services/ratingService';
import { searchPath } from '@/features/discovery/intent';
import { headWord } from '../../../../api/_lib/domain/headWord';
import { isEnded } from '@/features/orders/orderActions';
import { useOrders } from '@/features/orders/useOrders';
import { useShippingPrices } from '@/features/orders/useShippingPrices';
import { ReportModal } from '@/features/users/components/ReportModal';
import { RatingModal } from '@/features/users/components/RatingModal';
import { SiteFooter } from '@/components/SiteFooter';
import { AgentLine, Button, IconButton, buttonClass } from '@/components/ui/primitives';
import { categoryLabelKey } from '../categories';
import { regionName } from '@/lib/regionName';
import { distanceOf } from '../distance';
import { listProducts } from '../productsApi';
import { mapApiProduct } from '../productMapper';
import { conditionOf } from '../../../../api/_lib/domain/condition';
import { listingPicturePath } from '../../../../api/_lib/domain/pictureNames';
import { useFavorites } from '../useFavorites';
import { useCountView, useListingInsights } from '../useListingInsights';
import { CheckoutModal } from './CheckoutModal';
import { Gallery } from './Gallery';
import { ListingQuestions } from './ListingQuestions';
import { ProductCard } from './ProductCard';
import { about } from '@/lib/events';
import { useLookedAt } from '@/lib/useSeen';
import { ShareSheet } from './ShareSheet';

interface ProductDetailsProps {
    product: Product;
    /** Measures from the person's own position; undefined once an area is known. */
    locate?: () => void;
    onBack: () => void;
    onContactSeller: (product: Product, intent?: 'offer' | 'ask', draft?: string) => void;
    onRequireLogin: () => void;
    user: User | null;
}

const LONG_DESCRIPTION = 420;
/** Buttons over the photo on phones. */
const floating = 'h-11 rounded-full shadow-sm transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200';
const round = `grid w-11 place-items-center ${floating}`;
const white = 'bg-white text-gray-900 hover:bg-gray-100';

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
    <div className="flex gap-4 border-t border-gray-200 py-3 text-[15px] leading-[22px]">
        <dt className="w-[92px] flex-shrink-0 text-gray-500">{label}</dt>
        <dd className="min-w-0 flex-1 font-medium">{children}</dd>
    </div>
);

/** A listing: photos, price, what the seller says, answers before going to see it, and the deal. */
export const ProductDetails: React.FC<ProductDetailsProps> = ({ product, locate, onBack, onContactSeller, onRequireLogin, user }) => {
    const c = useCopy();
    const { t, language } = useLanguage();
    const { convertPrice, formatCurrency, currency: userCurrency } = useRegion();
    const { openLoginModal } = useAuth();
    const { favorites, toggleFavorite } = useFavorites();
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    // Checkout lives in the URL (`?checkout=1`) so the back button closes it and deep links open it.
    const checkout = useUrlModal('checkout');

    const [reporting, setReporting] = useState(false);
    const [rating, setRating] = useState(false);
    const [sharing, setSharing] = useState(false);
    const [readAll, setReadAll] = useState(false);

    const sellerId = product.seller?.id ?? '';
    const own = !!user && user.id === sellerId;
    const sold = product.status === 'sold';
    const saved = favorites.has(product.id);
    const currency = product.currency || 'MXN';
    const pesos = currency === 'MXN';
    const money = (n: number) => formatCurrency(n, currency);
    const title = product[`title_${language}`] || product.title;
    const description = (product[`description_${language}`] || product.description || '').trim();
    const said = conditionOf(product);
    const converted = convertPrice(product.price, currency);
    const sellerName = product.seller.name || c('Vendedor', 'Seller', '卖家');
    const firstName = sellerName.split(' ')[0];

    const { data: insights } = useListingInsights(product.id, language, !sold);
    useCountView(product.id, own || sold);

    const { data: stats } = useQuery({ queryKey: queryKeys.ratings(sellerId), queryFn: () => getUserRatingStats(sellerId), enabled: !!sellerId });
    const { data: sales = 0 } = useQuery({
        queryKey: ['trust', sellerId, 'sales'],
        queryFn: () => api.get<{ completedSales?: number }>(`/api/users/${sellerId}/credit`).then(d => d.completedSales ?? 0),
        enabled: !!sellerId,
        staleTime: 5 * 60_000,
    });
    // Reviews only after a completed deal between the two (the server enforces the same rule).
    const { data: canRate = false } = useQuery({
        queryKey: ['ratings', 'can-rate', sellerId, user?.id ?? ''],
        queryFn: () => api.get<{ canRate: boolean }>(`/api/ratings/${sellerId}/can-rate`, { auth: 'required' }).then(d => !!d.canRate),
        enabled: !!sellerId && !!user && !own,
        staleTime: 5 * 60_000,
    });
    const { data: more = [] } = useQuery({
        queryKey: [...queryKeys.products.bySeller(sellerId), 'more', language],
        queryFn: ({ signal }) => listProducts({ language, page: 1, limit: 8, sellerId }, signal).then(rows => rows.map(r => mapApiProduct(r, null))),
        enabled: !!sellerId,
    });
    const others = more.filter(p => p.id !== product.id && p.status !== 'sold').slice(0, 6);

    // Payments and parcels work inside one country.
    const abroad = !!product.country && /^[A-Z]{2}$/.test(user?.country ?? '') && user!.country !== product.country;
    useEffect(() => { setReadAll(false); }, [product.id]);

    const sendRating = async (score: number, comment: string) => {
        if (!user) { openLoginModal(); throw new Error('login required'); }
        try {
            await submitRating(user.id, sellerId, score, comment);
        } catch (err) {
            notify.fromError(err, t('rating.submit_failed'));
            throw err; // the dialog stays open for another try
        }
        notify.success(t('profile.rated_success'));
        await queryClient.invalidateQueries({ queryKey: queryKeys.ratings(sellerId) });
    };

    // Only real comparisons (sold or listed items) are shown to buyers, never a guess.
    const compare = insights?.price && insights.price.basis !== 'estimate' && insights.price.currency === currency ? insights.price : null;
    const compareText = compare && [
        compare.basis === 'sold'
            ? c(`Usados parecidos se vendieron entre ${money(compare.low)} y ${money(compare.high)}.`, `Similar used ones sold for ${money(compare.low)} to ${money(compare.high)}.`, `类似二手成交价在 ${money(compare.low)} 到 ${money(compare.high)} 之间。`)
            : c(`Usados parecidos piden entre ${money(compare.low)} y ${money(compare.high)}.`, `Similar used ones ask ${money(compare.low)} to ${money(compare.high)}.`, `类似二手标价在 ${money(compare.low)} 到 ${money(compare.high)} 之间。`),
        compare.verdict === 'below' ? c('Este cuesta menos.', 'This one costs less.', '这件更便宜。') : compare.verdict === 'above' ? c('Este cuesta más: puedes ofertar.', 'This one costs more: you can make an offer.', '这件偏贵，可以讲讲价。') : '',
    ].filter(Boolean).join(' ');

    const place = product.location_display_name || [product.town || product.district, product.city].filter(Boolean).join(', ') || (product.locationName !== 'Unknown' ? product.locationName : '') || '';
    const hasPoint = product.location.latitude !== 0 || product.location.longitude !== 0;
    const subcategory = product.subcategory ? t(`subcat.${product.subcategory}`) : '';
    const category = subcategory && !/^\[?subcat\./.test(subcategory) ? subcategory : t(categoryLabelKey(product.category));
    const meets = product.deliveryType !== DeliveryType.Shipping || !pesos;
    const ships = product.deliveryType !== DeliveryType.Meetup && pesos;
    useShippingPrices(ships);
    const online = (type: 'meetup' | 'shipping') => previewOrderAmounts(Number(product.price), type, 'online', product.parcel).total;
    // Whoever has ordered it already goes on with that order.
    const { orders } = useOrders();
    const running = user && !own ? orders.find(o => o.product_id === product.id && o.buyer_id === user.id && o.status !== 'pending_payment' && !isEnded(o)) : undefined;

    const away = own || sold ? '' : distanceOf(product);
    const buy = () => { about('checkout', 'usado', product.id, { value: product.price, extra: { signed: !!user } }); if (user) checkout.open(); else onRequireLogin(); };
    const share = () => { about('share', 'usado', product.id); setSharing(true); };
    useLookedAt('usado', own ? null : product.id, 'page');
    const similar = () => navigate(searchPath({ q: headWord(product.title_es || product.title) ?? '' }));

    const actions = own ? (
        <>
            {!sold && <Button size="lg" variant="secondary" className="flex-1" icon={<Share2 size={18} />} onClick={share}>{t('product.share')}</Button>}
            <Link to={`/ventas?id=${product.id}`} className={buttonClass('primary', 'lg', 'flex-1')}>{c('Administrar', 'Manage', '管理这件')}</Link>
        </>
    ) : running ? (
        <>
            <IconButton onClick={() => onContactSeller(product)} aria-label={c(`Escribir a ${firstName}`, `Message ${firstName}`, `联系 ${firstName}`)} className="!h-[52px] !w-[52px] border-[1.5px] border-gray-300 hover:!bg-white hover:border-gray-900"><MessageCircle size={21} /></IconButton>
            <Link to={`/orders?id=${running.id}`} className={buttonClass('primary', 'lg', 'flex-1')}>{c('Ver mi pedido', 'See my order', '查看订单')}</Link>
        </>
    ) : sold ? (
        <Button size="lg" className="flex-1" onClick={similar}>{c('Buscar uno parecido', 'Find one like it', '找类似的')}</Button>
    ) : (
        <>
            <IconButton onClick={() => onContactSeller(product)} aria-label={c(`Escribir a ${firstName}`, `Message ${firstName}`, `联系 ${firstName}`)} className="!h-[52px] !w-[52px] border-[1.5px] border-gray-300 hover:!bg-white hover:border-gray-900"><MessageCircle size={21} /></IconButton>
            <Button size="lg" variant="secondary" className="flex-1" onClick={() => onContactSeller(product, 'offer')}>{c('Ofertar', 'Make an offer', '出价')}</Button>
            <Button size="lg" className="flex-[1.4]" disabled={abroad} onClick={buy}>
                {abroad ? t('product.not_available') : c('Comprar', 'Buy', '购买')}
            </Button>
        </>
    );

    return (
        <main className="pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] md:pb-16">
            {/* The phone's clock stays readable over the photo and over the text that scrolls below it. */}
            <div aria-hidden="true" className="fixed inset-x-0 top-0 z-sticky h-[env(safe-area-inset-top,0px)] bg-white/85 backdrop-blur-sm md:hidden" />
            <div className="mx-auto max-w-6xl px-4 md:px-6 md:pt-6">
                <div className="mb-4 hidden items-center justify-between md:flex">
                    <Button variant="ghost" size="sm" className="-ml-3" icon={<ArrowLeft size={18} />} onClick={onBack}>{t('detail.back')}</Button>
                    <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" icon={<Share2 size={18} />} onClick={share}>{t('product.share')}</Button>
                        <IconButton aria-label={t('nav.favorites')} aria-pressed={saved} onClick={() => toggleFavorite(product)} className={saved ? '!bg-brand-700 !text-white' : ''}><Heart size={20} className={saved ? 'fill-current' : ''} /></IconButton>
                    </div>
                </div>

                <div className="items-start gap-12 md:grid md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
                    <div className="min-w-0 md:sticky md:top-24">
                        <Gallery images={product.images} title={title} faded={sold}>
                            <div className="absolute inset-x-3 top-[calc(0.75rem+env(safe-area-inset-top,0px))] flex items-center justify-between md:hidden">
                                <button type="button" className={`${round} ${white}`} onClick={onBack} aria-label={t('detail.back')}><ArrowLeft size={22} /></button>
                                <span className="flex gap-2">
                                    <button type="button" className={`inline-flex items-center gap-1.5 px-4 text-sm font-bold ${floating} ${white}`} onClick={share}><Share2 size={18} aria-hidden="true" />{t('product.share')}</button>
                                    <button type="button" className={`${round} ${saved ? 'bg-brand-700 text-white hover:bg-brand-800' : white}`} onClick={() => toggleFavorite(product)} aria-pressed={saved} aria-label={t('nav.favorites')}><Heart size={20} className={saved ? 'fill-current' : ''} /></button>
                                </span>
                            </div>
                            {sold && <span className="absolute bottom-3 left-3 rounded-full bg-white px-4 py-2 text-sm font-bold">{t('product.sold')}</span>}
                            {away && <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[13px] font-bold text-gray-900"><MapPin size={14} aria-hidden="true" />{away}</span>}
                        </Gallery>
                    </div>

                    <div className="min-w-0 space-y-7 pt-5 md:pt-0">
                        <div>
                            {own && <AgentLine className="mb-2">{c('Así ven los demás tu anuncio.', 'This is how others see your listing.', '别人看到的就是这样。')}</AgentLine>}
                            <p className="flex flex-wrap items-baseline gap-x-3 text-[34px] font-bold leading-10 tracking-[-0.02em] md:text-[44px] md:leading-[52px]">
                                {money(product.price)}
                                {currency !== userCurrency && <span className="text-base font-medium tracking-normal text-gray-500">≈ {formatCurrency(converted.price, converted.currency)}</span>}
                            </p>
                            <h1 className="mt-1 break-words text-xl font-semibold leading-[26px] md:text-2xl md:leading-8">{title}</h1>
                            <p className="mt-1 text-sm text-gray-500">
                                {[!away ? '' : away.startsWith('<') ? c(`a menos de ${away.slice(2)}`, `less than ${away.slice(2)} away`, `不到 ${away.slice(2)}`) : t('detail.distance_away', { km: away }), product.town || product.city || '', timeAgo(product.createdAt, language)].filter(Boolean).join(' · ')}
                            </p>
                            {compareText && !sold && <AgentLine className="mt-3 !text-sm !leading-5">{compareText}</AgentLine>}
                        </div>

                        {abroad && !own && !sold && (
                            <p className="rounded-2xl bg-gray-100 px-4 py-3 text-sm font-semibold">{c(`Solo se vende dentro de ${regionName(product.country!, language)}.`, `Only sold within ${regionName(product.country!, language)}.`, `只在${regionName(product.country!, language)}境内出售。`)}</p>
                        )}
                        <div className="hidden gap-2.5 md:flex">{actions}</div>

                        {description && (
                            <section>
                                <h2 className="text-base font-bold">{own ? c('Tu descripción', 'Your description', '你的介绍') : c(`Lo que cuenta ${firstName}`, `What ${firstName} says`, `${firstName} 的介绍`)}</h2>
                                <p className="mt-2 whitespace-pre-wrap break-words text-[15px] leading-[23px]">{readAll || description.length <= LONG_DESCRIPTION ? description : description.slice(0, LONG_DESCRIPTION - 40).trimEnd() + '…'}</p>
                                {description.length > LONG_DESCRIPTION && !readAll && <button type="button" className="min-h-11 text-sm font-bold text-brand-700" onClick={() => setReadAll(true)}>{c('Leer todo', 'Read all', '展开全部')}</button>}
                            </section>
                        )}

                        {!own && !sold && <ListingQuestions product={product} ready={insights?.answers ?? []} onAskSeller={q => onContactSeller(product, 'ask', q)} />}

                        <dl className="border-b border-gray-200">
                            {said && <Fact label={c('Estado', 'Condition', '成色')}>{t(`condition.${said}`)}</Fact>}
                            <Fact label={t('detail.delivery')}>{t(`delivery.${product.deliveryType}`)}</Fact>
                            {(place || hasPoint) && (
                                <Fact label={c('Zona', 'Area', '区域')}>
                                    {place || c('Zona aproximada', 'Approximate area', '大致区域')}
                                    {locate && hasPoint && !own && !sold && <button type="button" onClick={locate} className="block min-h-11 text-left text-sm font-bold text-brand-700">{away ? c('Medir desde mi ubicación', 'Measure from my location', '用我的位置算距离') : c('Ver qué tan lejos me queda', 'See how far it is from me', '看看离我多远')}</button>}
                                </Fact>
                            )}
                            {!sold && (
                                <Fact label={c('Pago', 'Payment', '付款')}>
                                    {meets && <span className="block">{c(`${money(product.price)} en efectivo al recibirlo`, `${money(product.price)} in cash on receipt`, `见面付现 ${money(product.price)}`)}</span>}
                                    {meets && pesos && online('meetup') >= ONLINE_MIN_TOTAL_MXN && <span className="block">{c(`${money(online('meetup'))} en línea, protegido hasta que confirmes`, `${money(online('meetup'))} online, held until you confirm`, `线上付 ${money(online('meetup'))}，确认收货后才放款`)}</span>}
                                    {ships && <span className="block">{c(`${money(online('shipping'))} en línea con envío incluido`, `${money(online('shipping'))} online, shipping included`, `线上付 ${money(online('shipping'))}，含运费`)}</span>}
                                </Fact>
                            )}
                            <Fact label={c('Categoría', 'Category', '分类')}>{category}</Fact>
                        </dl>

                        <section aria-label={t('detail.seller')} className="flex items-center gap-3.5">
                            <Link to={`/user/${sellerId}`} className="flex min-w-0 flex-1 items-center gap-3.5 rounded-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                <img src={product.seller.avatar} alt="" className="h-12 w-12 flex-shrink-0 rounded-full bg-gray-100 object-cover" />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[15px] font-semibold">{sellerName}</span>
                                    <span className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-gray-500 [&>*+*]:before:mr-1.5 [&>*+*]:before:content-['·']">
                                        {product.seller.isVerified && <span>{c('Identidad verificada', 'Verified identity', '已实名')}</span>}
                                        {sales > 0 && <span>{sales === 1 ? c('1 venta', '1 sale', '1 笔成交') : c(`${sales} ventas`, `${sales} sales`, `${sales} 笔成交`)}</span>}
                                        {!stats ? null : stats.total_reviews > 0
                                            ? <span className="inline-flex items-center gap-1"><Star size={12} className="fill-amber-500 text-amber-500" aria-hidden="true" />{Number(stats.average_rating).toFixed(1)} ({stats.total_reviews})</span>
                                            : <span>{t('rating.no_reviews')}</span>}
                                    </span>
                                </span>
                                {!canRate && <ChevronRight size={18} className="flex-shrink-0 text-gray-400" />}
                            </Link>
                            {!own && canRate && <Button size="sm" variant="secondary" onClick={() => setRating(true)}>{c('Calificar', 'Rate', '评价')}</Button>}
                        </section>

                        {!own && !sold && <Button block variant="secondary" icon={<Share2 size={18} />} onClick={share}>{c('Compartir este artículo', 'Share this item', '分享这件商品')}</Button>}

                        {!own && <button type="button" className="min-h-11 text-sm font-medium text-gray-500 underline underline-offset-4 hover:text-gray-900" onClick={() => (user ? setReporting(true) : onRequireLogin())}>{t('detail.report')}</button>}
                    </div>
                </div>

                {others.length > 0 && (
                    <section className="mt-10 md:mt-16">
                        <h2 className="mb-3.5 text-base font-bold md:text-xl">{own ? c('Tus otros anuncios', 'Your other listings', '你的其他商品') : c(`${firstName} también vende`, `${firstName} also sells`, `${firstName} 还在卖`)}</h2>
                        <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 md:mx-0 md:grid md:grid-cols-6 md:px-0">
                            {others.map((p, i) => <div key={p.id} className="w-[148px] flex-shrink-0 md:w-auto"><ProductCard product={p} square from={{ surface: 'seller', pos: i + 1 }} /></div>)}
                        </div>
                    </section>
                )}
                {!own && <SiteFooter className="mt-12" />}
            </div>

            {/* Phones: the deal stays within reach of the thumb. */}
            <div className="fixed inset-x-0 bottom-0 z-sticky flex gap-2.5 border-t border-gray-200 bg-white px-4 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] pt-3 md:hidden">{actions}</div>

            <ShareSheet open={sharing} onClose={() => setSharing(false)} path={`/product/${product.id}`} text={`${title} · ${money(product.price)}`} picture={listingPicturePath({ id: product.id, price: product.price, currency, status: product.status, title: product.title, title_es: product.title_es, images: product.images, city: product.city, delivery_type: product.deliveryType }, 'card')} />
            <ReportModal isOpen={reporting} onClose={() => setReporting(false)} targetType="product" targetId={product.id} />
            {user && <CheckoutModal isOpen={checkout.isOpen} onClose={checkout.close} product={product} user={user} />}
            {user && !own && <RatingModal isOpen={rating} onClose={() => setRating(false)} targetUser={product.seller} onSubmit={sendRating} />}
        </main>
    );
};
