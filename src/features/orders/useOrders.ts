import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Order } from '@/types';
import { api } from '@/lib/api/client';
import { hasFailed, persistent, queryKeys } from '@/lib/queryClient';
import { useAuth } from '@/features/auth';
import { useLanguage } from '@/i18n';
import { localTitle } from '@/lib/localTitle';
import { requiresAction } from './orderActions';

const ORDERS_POLL_MS = 30_000;

/** The signed-in user's orders (as buyer or seller), polled every 30 s while the tab is visible. */
export const useOrders = () => {
    const { user } = useAuth();
    const { language } = useLanguage();
    const userId = user?.id ?? '';

    const query = useQuery({
        queryKey: queryKeys.orders(userId),
        enabled: !!userId,
        retry: persistent.retry,
        refetchInterval: query => persistent.refetchInterval(query) || ORDERS_POLL_MS,
        refetchIntervalInBackground: false,
        queryFn: async () => {
            const data = await api.get<{ orders?: Order[]; hasAccount?: boolean | null }>('/api/orders', { params: { limit: 200 }, auth: 'required' });
            // The list embeds the listing as `products`; the rest of the app reads `product`.
            const rows = (data.orders ?? []).map(o => ({ ...o, product: o.product ?? (o as Order & { products?: Order['product'] }).products }));
            return { rows, hasAccount: data.hasAccount ?? null };
        },
    });

    const orders = useMemo<Order[]>(
        () => (userId ? (query.data?.rows ?? []).map(o => (o.product ? { ...o, product: { ...o.product, title: localTitle(o.product, language) } } : o)) : []),
        [query.data, userId, language],
    );
    /** Orders waiting on the signed-in user. */
    const actionRequiredCount = useMemo(
        () => (userId ? orders.filter(o => requiresAction(o, userId)).length : 0),
        [orders, userId]
    );

    /** False when this person sold something online and has not said where the money should go. */
    return { orders, hasAccount: userId ? query.data?.hasAccount ?? null : null, actionRequiredCount, isLoading: !!userId && query.isPending && !hasFailed(query), failed: hasFailed(query), isFetching: query.isFetching, refetch: query.refetch };
};
