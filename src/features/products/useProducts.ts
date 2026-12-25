import { useCallback, useMemo } from 'react';
import { useInfiniteQuery, useQueryClient, InfiniteData } from '@tanstack/react-query';
import type { Coordinates, MeasurePoint, Product } from '@/types';
import { useLanguage } from '@/i18n';
import { queryKeys } from '@/lib/queryClient';
import { isAbortError } from '@/lib/errors';
import { listProducts, PRODUCTS_PAGE_SIZE } from './productsApi';
import { mapApiProduct, type ApiProduct } from './productMapper';

type ProductPages = InfiniteData<ApiProduct[], number>;

/**
 * Paginated product feed for the current language.
 *
 * The first request does not require geolocation. Once an area is chosen,
 * the API uses its rounded coordinates for sorting and radius filters.
 * Product cards calculate their distance from the same coordinates.
 */
export interface UseProductsOptions {
    /** Category filter applied server-side (the feed is paginated, so filtering only the loaded page would hide results). */
    category?: string;
    /** Debounced search text; searched on the server. */
    q?: string;
    /** Other words for the same thing; one match is enough. */
    any?: string[];
    min_price?: number;
    max_price?: number;
    radius_km?: number;
    delivery?: 'meetup' | 'shipping';
    country?: string;
    sort?: 'recommended' | 'newest' | 'nearest' | 'price_asc' | 'price_desc';
    /** Real viewer position (null while unknown) — sent so the server sorts by distance. */
    near?: Coordinates | null;
    /** False while something the request depends on is still being worked out. */
    enabled?: boolean;
}

export const useProducts = (
    /** Only for the distance shown on each card. */
    origin: MeasurePoint | null,
    {
        category = 'all',
        q = '',
        any,
        near = null,
        min_price,
        max_price,
        radius_km,
        delivery,
        country,
        sort,
        enabled = true,
    }: UseProductsOptions = {},
) => {
    const { language } = useLanguage();
    const queryClient = useQueryClient();
    const nearKey = near ? `${near.latitude.toFixed(2)},${near.longitude.toFixed(2)}` : '';
    const query_ = q.trim();
    const anyKey = any?.join('|') ?? '';
    const queryKey = useMemo(
        () =>
            [
                ...queryKeys.products.list(language, category, query_, nearKey),
                { any: anyKey, min_price, max_price, radius_km, delivery, country, sort },
            ] as const,
        [language, category, query_, nearKey, anyKey, min_price, max_price, radius_km, delivery, country, sort],
    );

    const query = useInfiniteQuery<ApiProduct[], Error, ProductPages, typeof queryKey, number>({
        queryKey,
        initialPageParam: 1,
        enabled,
        queryFn: ({ pageParam, signal }) =>
            listProducts(
                {
                    language,
                    page: pageParam,
                    category,
                    q: query_,
                    any: anyKey ? anyKey.split('|') : undefined,
                    near,
                    min_price,
                    max_price,
                    radius_km,
                    delivery,
                    country,
                    sort,
                },
                signal,
            ),

        getNextPageParam: (lastPage, pages) =>
            lastPage.length < PRODUCTS_PAGE_SIZE ? undefined : pages.length + 1,
    });

    const products = useMemo<Product[]>(
        () => (query.data?.pages ?? []).flat().map((p) => mapApiProduct(p, origin)),
        [query.data, origin],
    );

    /** Insert a freshly created product at the top of the feed without refetching. */
    const prependProduct = useCallback(
        (product: ApiProduct) => {
            queryClient.setQueryData<ProductPages>(queryKey, (current) => {
                if (!current) return { pages: [[product]], pageParams: [1] };
                const [first = [], ...rest] = current.pages;
                return { ...current, pages: [[product, ...first], ...rest] };
            });
        },
        [queryClient, queryKey],
    );

    /** Patch fields on a product already in the feed (e.g. after boosting). */
    const patchProduct = useCallback(
        (productId: string, patch: Partial<ApiProduct>) => {
            queryClient.setQueryData<ProductPages>(queryKey, (current) =>
                current
                    ? {
                          ...current,
                          pages: current.pages.map((page) =>
                              page.map((p) => (p.id === productId ? { ...p, ...patch } : p)),
                          ),
                      }
                    : current,
            );
        },
        [queryClient, queryKey],
    );

    const error = query.error && !isAbortError(query.error) ? query.error : null;

    return {
        products,
        // Skeletons only while the first page is in flight (`isPending` = no data yet).
        isLoading: query.isPending,
        isLoadingMore: query.isFetchingNextPage,
        hasMore: query.hasNextPage ?? false,
        loadMore: () => {
            if (!query.isFetchingNextPage && query.hasNextPage) query.fetchNextPage();
        },
        error,
        refetch: query.refetch,
        prependProduct,
        patchProduct,
    };
};
