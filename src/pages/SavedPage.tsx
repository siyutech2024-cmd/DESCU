import { useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Heart, Bell } from 'lucide-react';
import { useAuth } from '@/features/auth';
import { useFavorites, ProductCard, mapApiProduct, productsApi } from '@/features/products';
import { categoryLabelKey } from '@/features/products/categories';
import { SignedOutPlaceholder } from '@/components/SignedOutPlaceholder';
import { useRegion, REGION_CONFIG } from '@/contexts/RegionContext';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage, useLocale } from '@/i18n';
import { notify } from '@/lib/toast';
import { api } from '@/lib/api/client';
import { Button } from '@/components/ui/primitives';
import type { Coordinates, Product } from '@/types';
import { Link } from 'react-router-dom';
import { SaveSearch, type Alert } from '@/features/discovery/SaveSearch';
import type { Criteria } from '@/features/discovery/intent';
import type { PlaceValue } from '@/features/location/places';

export default function SavedPage({
    origin, onOpen,
}: {
    origin: Coordinates | null;
    onOpen: (v: Criteria, category: string, place: PlaceValue | null, market: string) => void;
}) {
    const { user } = useAuth(),
        { favorites, toggleFavorite, isLoading } = useFavorites();
    const { language, t } = useLanguage(),
        locale = useLocale(),
        c = useCopy();
    const { setRegion } = useRegion();
    const [selected, setSelected] = useState<Product | null>(null);
    const [watch, setWatch] = useState(false);
    const [limit, setLimit] = useState(12);
    const ids = [...favorites].slice(0, limit);
    const products = useQueries({
        queries: ids.map((id) => ({
            queryKey: ['savedItem', user?.id, id, language],
            enabled: !watch,
            retry: false,
            queryFn: () => productsApi.getProduct(id, language),
            select: (row: Awaited<ReturnType<typeof productsApi.getProduct>>) => mapApiProduct(row, origin),
        })),
    });
    const alerts = useQuery({
        queryKey: ['alerts', user?.id],
        enabled: !!user && watch,
        queryFn: () => api.get<Alert[]>('/api/saved-searches', { auth: 'required' }),
    });
    async function update(a: Alert, remove = false) {
        try {
            const path = '/api/saved-searches/' + a.id;
            if (remove) await api.delete(path, { auth: 'required' });
            else await api.patch(path, { paused: !a.paused }, { auth: 'required' });
            await alerts.refetch();
        } catch (err) {
            notify.fromError(err);
        }
    }
    if (!user) return <SignedOutPlaceholder hintKey="auth.signed_out_hint_profile" icon={Heart} />;
    return (
        <main className="mx-auto px-4 max-w-4xl py-6 space-y-5">
            {selected && (
                <SaveSearch
                    close={() => setSelected(null)}
                    category="all"
                    product={selected}
                    value={{ q: '', max_price: Number(selected.price) }}
                    near={null}
                />
            )}
            <h1 className="font-black tracking-tight text-2xl">{c('Guardados', 'Saved', '收藏')}</h1>
            <div className="flex gap-2">
                <Button
                    variant={watch ? 'subtle' : 'primary'}
                    onClick={() => setWatch(false)}
                    icon={<Heart size={16} />}
                >
                    {c('Artículos', 'Items', '商品')}
                </Button>
                <Button
                    variant={watch ? 'primary' : 'subtle'}
                    onClick={() => setWatch(true)}
                    icon={<Bell size={16} />}
                >
                    {c('Búsquedas', 'Searches', '找货提醒')}
                </Button>
            </div>
            {watch ? (
                <div className="space-y-4">
                    {alerts.isLoading ? (
                        t('common.loading')
                    ) : alerts.isError ? (
                        <Button onClick={() => alerts.refetch()}>{c('Reintentar', 'Retry', '重新加载')}</Button>
                    ) : !alerts.data?.length ? (
                        <p>
                            {c(
                                'Busca algo y pulsa Crear alerta.',
                                'Search and choose Save alert.',
                                '在首页搜索后选择保存提醒。',
                            )}
                        </p>
                    ) : (
                        alerts.data.map((a) => {
                            const expired = Date.parse(a.expires_at) <= Date.now();
                            return (
                                <section className="p-5 bg-gray-50 rounded-2xl space-y-3" key={a.id}>
                                    <h2 className="font-bold text-lg break-words">
                                        {a.q || t(categoryLabelKey(a.category))}
                                    </h2>
                                    <p className="text-sm">
                                        {a.product_id
                                            ? c('Si baja de ', 'Below ', '价格低于 ') +
                                              a.watch_price +
                                              ' ' +
                                              a.currency
                                            : [
                                                  a.region,
                                                  a.category !== 'all' && t(categoryLabelKey(a.category)),
                                                  a.max_price &&
                                                      '≤ ' + a.max_price + ' ' + REGION_CONFIG[a.region].currency,
                                                  a.delivery && t('delivery.' + a.delivery),
                                                  a.radius_km && a.radius_km + ' km',
                                              ]
                                                  .filter(Boolean)
                                                  .join(' · ')}
                                    </p>
                                    <p className="text-sm text-gray-600">
                                        {expired
                                            ? c('Vencida', 'Expired', '已到期')
                                            : a.paused
                                              ? c('Pausada', 'Paused', '已暂停')
                                              : a.frequency === 'hourly'
                                                ? c('Cada hora', 'Hourly', '每小时')
                                                : c('A diario', 'Daily', '每天')}{' '}
                                        · {c('Hasta', 'Until', '截止')}{' '}
                                        {new Date(a.expires_at).toLocaleDateString(locale)}
                                    </p>
                                    <div className="flex gap-2 flex-wrap">
                                        {a.product_id ? (
                                            <Link
                                                className="text-brand-700 font-semibold min-h-11 inline-flex items-center"
                                                to={'/product/' + a.product_id}
                                            >
                                                {c('Ver artículo', 'View item', '查看商品')}
                                            </Link>
                                        ) : (
                                            <Button
                                                size="sm"
                                                onClick={() => {
                                                    setRegion(a.region);
                                                    onOpen(
                                                        {
                                                            q: a.q,
                                                            max_price: a.max_price ?? undefined,
                                                            delivery: a.delivery ?? undefined,
                                                            radius_km: a.radius_km ?? undefined,
                                                        },
                                                        a.category,
                                                        a.lat != null && a.lng != null
                                                            ? {
                                                                  lat: a.lat,
                                                                  lng: a.lng,
                                                                  label: c(
                                                                      'Zona guardada',
                                                                      'Saved area',
                                                                      '已存区域',
                                                                  ),
                                                              }
                                                            : null,
                                                        a.region,
                                                    );
                                                }}
                                            >
                                                {c('Ver resultados', 'View results', '查看结果')}
                                            </Button>
                                        )}
                                        {!expired && (
                                            <Button variant="secondary" size="sm" onClick={() => update(a)}>
                                                {a.paused
                                                    ? c('Reanudar', 'Resume', '继续')
                                                    : c('Pausar', 'Pause', '暂停')}
                                            </Button>
                                        )}
                                        <Button size="sm" variant="ghost" onClick={() => update(a, true)}>
                                            {c('Eliminar', 'Delete', '删除')}
                                        </Button>
                                    </div>
                                </section>
                            );
                        })
                    )}
                </div>
            ) : (
                <>
                    {isLoading ? (
                        t('common.loading')
                    ) : !favorites.size ? (
                        <p>
                            {c(
                                'Toca el corazón para guardar un artículo.',
                                'Tap the heart to save a listing.',
                                '点击爱心收藏商品。',
                            )}
                        </p>
                    ) : null}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {products.map((p, i) =>
                            p.data ? (
                                <div key={ids[i]} className="flex flex-col min-w-0">
                                    <div className="flex-1">
                                        <ProductCard
                                            product={p.data}
                                            isFavorite
                                            onToggleFavorite={toggleFavorite}
                                        />
                                    </div>
                                    {p.data.status === 'active' && p.data.seller.id !== user.id && (
                                        <Button
                                            variant="ghost"
                                            onClick={() => setSelected(p.data!)}
                                            icon={<Bell size={15} />}
                                        >
                                            {c('Avisar si baja', 'Price alert', '降价提醒')}
                                        </Button>
                                    )}
                                </div>
                            ) : (
                                <div key={ids[i]}>
                                    {p.isLoading ? t('common.loading') : t('orders.product_unavailable')}
                                </div>
                            ),
                        )}
                    </div>
                    {limit < favorites.size && (
                        <Button onClick={() => setLimit(limit + 12)}>{t('list.load_more')}</Button>
                    )}
                </>
            )}
        </main>
    );
}
