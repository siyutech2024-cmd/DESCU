import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Flag, Star } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage, useLocale } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { hasFailed, isSettled, persistent, queryKeys } from '@/lib/queryClient';
import { useAuth } from '@/features/auth';
import { avatarFor } from '@/features/auth/authService';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { useScrollMemory } from '@/lib/useScrollMemory';
import { getUserRatingStats, submitRating } from '@/services/ratingService';
import { RatingModal } from '@/features/users/components/RatingModal';
import { ReportModal } from '@/features/users/components/ReportModal';
import { useFavorites } from '@/features/products/useFavorites';
import { listProducts } from '@/features/products/productsApi';
import { mapApiProduct } from '@/features/products/productMapper';
import { Feed, FeedSkeleton } from '@/features/products/components/Feed';
import { LoadFailed } from '@/components/LoadFailed';
import { Button, EmptyState, IconButton } from '@/components/ui/primitives';

/** Public profile as served by `GET /api/users/:userId`. */
interface PublicUser { id: string; name: string | null; avatar_url: string | null; created_at: string | null }
interface Trust { completedSales?: number; memberSince?: string | null }

/** /user/:id: who the seller is and everything they have on sale. */
export const UserProfilePage: React.FC<{ currentUserId?: string }> = ({ currentUserId }) => {
    const { id = '' } = useParams<{ id: string }>();
    const c = useCopy();
    const { t, language } = useLanguage();
    const locale = useLocale();
    const navigate = useNavigate();
    const goBack = useBackNavigation('/');
    const { openLoginModal } = useAuth();
    const { favorites, toggleFavorite } = useFavorites();
    const [rating, setRating] = React.useState(false);
    const [reporting, setReporting] = React.useState(false);

    const person = useQuery({ queryKey: queryKeys.publicUser(id), queryFn: () => api.get<{ user?: PublicUser | null }>(`/api/users/${encodeURIComponent(id)}`).then(d => d?.user ?? null), enabled: !!id, ...persistent });
    const { data: stats, refetch: refetchStats } = useQuery({ queryKey: queryKeys.ratings(id), queryFn: () => getUserRatingStats(id), enabled: !!id });
    const { data: trust } = useQuery({ queryKey: ['trust', id], queryFn: () => api.get<Trust>(`/api/users/${id}/credit`), enabled: !!id, staleTime: 60_000 });
    // Reviews only after a completed deal between the two (the server enforces the same rule).
    const { data: canRate = false } = useQuery({
        queryKey: ['ratings', 'can-rate', id, currentUserId ?? ''],
        queryFn: () => api.get<{ canRate: boolean }>(`/api/ratings/${id}/can-rate`, { auth: 'required' }).then(d => !!d.canRate),
        enabled: !!id && !!currentUserId && currentUserId !== id,
        staleTime: 5 * 60_000,
    });
    const listings = useQuery({
        queryKey: [...queryKeys.products.bySeller(id), 'all', language],
        queryFn: ({ signal }) => listProducts({ language, page: 1, limit: 100, sellerId: id }, signal).then(rows => rows.map(r => mapApiProduct(r, null))),
        enabled: !!id,
        ...persistent,
    });
    const remember = useScrollMemory('user' + id, !listings.isLoading);
    const [shown, setShown] = React.useState(20);

    const name = person.data?.name || c('Vendedor', 'Seller', '卖家');
    useSEO({ title: `${name} | DESCU`, noindex: true });

    if (hasFailed(person) || (!person.isLoading && !person.data)) {
        return (
            <main className="mx-auto w-full max-w-6xl px-4 pt-6 md:px-6">
                {hasFailed(person) && !isSettled(person.error)
                    ? <LoadFailed title={c('No pude cargar este perfil.', "I couldn't load this profile.", '这个主页没加载出来。')} retry={person.refetch} busy={person.isFetching} />
                    : <EmptyState title={t('profile.user_not_found')} action={<Button onClick={() => navigate('/')}>{t('product.not_found_back')}</Button>} />}
            </main>
        );
    }
    const products = listings.data ?? [];
    const since = trust?.memberSince || person.data?.created_at;
    const facts = [
        trust?.completedSales ? (trust.completedSales === 1 ? c('1 venta', '1 sale', '1 笔成交') : c(`${trust.completedSales} ventas`, `${trust.completedSales} sales`, `${trust.completedSales} 笔成交`)) : '',
        since ? c(`desde ${new Date(since).toLocaleDateString(locale, { month: 'long', year: 'numeric' })}`, `since ${new Date(since).toLocaleDateString(locale, { month: 'long', year: 'numeric' })}`, `${new Date(since).toLocaleDateString(locale, { month: 'long', year: 'numeric' })}加入`) : '',
    ].filter(Boolean).join(' · ');
    const submit = async (score: number, comment: string) => {
        if (!currentUserId) { openLoginModal(); throw new Error('login required'); }
        try {
            await submitRating(currentUserId, id, score, comment);
        } catch (err) {
            notify.fromError(err, t('rating.submit_failed'));
            throw err;
        }
        notify.success(t('profile.rated_success'));
        void refetchStats();
    };

    return (
        <main className="mx-auto w-full min-w-0 max-w-6xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <div className="flex items-center justify-between">
                <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
                {currentUserId !== id && <IconButton onClick={() => (currentUserId ? setReporting(true) : openLoginModal())} aria-label={t('chat.report_user')} className="-mr-2.5"><Flag size={19} /></IconButton>}
            </div>
            <section className="mt-1 flex items-center gap-4">
                {person.isLoading ? <span className="h-20 w-20 flex-shrink-0 animate-pulse rounded-full bg-gray-100" /> : <img src={person.data?.avatar_url || avatarFor(id)} alt="" className="h-20 w-20 flex-shrink-0 rounded-full bg-gray-100 object-cover" />}
                <div className="min-w-0 flex-1">
                    <h1 className="break-words text-[27px] font-semibold leading-9 tracking-[-0.015em]">{person.isLoading ? '…' : name}</h1>
                    <p className="text-sm leading-5 text-gray-600">
                        {!!stats && stats.total_reviews > 0 && <Star size={14} className="mr-1 inline -translate-y-px fill-amber-500 text-amber-500" aria-hidden="true" />}
                        {[!stats ? '' : stats.total_reviews > 0 ? `${Number(stats.average_rating).toFixed(1)} (${stats.total_reviews})` : t('rating.no_reviews'), facts].filter(Boolean).join(' · ')}
                    </p>
                    {canRate && <Button size="sm" variant="secondary" className="mt-2" onClick={() => setRating(true)}>{c('Calificar', 'Rate', '评价')}</Button>}
                </div>
            </section>
            <h2 className="mb-4 mt-8 text-base font-bold md:text-xl">{products.length > 0 ? c(`Tiene ${products.length} en venta`, `${products.length} on sale`, `在卖 ${products.length} 件`) : ''}</h2>
            {hasFailed(listings) ? (
                <LoadFailed className="!pt-0" title={c('No pude cargar sus anuncios.', "I couldn't load the listings.", '商品没加载出来。')} retry={listings.refetch} busy={listings.isFetching} />
            ) : listings.isLoading ? <FeedSkeleton /> : products.length === 0 ? (
                <EmptyState className="!pt-0" title={c('Ahora no vende nada.', 'Nothing on sale right now.', '现在没有在卖的。')} action={<Button onClick={() => navigate('/')}>{c('Ver otros artículos', 'See other items', '看看别的')}</Button>} />
            ) : (
                <Feed products={products.slice(0, shown)} favorites={favorites} onToggleFavorite={currentUserId === id ? undefined : toggleFavorite} onOpen={p => { remember(); navigate('/product/' + p.id); }} hasMore={products.length > shown} onLoadMore={() => setShown(n => n + 20)} />
            )}
            {person.data && <RatingModal isOpen={rating} onClose={() => setRating(false)} targetUser={{ id, name, avatar: '', email: '' }} onSubmit={submit} />}
            <ReportModal isOpen={reporting} onClose={() => setReporting(false)} targetType="user" targetId={id} />
        </main>
    );
};
