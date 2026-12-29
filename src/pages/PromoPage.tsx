import React, { useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigationType, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Tag } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage, useLocale } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { useSEO } from '@/hooks/useSEO';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { useScrollMemory } from '@/lib/useScrollMemory';
import { SiteFooter } from '@/components/SiteFooter';
import { Button, Chip, EmptyState, IconButton, buttonClass } from '@/components/ui/primitives';
import { Pager } from '@/components/ui/Pager';
import { Goods } from '@/features/pages/Cards';
import { usePromo } from '@/features/pages/usePages';
import { timeOf, type PromoCard } from '../../api/_lib/domain/promo';
import { PROMO_TEXT, promoPath } from '../../api/_lib/seo/site';

const useTime = () => {
    const c = useCopy(), locale = useLocale();
    return (p: PromoCard, today: string, over = false): string => {
        const t = timeOf(p, today), day = new Date(`${t.day}T12:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
        if (t.is === 'seen') return c(`Precio del ${day}`, `Price of ${day}`, `${day}的价格`);
        if (over) return c(`Terminó el ${day}`, `Ended ${day}`, `${day}已结束`);
        return t.is === 'today' ? c('Termina hoy', 'Ends today', '今天结束') : t.is === 'tomorrow' ? c('Termina mañana', 'Ends tomorrow', '明天结束') : c(`Termina el ${day}`, `Ends ${day}`, `${day}结束`);
    };
};

/** The shop's own picture, from the shop. Where it does not load, the line stands without it. */
const Picture: React.FC<{ src: string | null }> = ({ src }) => {
    const [gone, setGone] = useState(false);
    return (
        <span className="relative grid aspect-square w-full place-items-center self-start overflow-hidden rounded-[20px] border border-gray-200 bg-white md:row-span-2">
            {/* Laid over the box, not in its grid: there a picture taller than wide made the row taller and lost its foot. */}
            {src && !gone ? <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setGone(true)} className="absolute inset-0 h-full w-full object-contain p-1.5" /> : <Tag size={26} className="text-gray-300" aria-hidden="true" />}
        </span>
    );
};

/** One promotion: the whole line leads to the shop, only the words at its end to our own goods of the kind. */
const Row: React.FC<{ promo: PromoCard; today: string; leave: () => void }> = ({ promo: p, today, leave }) => {
    const c = useCopy(), time = useTime(), { formatCurrency } = useRegion(), own = p.own && formatCurrency(p.own.from, 'MXN');
    return (
        <li id={p.id} className="relative grid scroll-mt-20 grid-cols-[96px_minmax(0,1fr)] gap-x-4 border-t border-gray-200 py-5 first:border-t-0 md:grid-cols-[112px_minmax(0,1fr)_auto]">
            <Picture src={p.image} />
            <div className="min-w-0 self-center">
                <a href={p.url} target="_blank" rel="nofollow noopener" lang="es-MX" data-say={`promo ${p.id}`.slice(0, 48)} className="line-clamp-2 text-[17px] font-semibold leading-[23px] after:absolute after:inset-x-0 after:inset-y-2 after:rounded-[20px] hover:underline focus:outline-none focus-visible:after:ring-4 focus-visible:after:ring-brand-200">{p.name}</a>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-xl font-bold leading-tight">{p.price === 0 ? c('Gratis', 'Free', '免费') : formatCurrency(p.price, 'MXN')}</span>
                    {p.off !== null && p.was !== null && <s className="text-[15px] text-gray-500">{formatCurrency(p.was, 'MXN')}</s>}
                    {p.off !== null && p.price > 0 && <Chip>−{p.off}%</Chip>}
                </p>
                <p className="mt-1 text-[15px] leading-[21px] text-gray-600">{p.shop} · {time(p, today)}</p>
            </div>
            <span aria-hidden="true" className={buttonClass('secondary', 'sm', 'self-center max-md:hidden md:row-span-2')}>{c(`Ver en ${p.shop}`, `See at ${p.shop}`, `去 ${p.shop} 看`)}<ExternalLink size={16} /></span>
            {p.own && <Link to={p.own.path} onClick={leave} className="relative z-10 col-span-2 inline-flex min-h-9 items-center justify-self-start rounded-lg text-[15px] font-semibold text-brand-700 hover:underline focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 max-md:mt-1.5 md:col-span-1 md:col-start-2">{c(`Parecidos al mayoreo desde ${own}`, `Similar goods wholesale from ${own}`, `类似的批发款 ${own} 起`)}</Link>}
        </li>
    );
};

/** /promo?p=2: promotions of other shops, five a page, what ends first on top, and two rows of our own goods of the kind. No menu leads here; the list of guides does, at its foot. */
export const PromoPage: React.FC = () => {
    const c = useCopy(), time = useTime(), { t, language } = useLanguage(), goBack = useBackNavigation('/');
    const [params] = useSearchParams(), asked = Math.max(1, Math.floor(Number(params.get('p'))) || 1);
    const { data, isLoading, isPlaceholderData: turning, refetch } = usePromo(asked), page = turning || !data ? asked : data.page;
    // Another page starts at its top; coming back from our goods returns to where one was.
    const moved = useNavigationType(), drawn = useRef(asked), leave = useScrollMemory(`promo:${page}`, !!data && !turning);
    useLayoutEffect(() => {
        if (drawn.current === asked) return;
        drawn.current = asked;
        if (moved !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }, [asked, moved]);
    const heading = c(PROMO_TEXT.heading, 'Promotions in Mexican shops', '墨西哥商店的促销');
    const title = language === 'es' ? PROMO_TEXT.title : `${heading} | DESCU`;
    useSEO({ title: page > 1 ? title.replace(' | DESCU', ` (${c('página', 'page', '页')} ${page}) | DESCU`) : title, description: PROMO_TEXT.desc, url: `https://descu.ai${promoPath(page)}`, noindex: !!data && data.promos.length === 0 });
    return (
        <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <h1 className="mt-1 text-[30px] font-semibold leading-[38px] tracking-[-0.02em] md:text-[44px] md:leading-[54px]">{heading}</h1>
            {!data ? (isLoading ? <div className="mt-7 animate-pulse space-y-5" role="status" aria-label={t('common.loading')}>{[0, 1, 2].map(i => <div key={i} className="h-24 rounded-[20px] bg-gray-100 md:h-28" />)}</div>
                : <EmptyState title={c('No pude cargar las promociones.', "I couldn't load the promotions.", '没加载出来。')} action={<Button onClick={() => refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>} />)
                : data.promos.length === 0 ? <EmptyState title={c('Ahora no hay promociones.', 'No promotions right now.', '现在没有促销。')} action={<Link to="/mayoreo" className={buttonClass()}>{c('Ver el mayoreo', 'See wholesale', '看批发')}</Link>} />
                    : (
                        <>
                            <ul aria-busy={turning} className={`mt-2 transition-opacity md:mt-4 ${turning ? 'opacity-40' : ''}`}>{data.promos.map(p => <Row key={p.id} promo={p} today={data.today} leave={leave} />)}</ul>
                            <Pager page={page} pages={data.pages} to={promoPath} className="-ml-3 mt-1" />
                        </>
                    )}
            {data && data.goods.length > 0 && (
                <section className="mt-9" onClickCapture={leave}>
                    <h2 className="mb-4 text-xl font-bold tracking-[-0.01em]">{c(PROMO_TEXT.own, 'Similar goods, wholesale at DESCU', 'DESCU 批发的类似商品')}</h2>
                    {/* Two rows on every screen: four goods on a phone, eight on a computer. */}
                    <div className="max-md:[&_li:nth-child(n+5)]:hidden"><Goods goods={data.goods} surface="promo" /></div>
                    <Link to="/mayoreo" className={buttonClass('secondary', 'md', 'mt-6')}>{c('Ver todo el mayoreo', 'See all wholesale', '看全部批发')}</Link>
                </section>
            )}
            {data && data.over.length > 0 && (
                <section className="mt-10">
                    <h2 className="mb-2 text-base font-bold">{c(PROMO_TEXT.before, 'Earlier', '之前的')}</h2>
                    <ul className="space-y-1.5 text-[15px] leading-[22px] text-gray-600">{data.over.map(p => <li key={p.id}><span lang="es-MX">{p.name}</span>, {p.shop} · {time(p, data.today, true)}</li>)}</ul>
                </section>
            )}
            {data && data.promos.length > 0 && <p className="mt-8 max-w-3xl text-[13px] leading-[19px] text-gray-500">{c(PROMO_TEXT.note, 'Each shop sells and delivers its own; DESCU is not related to them. Prices can change.', '由各家商店自己销售和发货，DESCU 和它们没有关系。价格可能会变。')}</p>}
            <SiteFooter className="mt-14" />
        </main>
    );
};
