import { useEffect, useRef } from 'react';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { Shelf } from '../../../api/_lib/domain/wholesaleShelf';
import { goodsOf, remember } from './goods';
import type { WholesaleProduct } from './order';

export type { Choice, Shelf } from '../../../api/_lib/domain/wholesaleShelf';

/** What one looks at in the catalogue. All of it is in the address. */
export interface Looking { slug: string; kind: string; size: string; depot: string; q: string; cheap: boolean }

const MINUTE = 60_000;

/** One screen of the catalogue after the other; searching and counting happen on the server. */
export const useShelf = (by: Looking) => {
    const query = useInfiniteQuery({
        queryKey: ['mayoreo', 'shelf', by],
        queryFn: ({ pageParam, signal }) => api.get<Shelf>('/api/mayoreo/shelf', {
            params: { slug: by.slug, kind: by.kind, size: by.size, depot: by.depot, q: by.q, sort: by.cheap ? 'cheap' : '', page: pageParam > 1 ? pageParam : '' }, signal,
        }),
        initialPageParam: 1,
        getNextPageParam: last => (last.page < last.pages ? last.page + 1 : undefined),
        staleTime: 2 * MINUTE, gcTime: 30 * MINUTE,
        // While somebody types or changes a filter the last result stays, instead of an empty page.
        placeholderData: keepPreviousData,
    });
    const asked = useRef(Date.now()), key = JSON.stringify(by), before = useRef(key);
    if (before.current !== key) { before.current = key; asked.current = Date.now(); }
    const pages = query.data?.pages;
    useEffect(() => { if (pages) remember(pages.flatMap(p => p.cards.flat())); }, [pages]);
    return {
        first: pages?.[0], ms: Math.max(0, query.dataUpdatedAt - asked.current), cards: pages?.flatMap(p => p.cards) ?? [],
        isLoading: query.isLoading, isError: query.isError && !pages, error: query.error, isOld: query.isPlaceholderData, refetch: query.refetch,
        hasMore: query.hasNextPage, isLoadingMore: query.isFetchingNextPage, more: () => { if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage(); },
    };
};

export interface ProductDetail { product: WholesaleProduct; /** The same design in every size, itself included. */ sizes: WholesaleProduct[]; similar: WholesaleProduct[] }
/** One product with its sizes and others like it. What a card already showed is there at once. */
export const useWholesaleProduct = (code: string | null) => {
    const { data, isLoading, error, refetch } = useQuery<ProductDetail>({
        queryKey: ['mayoreo', 'product', code],
        queryFn: ({ signal }) => api.get<ProductDetail>(`/api/mayoreo/products/${encodeURIComponent(code!)}`, { signal }),
        enabled: !!code, staleTime: MINUTE,
        placeholderData: () => { const p = code ? goodsOf(code) : null; return p ? { product: p, sizes: [p], similar: [] } : undefined; },
    });
    useEffect(() => { if (data) remember([data.product, ...data.sizes]); }, [data]);
    return { detail: data ?? null, isLoading, error, refetch };
};
