import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import type { MeasurePoint, Product } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage, useLocale } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useAuth } from '@/features/auth';
import { api } from '@/lib/api/client';
import { isSettled, persistent } from '@/lib/queryClient';
import { notify } from '@/lib/toast';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { REGION_CONFIG, useRegion } from '@/contexts/RegionContext';
import { useFavorites } from '@/features/products/useFavorites';
import { getProduct } from '@/features/products/productsApi';
import { mapApiProduct, type ApiProduct } from '@/features/products/productMapper';
import { categoryLabelKey } from '@/features/products/categories';
import { ProductCard } from '@/features/products/components/ProductCard';
import { SaveSearch, type Alert } from '@/features/discovery/SaveSearch';
import type { Criteria } from '@/features/discovery/intent';
import type { PlaceValue } from '@/features/location/mapLinks';
import { LoadFailed } from '@/components/LoadFailed';
import { SignedOutPlaceholder } from '@/components/SignedOutPlaceholder';
import { Button, EmptyState, IconButton, Segmented } from '@/components/ui/primitives';

const PAGE = 12;

/** /saved: what the person kept, and what the assistant is watching for them. */
export default function SavedPage({ origin, onOpen }: {
    origin: MeasurePoint | null;
    onOpen: (v: Criteria, category: string, place: PlaceValue | null, market: string) => void;
}) {
    const c = useCopy();
    const { language, t } = useLanguage();
    const locale = useLocale();
    const navigate = useNavigate();
    const goBack = useBackNavigation('/');
    const { user } = useAuth();
    const { setRegion, formatCurrency } = useRegion();
    const { favorites, toggleFavorite, isLoading, failed, isFetching, refetch } = useFavorites();
    const [view, setView] = useState<'items' | 'alerts'>('items');
    const [watching, setWatching] = useState<Product | null>(null);
    const [limit, setLimit] = useState(PAGE);
    useSEO({ title: `${c('Guardados', 'Saved', '收藏')} | DESCU`, noindex: true });

    const ids = [...favorites].slice(0, limit);
    const items = useQueries({
        queries: ids.map(id => ({
            queryKey: ['savedItem', user?.id, id, language],
            enabled: view === 'items',
            retry: persistent.retry,
            queryFn: () => getProduct(id, language),
            select: (row: ApiProduct) => mapApiProduct(row, origin),
        })),
    });
    const alerts = useQuery({
        queryKey: ['alerts', user?.id],
        enabled: !!user && view === 'alerts',
        queryFn: () => api.get<Alert[]>('/api/saved-searches', { auth: 'required' }),
    });

    const requests = useQuery({
        queryKey: ['my-requests', user?.id],
        enabled: !!user && view === 'alerts',
        queryFn: () => api.get<{ id: string; page: string | null; q: string; max_price: number | null; city: string | null }[]>('/api/busco/mine', { auth: 'required' }),
    });

    if (!user) return <SignedOutPlaceholder hintKey="auth.signed_out_hint_profile" />;

    const update = async (a: Alert, remove = false) => {
        try {
            const path = '/api/saved-searches/' + a.id;
            if (remove) await api.delete(path, { auth: 'required' });
            else await api.patch(path, { paused: !a.paused }, { auth: 'required' });
            await alerts.refetch();
        } catch (err) {
            notify.fromError(err, t('toast.action_failed'));
        }
    };
    const closeRequest = async (id: string) => {
        try { await api.post(`/api/busco/${id}/close`, {}, { auth: 'required' }); await requests.refetch(); } catch (err) { notify.fromError(err, t('toast.action_failed')); }
    };
    const openSearch = (a: Alert) => {
        setRegion(a.region);
        onOpen(
            { q: a.q, max_price: a.max_price ?? undefined, delivery: a.delivery ?? undefined, radius_km: a.radius_km ?? undefined },
            a.category,
            a.lat != null && a.lng != null ? { lat: a.lat, lng: a.lng, label: c('Zona guardada', 'Saved area', '已存区域') } : null,
            a.region,
        );
    };
    const describe = (a: Alert) => (a.product_id
        ? c(`Si baja de ${formatCurrency(Number(a.watch_price), a.currency || 'MXN')}`, `If it drops below ${formatCurrency(Number(a.watch_price), a.currency || 'MXN')}`, `低于 ${formatCurrency(Number(a.watch_price), a.currency || 'MXN')} 时`)
        : [
            a.category !== 'all' && a.q ? t(categoryLabelKey(a.category)) : '',
            a.max_price ? c(`hasta ${formatCurrency(a.max_price, REGION_CONFIG[a.region].currency)}`, `up to ${formatCurrency(a.max_price, REGION_CONFIG[a.region].currency)}`, `${formatCurrency(a.max_price, REGION_CONFIG[a.region].currency)} 以内`) : '',
            a.delivery ? t('delivery.' + a.delivery) : '',
            a.radius_km ? c(`a menos de ${a.radius_km} km`, `within ${a.radius_km} km`, `${a.radius_km} 公里内`) : '',
        ].filter(Boolean).join(', ') || REGION_CONFIG[a.region].name);

    return (
        <main className="mx-auto w-full min-w-0 max-w-4xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <h1 className="mt-1 text-[27px] font-semibold leading-9 tracking-[-0.015em] md:text-[34px] md:leading-[44px]">
                {view === 'alerts' ? c('Lo que busco por ti.', 'What I am looking for.', '我在帮你找的。') : c('Lo que guardaste.', 'What you saved.', '你收藏的。')}
            </h1>
            <Segmented
                className="mt-5 max-w-md"
                label={c('Ver', 'View', '查看')}
                value={view}
                onChange={setView}
                options={[{ value: 'items', label: c('Artículos', 'Items', '商品') }, { value: 'alerts', label: c('Alertas', 'Alerts', '提醒') }]}
            />

            {view === 'alerts' && !!requests.data?.length && (
                <section className="mt-6">
                    <h2 className="text-base font-bold">{c('Publicado en “Se busca”', 'Posted under “Wanted”', '公开的求购')}</h2>
                    <ul className="mt-2 border-b border-gray-200">
                        {requests.data.map(r => (
                            <li key={r.id} className="flex items-center justify-between gap-3 border-t border-gray-200 py-3">
                                <p className="min-w-0 break-words text-[15px]"><b>{r.q}</b>{[r.max_price ? c(`hasta ${formatCurrency(Number(r.max_price), 'MXN')}`, `up to ${formatCurrency(Number(r.max_price), 'MXN')}`, `${formatCurrency(Number(r.max_price), 'MXN')} 以内`) : '', r.city].filter(Boolean).map(x => `, ${x}`).join('')}</p>
                                <Button size="sm" variant="ghost" className="flex-shrink-0" onClick={() => closeRequest(r.id)}>{c('Ya no lo busco', 'Not any more', '不找了')}</Button>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            {view === 'alerts' ? (
                alerts.isLoading ? (
                    <div className="mt-6 animate-pulse space-y-4" role="status" aria-label={t('common.loading')}>{[0, 1].map(i => <div key={i} className="h-24 rounded-3xl bg-gray-100" />)}</div>
                ) : alerts.isError ? (
                    <EmptyState title={c('No pude cargar tus alertas.', "I couldn't load your alerts.", '提醒没加载出来。')} action={<Button onClick={() => alerts.refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>} />
                ) : !alerts.data?.length ? (
                    <EmptyState title={c('No estoy buscando nada.', "I'm not looking for anything.", '现在没有在帮你找东西。')} hint={c('Busca algo y toca “Avísame”. Te digo en cuanto llegue.', 'Search for something and tap “Tell me”. I let you know when it arrives.', '搜索后点"提醒我"，有货就告诉你。')} action={<Button onClick={() => navigate('/')}>{c('Buscar algo', 'Look for something', '去找东西')}</Button>} />
                ) : (
                    <ul className="mt-5 border-b border-gray-200">
                        {alerts.data.map(a => {
                            const expired = Date.parse(a.expires_at) <= Date.now();
                            const until = new Date(a.expires_at).toLocaleDateString(locale, { day: 'numeric', month: 'long' });
                            return (
                                <li key={a.id} className="border-t border-gray-200 py-4">
                                    <h2 className="break-words text-base font-bold">{a.q || (a.product_id ? c('Un artículo guardado', 'A saved item', '收藏的商品') : t(categoryLabelKey(a.category)))}</h2>
                                    <p className="mt-0.5 text-[15px] first-letter:uppercase">{describe(a)}</p>
                                    <p className="mt-0.5 text-[13px] text-gray-500">
                                        {expired ? c(`Terminó el ${until}`, `Ended on ${until}`, `已于 ${until} 结束`)
                                            : a.paused ? c('En pausa', 'Paused', '已暂停')
                                            : `${a.frequency === 'hourly' ? c('Reviso cada hora', 'I check every hour', '每小时检查') : c('Reviso cada día', 'I check every day', '每天检查')}, ${c(`hasta el ${until}`, `until ${until}`, `到 ${until}`)}`}
                                    </p>
                                    <div className="mt-3 flex flex-wrap gap-2">
                                        {a.product_id
                                            ? <Button size="sm" variant="secondary" onClick={() => navigate('/product/' + a.product_id)}>{c('Ver artículo', 'View item', '查看商品')}</Button>
                                            : <Button size="sm" variant="secondary" onClick={() => openSearch(a)}>{c('Ver qué hay', 'See what there is', '看看现有的')}</Button>}
                                        {!expired && <Button size="sm" variant="secondary" onClick={() => update(a)}>{a.paused ? c('Reanudar', 'Resume', '继续') : c('Pausar', 'Pause', '暂停')}</Button>}
                                        <Button size="sm" variant="ghost" onClick={() => update(a, true)}>{c('Eliminar', 'Delete', '删除')}</Button>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )
            ) : isLoading ? (
                <div className="mt-6 grid animate-pulse grid-cols-2 gap-3 md:grid-cols-4" role="status" aria-label={t('common.loading')}>{[0, 1, 2, 3].map(i => <div key={i} className="aspect-square rounded-[20px] bg-gray-100" />)}</div>
            ) : failed ? (
                <LoadFailed title={c('No pude cargar lo que guardaste.', "I couldn't load what you saved.", '收藏没加载出来。')} retry={refetch} busy={isFetching} />
            ) : favorites.size === 0 ? (
                <EmptyState title={c('Todavía no guardas nada.', "You haven't saved anything yet.", '还没有收藏。')} hint={c('Toca el corazón de un artículo para tenerlo aquí.', 'Tap the heart on an item to keep it here.', '点商品上的爱心就会收藏到这里。')} action={<Button onClick={() => navigate('/')}>{c('Ver artículos', 'See items', '去逛逛')}</Button>} />
            ) : (
                <>
                    <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4 md:gap-x-5">
                        {items.map((q, i) => q.data ? (
                            <div key={ids[i]} className="min-w-0">
                                <ProductCard product={q.data} square isFavorite onToggleFavorite={toggleFavorite} />
                                {q.data.status === 'active' && q.data.seller.id !== user.id && <Button size="sm" variant="ghost" className="!px-0.5" onClick={() => setWatching(q.data!)}>{c('Avísame si baja', 'Tell me if it drops', '降价提醒')}</Button>}
                            </div>
                        ) : q.isLoading ? (
                            <div key={ids[i]} className="aspect-square animate-pulse rounded-[20px] bg-gray-100" />
                        ) : !isSettled(q.error) ? (
                            <div key={ids[i]} className="flex aspect-square flex-col items-start justify-between rounded-[20px] bg-gray-100 p-3.5">
                                <p className="text-sm font-medium">{c('No pude cargarlo.', "I couldn't load it.", '没加载出来。')}</p>
                                <Button size="sm" variant="secondary" onClick={() => void q.refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>
                            </div>
                        ) : (
                            <div key={ids[i]} className="flex aspect-square flex-col items-start justify-between rounded-[20px] bg-gray-100 p-3.5">
                                <p className="text-sm font-medium">{c('Este artículo ya no está.', 'This item is gone.', '这件商品已下架。')}</p>
                                <Button size="sm" variant="secondary" onClick={() => toggleFavorite({ id: ids[i] } as Product)}>{c('Quitar', 'Remove', '移除')}</Button>
                            </div>
                        ))}
                    </div>
                    {limit < favorites.size && <Button variant="secondary" block className="mt-6" onClick={() => setLimit(limit + PAGE)}>{c('Ver más', 'Show more', '查看更多')}</Button>}
                </>
            )}
            {watching && <SaveSearch close={() => setWatching(null)} category="all" product={watching} value={{ q: '', max_price: Number(watching.price) }} near={null} />}
        </main>
    );
}
