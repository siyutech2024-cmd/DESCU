import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type { Coordinates, Product } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useAuth } from '@/features/auth';
import { useRegion } from '@/contexts/RegionContext';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { useScrollMemory } from '@/lib/useScrollMemory';
import { Button, EmptyState, IconButton } from '@/components/ui/primitives';
import { useProducts } from '@/features/products/useProducts';
import { useProductFilters } from '@/features/products/useProductFilters';
import { Feed, FeedSkeleton } from '@/features/products/components/Feed';
import { SaveSearch } from '@/features/discovery/SaveSearch';
import { SearchSentence } from '@/features/discovery/SearchSentence';
import { BestPickCard } from '@/features/discovery/BestPickCard';
import { bestPick } from '@/features/discovery/bestPick';
import { searchFromParams, searchPath, type Criteria } from '@/features/discovery/intent';

interface SearchPageProps {
    origin: Coordinates | null;
    area: string | null;
    onPlace: () => void;
    favorites: Set<string>;
    onToggleFavorite: (p: Product) => void;
    onAsk: (p: Product, question?: string) => void;
}

/** /buscar: the request as a sentence, the result worth opening first, then the rest. */
export const SearchPage: React.FC<SearchPageProps> = ({ origin, area, onPlace, favorites, onToggleFavorite, onAsk }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const { requireUser } = useAuth();
    const { region, formatCurrency, currency } = useRegion();
    const navigate = useNavigate();
    const goBack = useBackNavigation('/');
    const [params] = useSearchParams();
    const { value, category } = useMemo(() => searchFromParams(params), [params]);
    const [saving, setSaving] = useState(false);

    const feed = useProducts(origin, { ...value, category, near: origin, country: region === 'Global' ? undefined : region });
    const { filteredProducts: results } = useProductFilters(feed.products, origin);
    const pick = useMemo(() => (value.sort === 'price_desc' ? null : bestPick(results, value.q)), [results, value.q, value.sort]);
    const rest = pick ? results.filter(p => p.id !== pick.product.id) : results;

    const set = (v: Criteria, cat = category) => navigate(searchPath(v, cat), { replace: true });
    const remember = useScrollMemory('search' + params.toString(), !feed.isLoading);
    const open = (p: Product) => { remember(); navigate('/product/' + p.id); };
    const alert = () => requireUser(() => setSaving(true));

    useSEO({ title: `${value.q || c('Buscar', 'Search', '搜索')} | DESCU`, noindex: true });

    // What stands in the way when nothing is found, one tap each to drop.
    const relax: { label: string; to: Criteria }[] = [
        ...(value.max_price ? [{ label: c('Sin límite de precio', 'No price limit', '不限价格'), to: { ...value, max_price: undefined } }] : []),
        ...(value.radius_km ? [{ label: c('Más lejos', 'Farther away', '范围大一点'), to: { ...value, radius_km: undefined } }] : []),
        ...(value.delivery ? [{ label: c('Con o sin envío', 'Any delivery', '不限交货方式'), to: { ...value, delivery: undefined } }] : []),
    ];
    const what = value.q ? `“${value.q}”` : c('nada así', 'anything like that', '这样的商品');

    return (
        <main className="mx-auto w-full min-w-0 max-w-6xl px-4 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <SearchSentence value={value} category={category} onChange={set} area={area} onPlace={onPlace} />

            <div className="mt-5 md:mt-8">
                {value.radius_km && !origin ? (
                    <EmptyState className="!pt-4" title={c('¿Desde dónde medimos?', 'Measure from where?', '从哪里开始算距离？')} action={<Button onClick={onPlace}>{c('Elegir mi zona', 'Choose my area', '选择我的区域')}</Button>} />
                ) : feed.error ? (
                    <EmptyState className="!pt-4" title={c('No pude buscar.', "I couldn't search.", '没搜成功。')} hint={c('Revisa tu conexión e inténtalo otra vez.', 'Check your connection and try again.', '检查一下网络，再试一次。')} action={<Button onClick={() => feed.refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>} />
                ) : feed.isLoading ? (
                    <FeedSkeleton />
                ) : results.length === 0 ? (
                    <EmptyState
                        className="!pt-4"
                        title={relax.length > 0 ? c(`No encontré ${what} con esas condiciones.`, `I found no ${what} with those conditions.`, `按这些条件没找到${what}。`) : c(`Ahora no hay ${what}.`, `There is no ${what} right now.`, `现在没有${what}。`)}
                        hint={relax.length > 0
                            ? c('Prueba quitando una condición, o te aviso cuando llegue.', 'Drop one of the conditions, or I can tell you when it arrives.', '去掉一个条件试试，或者有了我告诉你。')
                            : c('Te aviso en cuanto alguien lo publique.', "I'll tell you as soon as somebody lists it.", '有人发布我就告诉你。')}
                        action={
                            <div className="flex flex-wrap gap-2.5">
                                <Button onClick={alert}>{c('Avísame cuando llegue', 'Tell me when it arrives', '有货提醒我')}</Button>
                                {relax.map(r => <Button key={r.label} variant="secondary" onClick={() => set(r.to)}>{r.label}</Button>)}
                            </div>
                        }
                    />
                ) : (
                    <>
                        {pick && <BestPickCard pick={pick} onOpen={open} onAsk={onAsk} saved={favorites.has(pick.product.id)} onSave={onToggleFavorite} />}
                        {rest.length > 0 && (
                            <section className={pick ? 'mt-9' : ''}>
                                {pick && <h2 className="mb-3.5 text-base font-bold">{c('También hay', 'There is also', '还有这些')}</h2>}
                                <Feed
                                    products={rest}
                                    favorites={favorites}
                                    onToggleFavorite={onToggleFavorite}
                                    onOpen={open}
                                    hasMore={feed.hasMore}
                                    isLoadingMore={feed.isLoadingMore}
                                    onLoadMore={feed.loadMore}
                                />
                            </section>
                        )}
                        {!feed.hasMore && (
                            <div className="mt-10 flex flex-col items-start gap-3 rounded-3xl bg-blush p-5 md:flex-row md:items-center md:justify-between">
                                <p className="text-[15px] font-semibold leading-snug">
                                    {value.max_price
                                        ? c(`¿Ninguno? Te aviso si llega otro por menos de ${formatCurrency(value.max_price, currency)}.`, `None of these? I'll tell you if another comes in under ${formatCurrency(value.max_price, currency)}.`, `都不合适？有低于 ${formatCurrency(value.max_price, currency)} 的新货我告诉你。`)
                                        : c('¿Ninguno? Te aviso cuando llegue otro.', "None of these? I'll tell you when another arrives.", '都不合适？来了新的我告诉你。')}
                                </p>
                                <Button onClick={alert} className="flex-shrink-0">{c('Avísame', 'Tell me', '提醒我')}</Button>
                            </div>
                        )}
                    </>
                )}
            </div>
            {saving && <SaveSearch value={value} category={category} near={origin} close={() => setSaving(false)} />}
        </main>
    );
};
