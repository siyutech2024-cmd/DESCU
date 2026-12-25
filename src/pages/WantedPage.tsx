import React, { useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage, useLocale } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useRegion } from '@/contexts/RegionContext';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { isSettled } from '@/lib/queryClient';
import { notify } from '@/lib/toast';
import { SiteFooter } from '@/components/SiteFooter';
import { Button, EmptyState, IconButton } from '@/components/ui/primitives';
import type { SellSeed } from '@/features/composer/Composer';
import { Questions } from '@/features/mayoreo/Questions';
import { Listings } from '@/features/pages/Cards';
import { PageBody } from '@/features/pages/PageBody';
import { WantedNames } from '@/features/pages/PageLinks';
import { usePage, usePages, useWanted, type Wanted } from '@/features/pages/usePages';
import { WantedForm } from '@/features/wanted/WantedForm';
import { closeWanted, useMyWanted } from '@/features/wanted/myWanted';
import { coverPath } from '../../api/_lib/domain/pages';
import { WANTED_TEXT } from '../../api/_lib/seo/site';

const h1 = 'text-[30px] font-semibold leading-[38px] tracking-[-0.02em] md:text-[44px] md:leading-[54px]';
const h2 = 'text-xl font-bold tracking-[-0.01em]';

/** What others want, never who they are. Somebody who has one starts selling with the name filled in. */
const WantedList: React.FC<{ wanted: Wanted[]; onSell: (seed: SellSeed) => void; /** What the page is about: said again only where somebody wants a certain one. */ about?: string }> = ({ wanted, onSell, about }) => {
    const c = useCopy(), locale = useLocale(), { formatCurrency } = useRegion(), mine = useMyWanted();
    return (
        <ul className="mt-3 max-w-3xl border-b border-gray-200">
            {wanted.map(w => { const named = w.q.toLowerCase() !== about?.toLowerCase(); return (
                <li key={w.id} className="flex items-center justify-between gap-3 border-t border-gray-200 py-3.5">
                    <div className="min-w-0">
                        <p className="break-words text-base font-bold leading-snug">{named ? w.q : w.max ? c(`Paga hasta ${formatCurrency(w.max, 'MXN')}`, `Pays up to ${formatCurrency(w.max, 'MXN')}`, `最多出 ${formatCurrency(w.max, 'MXN')}`) : w.q}</p>
                        <p className="mt-0.5 text-[13px] text-gray-600">{[named && w.max ? c(`hasta ${formatCurrency(w.max, 'MXN')}`, `up to ${formatCurrency(w.max, 'MXN')}`, `${formatCurrency(w.max, 'MXN')} 以内`) : '', w.city, new Date(w.at).toLocaleDateString(locale, { day: 'numeric', month: 'short' })].filter(Boolean).join(' · ')}</p>
                    </div>
                    {mine.some(m => m.id === w.id)
                        ? <span className="flex-shrink-0 text-[13px] font-medium text-gray-600">{c('Es tuya', 'Yours', '你发的')}</span>
                        : <Button size="sm" variant="secondary" className="flex-shrink-0" onClick={() => onSell({ title: w.q, ...(w.max ? { price: w.max } : {}) })}>{c('Yo tengo uno', 'I have one', '我有一个')}</Button>}
                </li>
            ); })}
        </ul>
    );
};
/** What this device asked for, to take it down again. */
const Mine: React.FC = () => {
    const c = useCopy(), { formatCurrency } = useRegion(), mine = useMyWanted();
    if (mine.length === 0) return null;
    return (
        <section className="mt-8">
            <h2 className={h2}>{c('Lo que tú buscas', 'What you want', '你发布的求购')}</h2>
            <ul className="mt-3 max-w-3xl border-b border-gray-200">
                {mine.map(w => <li key={w.id} className="flex items-center justify-between gap-3 border-t border-gray-200 py-3"><p className="min-w-0 break-words text-[15px]"><b>{w.q}</b>{w.max ? c(`, hasta ${formatCurrency(w.max, 'MXN')}`, `, up to ${formatCurrency(w.max, 'MXN')}`, `，${formatCurrency(w.max, 'MXN')} 以内`) : ''}</p><Button size="sm" variant="ghost" className="flex-shrink-0" onClick={() => { closeWanted(w).catch(err => notify.fromError(err, c('No se pudo quitar.', "It couldn't be removed.", '没撤下来。'))); }}>{c('Ya no lo busco', 'Not any more', '不找了')}</Button></li>)}
            </ul>
        </section>
    );
};

/** /busco: everything people want to buy second-hand; /busco/{slug}: one thing, who wants it, and what is on sale. */
export const WantedPage: React.FC<{ town?: string; onSell: (seed: SellSeed) => void }> = ({ town, onSell }) => {
    const { slug = '' } = useParams();
    return slug ? <OneThing key={slug} slug={slug} town={town} onSell={onSell} /> : <Everything town={town} onSell={onSell} />;
};

const Everything: React.FC<{ town?: string; onSell: (seed: SellSeed) => void }> = ({ town, onSell }) => {
    const c = useCopy(), { t, language } = useLanguage(), goBack = useBackNavigation('/'), [params] = useSearchParams();
    const { data } = useWanted(), { data: pages } = usePages({ kind: 'busco' }), mine = useMyWanted();
    const others = (data?.wanted ?? []).filter(w => !mine.some(m => m.id === w.id));
    // A link may bring the thing along: /busco?q=bicicleta&max=3000
    const wish = useMemo(() => ({ q: (params.get('q') ?? '').slice(0, 80), max: Number(params.get('max')) || null }), [params]);
    const heading = c('Di qué buscas y te avisamos.', 'Say what you want and we tell you.', '说出想买什么，有货就通知你。');
    useSEO({ title: language === 'es' ? WANTED_TEXT.title : `${heading} | DESCU`, description: WANTED_TEXT.desc, url: 'https://descu.ai/busco' });
    return (
        <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <h1 className={`mt-1 max-w-3xl ${h1}`}>{heading}</h1>
            <p className="mt-3 max-w-3xl text-[17px] leading-[26px] text-gray-600">{c('Los vendedores ven qué se busca usado y cuánto se paga. Si alguien tiene uno, lo publica y te llega el aviso.', 'Sellers see what is wanted second-hand and for how much. If somebody has one, they list it and you hear of it.', '卖家能看到大家想买什么二手、出多少钱。谁有就发布，你会收到通知。')}</p>
            <WantedForm wish={wish} town={town} className="mt-6 max-w-3xl" />
            <Mine />
            {pages && pages.length > 0 && <section className="mt-10"><h2 className={h2}>{c('Lo que más se busca', 'Most wanted', '最多人找的')}</h2><WantedNames pages={pages} className="mt-3 flex-wrap" /></section>}
            {others.length > 0 && <section className="mt-10"><h2 className={h2}>{c('Lo que buscan otros', 'What others want', '别人在找')}</h2><WantedList wanted={others} onSell={onSell} /></section>}
            <SiteFooter className="mt-14" />
        </main>
    );
};

const OneThing: React.FC<{ slug: string; town?: string; onSell: (seed: SellSeed) => void }> = ({ slug, town, onSell }) => {
    const c = useCopy(), { t } = useLanguage(), navigate = useNavigate(), goBack = useBackNavigation('/busco'), { formatCurrency } = useRegion(), [params] = useSearchParams();
    const { data: page, isLoading, error, refetch } = usePage('busco', slug), asked = Number(params.get('max')) || null, q = page?.q ?? '';
    const wish = useMemo(() => ({ q, max: asked ?? page?.max ?? null, page: slug }), [q, asked, page?.max, slug]);
    useSEO({ title: page ? `${page.title} | DESCU` : 'DESCU', description: page?.description, image: page && `https://descu.ai${coverPath(page)}`, url: `https://descu.ai/busco/${slug}`, noindex: isSettled(error) });
    if (!page) return (
        <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            {isLoading ? <div className="mt-4 h-72 max-w-3xl animate-pulse rounded-3xl bg-gray-100" role="status" aria-label={t('common.loading')} />
                : isSettled(error) ? <EmptyState title={c('Esta página ya no está.', 'This page is gone.', '这个页面已经没有了。')} action={<Button onClick={() => navigate('/busco')}>{c('Decir qué busco', 'Say what I want', '说说想买什么')}</Button>} />
                    : <EmptyState title={c('No pude cargar esta página.', "I couldn't load this page.", '页面没加载出来。')} action={<Button onClick={() => refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>} />}
        </main>
    );
    const range = page.price && c(`En DESCU se ${page.price.sold ? 'vende' : 'ofrece'} entre ${formatCurrency(page.price.low, 'MXN')} y ${formatCurrency(page.price.high, 'MXN')}, según ${page.price.sample} ${page.price.sold ? 'ventas' : 'anuncios'} parecidos.`, `On DESCU it goes for ${formatCurrency(page.price.low, 'MXN')} to ${formatCurrency(page.price.high, 'MXN')}, from ${page.price.sample} similar ${page.price.sold ? 'sales' : 'listings'}.`, `DESCU 上 ${page.price.sample} 个类似的${page.price.sold ? '成交' : '商品'}，价格在 ${formatCurrency(page.price.low, 'MXN')} 到 ${formatCurrency(page.price.high, 'MXN')}。`);
    return (
        <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <h1 className={`mt-1 max-w-3xl ${h1}`}>{page.title}</h1>
            <p className="mt-3 max-w-3xl text-[17px] leading-[26px] text-gray-600">{page.description}</p>
            {range && <p className="mt-2 max-w-3xl text-[15px] font-semibold leading-[22px]">{range}</p>}
            <WantedForm wish={wish} town={town} fixed className="mt-6 max-w-3xl" />
            <section className="mt-10">
                <div className="flex max-w-3xl items-center justify-between gap-3">
                    <h2 className={h2}>{page.asking > 0 ? c(page.asking === 1 ? 'Una persona lo busca' : `${page.asking} personas lo buscan`, page.asking === 1 ? 'One person wants it' : `${page.asking} people want it`, `${page.asking} 人在找`) : c('¿Tienes uno?', 'Do you have one?', '你有一个？')}</h2>
                    {page.wanted.length === 0 && <Button size="sm" variant="secondary" className="flex-shrink-0" onClick={() => onSell({ title: page.q ?? undefined })}>{c('Yo tengo uno', 'I have one', '我有一个')}</Button>}
                </div>
                {page.wanted.length > 0 ? <WantedList wanted={page.wanted} onSell={onSell} about={page.q ?? undefined} /> : <p className="mt-2 max-w-3xl text-[15px] leading-[22px] text-gray-600">{c('Publícalo gratis con una foto. Quien lo busque recibe el aviso.', 'List it for free with one photo. Whoever wants it hears of it.', '拍张照片免费发布，想买的人会收到通知。')}</p>}
            </section>
            {page.listings.length > 0 && <section className="mt-10"><h2 className={`mb-4 ${h2}`}>{c('En venta ahora', 'On sale now', '现在有卖的')}</h2><Listings listings={page.listings} surface="busco" /></section>}
            <PageBody body={page.body} parts={page.parts} surface="busco" />
            {page.faq.length > 0 && <Questions faq={page.faq} />}
            {page.related.length > 0 && <section className="mt-12"><h2 className={h2}>{c('También se busca', 'Also wanted', '也有人在找')}</h2><WantedNames pages={page.related} className="mt-3 flex-wrap" /></section>}
            <SiteFooter className="mt-14" />
        </main>
    );
};
