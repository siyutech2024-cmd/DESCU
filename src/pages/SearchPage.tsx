import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type { Coordinates, MeasurePoint, Product } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useAuth } from '@/features/auth';
import { useRegion } from '@/contexts/RegionContext';
import { pressed, tell } from '@/lib/events';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { useScrollMemory } from '@/lib/useScrollMemory';
import { Button, EmptyState, IconButton } from '@/components/ui/primitives';
import { useProducts } from '@/features/products/useProducts';
import { useProductFilters } from '@/features/products/useProductFilters';
import { Feed, FeedSkeleton } from '@/features/products/components/Feed';
import { SaveSearch } from '@/features/discovery/SaveSearch';
import { WantedForm } from '@/features/wanted/WantedForm';
import { WholesaleFound } from '@/features/mayoreo/WholesaleFound';
import { Sheet } from '@/components/ui/Sheet';
import { MeasuredFrom } from '@/features/location/MeasuredFrom';
import { SearchSentence } from '@/features/discovery/SearchSentence';
import { BestPickCard, BestPickThinking } from '@/features/discovery/BestPickCard';
import { bestPick } from '@/features/discovery/bestPick';
import { useNearThings, useSearchWords, useSmartPick } from '@/features/discovery/understanding';
import { searchFromParams, searchPath, type Criteria } from '@/features/discovery/intent';

interface SearchPageProps {
    /** The chosen area: sorts and filters. */
    origin: Coordinates | null;
    /** Where the distances shown are measured from; the city of the connection while no area is known. */
    from: MeasurePoint | null;
    rough?: { city: string | null };
    onExact: () => Promise<void>;
    area: string | null;
    onPlace: () => void;
    favorites: Set<string>;
    onToggleFavorite: (p: Product) => void;
    onAsk: (p: Product, question?: string) => void;
}

/** /buscar: the request as a sentence, the result worth opening first, then the rest. */
export const SearchPage: React.FC<SearchPageProps> = ({ origin, from, rough, onExact, area, onPlace, favorites, onToggleFavorite, onAsk }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const { user } = useAuth();
    const { region, formatCurrency, currency } = useRegion();
    const navigate = useNavigate();
    const goBack = useBackNavigation('/');
    const [params] = useSearchParams();
    const { value, category } = useMemo(() => searchFromParams(params), [params]);
    const [saving, setSaving] = useState(false), [asking, setAsking] = useState(false);

    const country = region === 'Global' ? undefined : region;
    const { words, ready } = useSearchWords(value.q);
    const feed = useProducts(from, { ...value, any: words, category, near: origin, country, enabled: ready });
    const { filteredProducts: results } = useProductFilters(feed.products);

    // Nothing like it: other kinds of things that could still help.
    const none = ready && !feed.isLoading && !feed.error && results.length === 0;
    const near = useNearThings(value.q, none);
    const instead = useProducts(from, { q: near[0], any: near.slice(1), near: origin, country, enabled: none && near.length > 0 });
    const { filteredProducts: helpful } = useProductFilters(instead.products);

    // The assistant reads the results; the plain rules take over when it cannot.
    const worthReading = !!value.q && value.sort !== 'price_desc' && results.length > (value.wish ? 0 : 1);
    const { pick: smart, thinking } = useSmartPick(value, results, worthReading);
    const byRule = useMemo(() => (value.sort === 'price_desc' ? null : bestPick(results, value.q)), [results, value.q, value.sort]);
    const first = smart?.best ? results.find(p => p.id === smart.best) : undefined;
    const only = thinking && results.length === 1 ? results[0] : undefined;
    const pick = thinking && !only ? null : first || only ? { product: (first ?? only)!, reasons: [], caution: null } : smart ? null : byRule;
    const fits = useMemo(() => new Set(smart?.fits ?? []), [smart]);
    const rest = pick ? results.filter(p => p.id !== pick.product.id) : results;
    // What really is the thing, then what only mentions it.
    const same = smart ? smart.fits.map(id => rest.find(p => p.id === id)).filter((p): p is Product => !!p) : rest;
    const related = smart ? rest.filter(p => !fits.has(p.id)) : [];

    // ---------- For the numbers: what was searched and what came of it ----------
    const said = value.q.toLowerCase().trim() || undefined;
    const settled = ready && !feed.isLoading && !feed.error, told = useRef('');
    useEffect(() => {
        const key = params.toString();
        if (!settled || told.current === key) return;
        told.current = key;
        tell('search', { side: 'usado', q: said, grp: category === 'all' ? undefined : category, n: results.length, extra: { more: feed.hasMore, ...(value.sort ? { sort: value.sort } : {}), ...(value.max_price ? { max: value.max_price } : {}), ...(value.radius_km ? { km: value.radius_km } : {}), ...(value.delivery ? { delivery: value.delivery } : {}), ...(value.wish ? { wish: value.wish.slice(0, 80) } : {}) } });
    }, [settled, params, said, category, results.length, feed.hasMore, value]);
    const found = (surface: string, pos = 1) => ({ surface, q: said, pos });

    const set = (v: Criteria, cat = category) => navigate(searchPath(v, cat), { replace: true });
    const remember = useScrollMemory('search' + params.toString(), !feed.isLoading);
    const open = (p: Product) => { remember(); navigate('/product/' + p.id); };
    /** Without an account they say it with a WhatsApp number or an e-mail: many come from Facebook, where Google does not sign them in. */
    const alert = () => (user ? setSaving(true) : setAsking(true));
    const wish = useMemo(() => ({ q: value.q, max: value.max_price ?? null }), [value.q, value.max_price]);

    useSEO({ title: `${value.q || c('Buscar', 'Search', '搜索')} | DESCU`, noindex: true });

    // What stands in the way when nothing is found, one tap each to drop.
    const relax: { label: string; to: Criteria }[] = [
        ...(value.max_price || value.min_price ? [{ label: c('Sin límite de precio', 'No price limit', '不限价格'), to: { ...value, min_price: undefined, max_price: undefined } }] : []),
        ...(value.radius_km ? [{ label: c('Más lejos', 'Farther away', '范围大一点'), to: { ...value, radius_km: undefined } }] : []),
        ...(value.delivery ? [{ label: c('Con o sin envío', 'Any delivery', '不限交货方式'), to: { ...value, delivery: undefined } }] : []),
    ];
    const measuring = !!rough && results.length > 0;
    const what = value.q ? `“${value.q}”` : c('nada así', 'anything like that', '这样的商品');

    return (
        <main className="mx-auto w-full min-w-0 max-w-6xl px-4 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <SearchSentence value={value} category={category} onChange={set} area={area} onPlace={onPlace} />
            {measuring && rough && <MeasuredFrom city={rough.city} onExact={onExact} className="mt-2" />}
            <WholesaleFound q={value.q} className="mb-9 mt-4 md:mt-6" />

            <div className={measuring ? 'mt-1.5 md:mt-3' : 'mt-5 md:mt-8'}>
                {value.radius_km && !origin ? (
                    <EmptyState className="!pt-4" title={c('¿Desde dónde medimos?', 'Measure from where?', '从哪里开始算距离？')} action={<Button onClick={onPlace}>{c('Elegir mi zona', 'Choose my area', '选择我的区域')}</Button>} />
                ) : feed.error ? (
                    <EmptyState className="!pt-4" title={c('No pude buscar.', "I couldn't search.", '没搜成功。')} hint={c('Revisa tu conexión e inténtalo otra vez.', 'Check your connection and try again.', '检查一下网络，再试一次。')} action={<Button onClick={() => feed.refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>} />
                ) : feed.isLoading || !ready ? (
                    <FeedSkeleton />
                ) : results.length === 0 ? (
                    <>
                        <EmptyState
                            className="!pt-4"
                            title={relax.length > 0 ? c(`No encontré ${what} con esas condiciones.`, `I found no ${what} with those conditions.`, `按这些条件没找到${what}。`) : c(`Ahora no hay ${what} de segunda mano.`, `There is no second-hand ${what} right now.`, `现在没有二手的${what}。`)}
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
                        {helpful.length > 0 && (
                            <section className="mt-6">
                                <h2 className="mb-3.5 text-base font-bold">{c('Esto te puede servir', 'These could help', '这些也许用得上')}</h2>
                                <Feed products={helpful} from={found('instead')} favorites={favorites} onToggleFavorite={onToggleFavorite} onOpen={open} hasMore={instead.hasMore} isLoadingMore={instead.isLoadingMore} onLoadMore={instead.loadMore} />
                            </section>
                        )}
                    </>
                ) : (
                    <>
                        {thinking && !only ? <BestPickThinking count={Math.min(results.length, 20)} /> : pick && <BestPickCard pick={pick} why={first && smart?.why} reading={!!only} onOpen={p => { pressed('usado', p.id, found('best')); open(p); }} onAsk={onAsk} saved={favorites.has(pick.product.id)} onSave={onToggleFavorite} />}
                        {smart && smart.fits.length === 0 && (
                            <p className="text-[17px] font-semibold leading-6">{c(`Ahora no hay ${what} tal cual. Esto es lo más parecido.`, `There is no ${what} as such right now. This is the closest.`, `现在没有正好是${what}的，这些最接近。`)}</p>
                        )}
                        {same.length > 0 && (
                            <section className={thinking || pick ? 'mt-9' : ''}>
                                {pick && !thinking && <h2 className="mb-3.5 text-base font-bold">{c('También hay', 'There is also', '还有这些')}</h2>}
                                <Feed
                                    products={same}
                                    from={found('search', pick ? 2 : 1)}
                                    favorites={favorites}
                                    onToggleFavorite={onToggleFavorite}
                                    onOpen={open}
                                    hasMore={feed.hasMore && related.length === 0}
                                    isLoadingMore={feed.isLoadingMore}
                                    onLoadMore={feed.loadMore}
                                />
                            </section>
                        )}
                        {related.length > 0 && (
                            <section className="mt-9">
                                {fits.size > 0 && <h2 className="mb-3.5 text-base font-bold">{c('Relacionado', 'Related', '相关的')}</h2>}
                                <Feed products={related} from={found('related', same.length + (pick ? 2 : 1))} favorites={favorites} onToggleFavorite={onToggleFavorite} onOpen={open} hasMore={feed.hasMore} isLoadingMore={feed.isLoadingMore} onLoadMore={feed.loadMore} />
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
            <Sheet open={asking} onClose={() => setAsking(false)} variant="bottom" size="md" title={c('Di qué buscas y te avisamos', 'Say what you want and we tell you', '说出想买什么，有货就通知你')} closeLabel={t('modal.close')}><WantedForm wish={wish} town={area ?? rough?.city ?? undefined} className="!bg-transparent !p-0" /></Sheet>
            {saving && <SaveSearch value={value} category={category} near={origin} close={() => setSaving(false)} />}
        </main>
    );
};
