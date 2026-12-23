import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api/client';
import { isAbortError } from './errors';

/** 400, 403 and 404 stay the same however often one asks. */
export const isSettled = (error: unknown): boolean => error instanceof ApiError && [400, 403, 404].includes(error.status);

/**
 * For what a person must not lose sight of (chats, orders, saved items): three quick attempts, then one
 * every ten seconds until it works. `failed` is true from the first defeat until the first success, so the
 * page can say so instead of showing an empty list.
 */
export const persistent = {
    retry: (failures: number, error: unknown) => !isSettled(error) && failures < 2,
    refetchInterval: (query: { state: { data: unknown; error: unknown } }) =>
        query.state.data === undefined && query.state.error && !isSettled(query.state.error) ? 10_000 : false as const,
};
export const hasFailed = (query: { data: unknown; errorUpdateCount: number }): boolean => query.data === undefined && query.errorUpdateCount > 0;

/**
 * Shared React Query client.
 * Query keys are centralised in `queryKeys` so invalidation stays consistent.
 */
export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30_000,
            gcTime: 5 * 60_000,
            refetchOnWindowFocus: false,
            // Without a connection a request fails like any other, and the page says so. (The library would
            // wait silently, which looks like an empty list.) It is asked again once the connection is back.
            networkMode: 'always',
            refetchOnReconnect: true,
            retry: (failureCount, error) => !isAbortError(error) && failureCount < 1,
        },
        mutations: {
            retry: 0,
            networkMode: 'always',
        },
    },
});

export const queryKeys = {
    products: {
        all: ['products'] as const,
        list: (language: string, category = 'all', q = '', near = '') => ['products', 'list', language, category, q, near] as const,
        detail: (id: string, language: string) => ['products', 'detail', id, language] as const,
        bySeller: (sellerId: string) => ['products', 'seller', sellerId] as const,
        /** The signed-in seller's own listings, all statuses (profile page). */
        mine: (userId: string) => ['products', 'mine', userId] as const,
    },
    favorites: (userId: string) => ['favorites', userId] as const,
    conversations: (userId: string) => ['conversations', userId] as const,
    orders: (userId: string) => ['orders', userId] as const,
    ratings: (userId: string) => ['ratings', userId] as const,
    publicUser: (userId: string) => ['users', 'public', userId] as const,
    payouts: (userId: string) => ['payouts', userId] as const,
    blocks: (userId: string) => ['blocks', userId] as const,
} as const;
