import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Order } from '@/types';
import { api } from '@/lib/api/client';
import { hasFailed, persistent, queryKeys } from '@/lib/queryClient';
import { useAuth } from '@/features/auth';
import { useLanguage } from '@/i18n';
import { localTitle } from '@/lib/localTitle';
import { CLOSED_STATUSES, requiresAction } from './orderActions';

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
            const data = await api.get<{ orders?: Order[] }>('/api/orders', { params: { limit: 200 }, auth: 'required' });
            // The list embeds the listing as `products`; the rest of the app reads `product`.
            return (data.orders ?? []).map(o => ({ ...o, product: o.product ?? (o as Order & { products?: Order['product'] }).products }));
        },
    });

    const orders = useMemo<Order[]>(
        () => (userId ? (query.data ?? []).map(o => (o.product ? { ...o, product: { ...o.product, title: localTitle(o.product, language) } } : o)) : []),
        [query.data, userId, language],
    );
    /** All orders that are not closed — informational, not a to-do count. */
    const pendingOrderCount = useMemo(() => orders.filter(o => !CLOSED_STATUSES.includes(o.status)).length, [orders]);
    /** Orders waiting on the signed-in user (drives the bottom-nav badge). */
    const actionRequiredCount = useMemo(
        () => (userId ? orders.filter(o => requiresAction(o, userId)).length : 0),
        [orders, userId]
    );

    return { orders, pendingOrderCount, actionRequiredCount, isLoading: !!userId && query.isPending && !hasFailed(query), failed: hasFailed(query), isFetching: query.isFetching, refetch: query.refetch };
};
