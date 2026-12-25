import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Product } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useScrollMemory } from '@/lib/useScrollMemory';
import { Button, EmptyState } from '@/components/ui/primitives';
import { Feed, FeedSkeleton } from '@/features/products/components/Feed';
import type { Criteria } from '@/features/discovery/intent';
import type { SellSeed } from '@/features/composer/Composer';
import type { ShopType } from '@/features/mayoreo/shops';
import { WishSentence } from '@/features/home/WishSentence';
import { WholesaleEntrance } from '@/features/home/WholesaleEntrance';
import { FeedSentence } from '@/features/home/FeedSentence';
import { MeasuredFrom } from '@/features/location/MeasuredFrom';
import { TaskList } from '@/features/home/TaskList';
import { PageLinks, WantedChips } from '@/features/pages/PageLinks';
import type { AgentTask } from '@/features/home/agentTasks';
// Shared with the bot prerender so both render the same titles.
import { SITE_TEXT, categoryLabel } from '../../api/_lib/seo/site';

interface HomePageProps {
    products: Product[];
    loading: boolean;
    failed: boolean;
    retry: () => void;
    hasMore: boolean;
    isLoadingMore: boolean;
    onLoadMore: () => void;
    criteria: Criteria;
    onCriteria: (v: Criteria) => void;
    category: string;
    onCategory: (id: string) => void;
    area: string | null;
    country: string;
    onPlace: () => void;
    /** No area is known yet: distances are measured from the city of the connection, or not at all. */
    rough?: { city: string | null };
    onExact: () => Promise<void>;
    tasks: AgentTask[];
    favorites: Set<string>;
    onToggleFavorite: (p: Product) => void;
    onBuy: (wish: Criteria) => void;
    onSell: (seed?: SellSeed) => void;
    onStock: (shop: ShopType, budget: number) => void;
    /** Set on /buy/{category}/in/{city}: the page then opens on its listings. `city` is null for the whole country. */
    landing: { city: string | null; wide: string | null } | null;
}

export const HomePage: React.FC<HomePageProps> = ({
    products, loading, failed, retry, hasMore, isLoadingMore, onLoadMore, criteria, onCriteria, category, onCategory,
    area, country, onPlace, rough, onExact, tasks, favorites, onToggleFavorite, onBuy, onSell, onStock, landing,
}) => {
    const { t, language } = useLanguage();
    const c = useCopy();
    const navigate = useNavigate();

    // Title/description follow the language and the active category.
    const site = SITE_TEXT[language];
    const label = category !== 'all' ? categoryLabel(category, language) : null;
    const place = landing?.city || c('México', 'Mexico', '墨西哥');
    const heading = label
        ? c(`${label} de segunda mano en ${place}`, `Used ${label.toLowerCase()} in ${place}`, `${place}二手${label}`)
        : c(`Artículos de segunda mano en ${place}`, `Second-hand items in ${place}`, `${place}二手好物`);
    useSEO({
        title: label || landing ? `${heading} | DESCU` : site.homeTitle,
        description: label || landing ? `${heading}. ${site.shortDesc}` : site.homeDesc,
    });

    const remember = useScrollMemory('home', !loading);
    const waitingForPlace = !!criteria.radius_km && !area;

    return (
        <main className="mx-auto w-full min-w-0 max-w-6xl px-4 pt-3 md:px-6 md:pt-12">
            {landing ? (
                <h1 className="mb-3 text-[26px] font-bold leading-tight tracking-[-0.015em] md:text-[40px]">{heading}</h1>
            ) : (
                <WishSentence products={products} onBuy={onBuy} onSell={onSell} onStock={onStock} />
            )}

            {!landing && <WholesaleEntrance className="mt-7 md:mt-10" />}

            {tasks.length > 0 && <div className="mt-8 md:mt-12"><TaskList tasks={tasks} /></div>}

            <section className={landing ? '' : 'mt-9 md:mt-16'}>
                <FeedSentence value={criteria} onChange={onCriteria} category={category} onCategory={onCategory} area={area} country={country} onPlace={onPlace} />
                {rough && <MeasuredFrom city={rough.city} onExact={onExact} className="mt-1" />}
                <div className={rough ? 'mt-1.5 md:mt-3' : 'mt-4 md:mt-6'}>
                    {waitingForPlace ? (
                        <EmptyState title={c('¿Desde dónde medimos?', 'Measure from where?', '从哪里开始算距离？')} action={<Button onClick={onPlace}>{c('Elegir mi zona', 'Choose my area', '选择我的区域')}</Button>} />
                    ) : failed ? (
                        <EmptyState
                            title={c('No pude cargar los anuncios.', "I couldn't load the listings.", '商品没加载出来。')}
                            hint={c('Revisa tu conexión e inténtalo otra vez.', 'Check your connection and try again.', '检查一下网络，再试一次。')}
                            action={<Button onClick={retry}>{c('Reintentar', 'Retry', '重试')}</Button>}
                        />
                    ) : loading ? (
                        <FeedSkeleton />
                    ) : products.length === 0 ? (
                        <EmptyState
                            title={landing?.city
                                ? c(`Todavía no hay nada en ${landing.city}.`, `Nothing in ${landing.city} yet.`, `${landing.city}还没有商品。`)
                                : criteria.radius_km
                                ? c(`No hay nada a menos de ${criteria.radius_km} km.`, `Nothing within ${criteria.radius_km} km.`, `${criteria.radius_km} 公里内还没有商品。`)
                                : c('Aquí todavía no hay nada.', 'Nothing here yet.', '这里还没有商品。')}
                            hint={criteria.radius_km || landing?.city ? undefined : c('Puedes ser la primera persona en vender algo.', 'You could be the first to sell something.', '你可以第一个来卖。')}
                            action={landing?.wide
                                ? <Button onClick={() => navigate(landing.wide!)}>{c('Ver en todo México', 'See all of Mexico', '看全墨西哥')}</Button>
                                : criteria.radius_km
                                ? <Button onClick={() => onCriteria({ ...criteria, radius_km: undefined })}>{c('Quitar el límite de distancia', 'Remove the distance limit', '取消距离限制')}</Button>
                                : <Button onClick={() => onSell()}>{t('nav.sell')}</Button>}
                        />
                    ) : (
                        <Feed
                            products={products}
                            from={{ surface: landing ? 'landing' : 'home', grp: category === 'all' ? undefined : category }}
                            favorites={favorites}
                            onToggleFavorite={onToggleFavorite}
                            onOpen={p => { remember(); navigate('/product/' + p.id); }}
                            hasMore={hasMore}
                            isLoadingMore={isLoadingMore}
                            onLoadMore={onLoadMore}
                        />
                    )}
                </div>
            </section>

            {!landing && <WantedChips className="mt-12" />}
            {!landing && <PageLinks kind="guia" many={4} title={c('Guías para vender', 'Guides for selling', '卖货指南')} className="mt-10" />}

            <footer className="mt-12 flex flex-wrap items-center gap-x-5 border-t border-gray-200 pt-4 text-[13px] font-medium text-gray-600">
                <span>© {new Date().getFullYear()} DESCU</span>
                <Link to="/como-funciona" className="flex min-h-11 items-center hover:text-gray-900">{t('footer.how_it_works')}</Link>
                <Link to="/mayoreo" className="flex min-h-11 items-center hover:text-gray-900">{c('Mayoreo', 'Wholesale', '批发')}</Link>
                <Link to="/busco" className="flex min-h-11 items-center hover:text-gray-900">{c('Se busca', 'Wanted', '求购')}</Link>
                <Link to="/guias" className="flex min-h-11 items-center hover:text-gray-900">{c('Guías', 'Guides', '指南')}</Link>
                <Link to="/privacy-policy" className="flex min-h-11 items-center hover:text-gray-900">{t('footer.privacy')}</Link>
            </footer>
        </main>
    );
};
