import React, { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage, useLocale } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { isSettled } from '@/lib/queryClient';
import { SiteFooter } from '@/components/SiteFooter';
import { Button, EmptyState, IconButton, buttonClass } from '@/components/ui/primitives';
import { Questions } from '@/features/mayoreo/Questions';
import { wholesaleCategoryPath } from '@/features/mayoreo/order';
import { Cover, Goods, PageCards } from '@/features/pages/Cards';
import { PageBody } from '@/features/pages/PageBody';
import { usePage, usePages, type PageKind } from '@/features/pages/usePages';
import { askPath } from '../../api/_lib/domain/askChatGPT';
import { coverPath, pagePath } from '../../api/_lib/domain/pages';
import { ASK_CHATGPT, GUIDES_TEXT, PROMO_PATH, PROMO_TEXT } from '../../api/_lib/seo/site';
import { breadcrumbSchema, faqSchema } from '../../api/_lib/seo/schema';
import { slugTitle } from '../../api/_lib/seo/wholesaleText';

/** /guias: what there is to read, and the themes of Mayoreo. */
export const GuidesPage: React.FC = () => {
    const c = useCopy(), { t, language } = useLanguage(), goBack = useBackNavigation('/'), { data, isLoading, isError, refetch } = usePages();
    const guides = data?.filter(p => p.kind === 'guia') ?? [], themes = data?.filter(p => p.kind === 'tema') ?? [];
    useSEO({ title: language === 'es' ? GUIDES_TEXT.title : `${c('Guías', 'Guides', '指南')} | DESCU`, description: GUIDES_TEXT.desc, url: 'https://descu.ai/guias', noindex: !isLoading && guides.length + themes.length === 0 });
    return (
        <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <h1 className="mt-1 text-[30px] font-semibold leading-[38px] tracking-[-0.02em] md:text-[44px] md:leading-[54px]">{c('Guías', 'Guides', '指南')}</h1>
            <p className="mt-3 max-w-3xl text-[17px] leading-[26px] text-gray-600">{c(GUIDES_TEXT.desc, 'What to sell in each season, how to stock a shop with little money and what to check before buying used. In Spanish.', '每个季节卖什么、小本怎么进货、买二手前看什么。内容是西班牙语。')}</p>
            {isLoading ? <div className="mt-7 grid animate-pulse gap-5 sm:grid-cols-2 md:grid-cols-3" role="status" aria-label={t('common.loading')}>{[0, 1, 2].map(i => <div key={i} className="aspect-video rounded-3xl bg-gray-100" />)}</div>
                : isError ? <EmptyState title={c('No pude cargar las guías.', "I couldn't load the guides.", '没加载出来。')} action={<Button onClick={() => refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>} />
                    : guides.length + themes.length === 0 ? <EmptyState title={c('Todavía no hay guías.', 'No guides yet.', '还没有内容。')} action={<Link to="/mayoreo" className={buttonClass()}>{c('Ver el mayoreo', 'See wholesale', '看批发')}</Link>} />
                        : <div className="mt-7"><PageCards pages={guides} />{themes.length > 0 && <section className={guides.length > 0 ? 'mt-12' : ''}><h2 className="mb-4 text-xl font-bold tracking-[-0.01em]">{c('Selecciones de mayoreo', 'Wholesale selections', '批发选品')}</h2><PageCards pages={themes} /></section>}
                            <Link to={PROMO_PATH} className="mt-8 inline-flex min-h-11 items-center rounded-lg text-[17px] font-semibold text-brand-700 hover:underline focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">{c(PROMO_TEXT.heading, 'Promotions in Mexican shops', '墨西哥商店的促销')}</Link></div>}
            <SiteFooter className="mt-14" />
        </main>
    );
};

/** /guias/{slug} and /mayoreo/t/{slug} */
export const GuidePage: React.FC<{ kind: Extract<PageKind, 'guia' | 'tema'> }> = ({ kind }) => {
    const { slug = '' } = useParams(), c = useCopy(), { t } = useLanguage(), locale = useLocale();
    const parent = kind === 'guia' ? { path: '/guias', name: c('Guías', 'Guides', '指南') } : { path: '/mayoreo', name: c('Mayoreo', 'Wholesale', '批发') };
    const goBack = useBackNavigation(parent.path), { data: page, isLoading, error, refetch } = usePage(kind, slug);
    const schema = useMemo(() => (page ? [breadcrumbSchema([{ name: 'DESCU', path: '/' }, { name: kind === 'guia' ? 'Guías' : 'Mayoreo', path: kind === 'guia' ? '/guias' : '/mayoreo' }, { name: page.title, path: pagePath(page) }]), ...(page.faq.length > 0 ? [faqSchema(page.faq)] : [])] : undefined), [page, kind]);
    useSEO({ title: page ? `${page.title} | DESCU` : 'DESCU', description: page?.description, image: page && `https://descu.ai${coverPath(page)}`, url: `https://descu.ai${pagePath({ kind, slug })}`, schema, noindex: isSettled(error) });
    return (
        <main className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <div className="flex items-center gap-1"><IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton><Link to={parent.path} className="text-sm text-gray-600 hover:underline">{parent.name}</Link></div>
            {!page ? (isLoading ? <div className="mt-4 aspect-video max-w-3xl animate-pulse rounded-3xl bg-gray-100" role="status" aria-label={t('common.loading')} />
                : isSettled(error) ? <EmptyState title={c('Esta página ya no está.', 'This page is gone.', '这个页面已经没有了。')} action={<Link to={parent.path} className={buttonClass()}>{parent.name}</Link>} />
                    : <EmptyState title={c('No pude cargar esta página.', "I couldn't load this page.", '页面没加载出来。')} action={<Button onClick={() => refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>} />) : (
                <article lang="es-MX">
                    <h1 className="mt-1 max-w-3xl text-[30px] font-semibold leading-[38px] tracking-[-0.02em] md:text-[44px] md:leading-[54px]">{page.title}</h1>
                    <p className="mt-2 text-[13px] text-gray-500">{new Date(page.changed).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                    {kind === 'guia' && <Cover page={page} eager className="mt-5 max-w-3xl" />}
                    <PageBody body={page.body} parts={page.parts} surface={kind} />
                    {page.goods.length > 0 && <section className="mt-8"><Goods goods={page.goods} surface="tema" /></section>}
                    {page.category && !page.parts.some(p => p?.is === 'goods' && p.slug === page.category) && <Link to={wholesaleCategoryPath(page.category)} className={buttonClass('secondary', 'md', 'mt-8')}><span className="truncate">{c(`Ver todo: ${slugTitle(page.category, 'es')}`, `See all: ${slugTitle(page.category, 'en')}`, `看全部：${slugTitle(page.category, 'zh')}`)}</span></Link>}
                    {askPath(page) && <p className="mt-8 max-w-3xl text-[17px] leading-[26px]">{c(ASK_CHATGPT.before, 'Still not sure what to order?', '还不知道进什么货？')} <a href={askPath(page)!} target="_blank" rel="nofollow noopener noreferrer" className="font-semibold text-brand-700 underline underline-offset-2">{c(ASK_CHATGPT.link, 'Ask ChatGPT', '问问 ChatGPT')}</a>{c(ASK_CHATGPT.after, ' and it puts an order together, with prices and shipping.', '，它会配好一份带价格和运费的订单。')}</p>}
                    {page.faq.length > 0 && <Questions faq={page.faq} />}
                </article>
            )}
            {page && page.related.length > 0 && <section className="mt-12"><h2 className="mb-4 text-xl font-bold tracking-[-0.01em]">{c('Sigue con esto', 'Go on with this', '接着看')}</h2><PageCards pages={page.related} /></section>}
            <SiteFooter className="mt-14" />
        </main>
    );
};
