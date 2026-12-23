import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { WholesaleProduct } from './order';

/** Everything Mayoreo sells, loaded once: searching, proposing an order and reading a list all happen on the device. */
export const useWholesaleCatalogue = () => {
    const { data, isLoading, isError, refetch } = useQuery({
        queryKey: ['mayoreo'],
        queryFn: ({ signal }) => api.get<{ products: WholesaleProduct[] }>('/api/mayoreo/products', { signal }).then(d => (Array.isArray(d?.products) ? d.products : [])),
        staleTime: 60_000,
    });
    const products = useMemo(() => data ?? [], [data]);
    return { products, isLoading, isError, refetch };
};
