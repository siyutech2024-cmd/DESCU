import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Product } from '@/types';
import { useLanguage } from '@/i18n';
import { hasFailed, persistent, queryKeys } from '@/lib/queryClient';
import { notify } from '@/lib/toast';
import { about } from '@/lib/events';
import { getFavorites, toggleFavorite } from '@/services/favoriteService';
import { useAuth } from '@/features/auth';

const put = (ids: string[], id: string, saved: boolean) => saved ? [...ids.filter(x => x !== id), id] : ids.filter(x => x !== id);

/** The signed-in user's favourite product ids with optimistic toggling. */
export const useFavorites = () => {
    const { user, openLoginModal } = useAuth();
    const { t } = useLanguage();
    const queryClient = useQueryClient();
    const userId = user?.id ?? '';
    const queryKey = queryKeys.favorites(userId);

    const query = useQuery({
        queryKey,
        enabled: !!userId,
        queryFn: () => getFavorites(userId),
        ...persistent,
    });

    const favorites = useMemo(() => new Set(query.data ?? []), [query.data]);

    const mutation = useMutation({
        mutationFn: (productId: string) => toggleFavorite(userId, productId),
        onMutate: async (productId) => {
            await queryClient.cancelQueries({ queryKey });
            // Not loaded yet: nothing to change on screen, the server's answer decides.
            const previous = queryClient.getQueryData<string[]>(queryKey);
            if (previous) queryClient.setQueryData<string[]>(queryKey, put(previous, productId, !previous.includes(productId)));
            return { previous };
        },
        onSuccess: (saved, productId, context) => {
            if (context?.previous) queryClient.setQueryData<string[]>(queryKey, ids => ids && put(ids, productId, saved));
            else void queryClient.invalidateQueries({ queryKey });
            if (saved) about('favorite', 'usado', productId);
            notify.success(saved ? t('toast.favorite_added') : t('toast.favorite_removed'));
        },
        onError: (error, _productId, context) => {
            console.error('[favorites] toggle failed:', error);
            if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
            notify.error(t('toast.favorite_update_failed'));
        },
    });

    const toggle = useCallback(
        (product: Product) => {
            if (!user) {
                openLoginModal();
                return;
            }
            mutation.mutate(product.id);
        },
        [user, openLoginModal, mutation]
    );

    return { favorites, toggleFavorite: toggle, isLoading: !!userId && query.isPending && !hasFailed(query), failed: hasFailed(query), isFetching: query.isFetching, refetch: query.refetch };
};
