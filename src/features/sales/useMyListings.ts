import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Product, User } from '@/types';
import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/queryClient';
import { mapApiProduct, type ApiProduct } from '@/features/products/productMapper';

export interface MyListing extends Product {
    views: number;
    /** Off sale by the seller's own choice; comes back without a new review. */
    paused: boolean;
}
export type OwnStatus = 'active' | 'paused' | 'sold';
type Row = ApiProduct & { views_count?: number | null; paused?: boolean };

const MINE_LIMIT = 100;

/** Every listing of the signed-in seller, whatever its status, and what can be done to them. */
export const useMyListings = (user: User | null) => {
    const client = useQueryClient();
    const key = queryKeys.products.mine(user?.id ?? '');
    const query = useQuery({
        queryKey: key,
        queryFn: async ({ signal }) => {
            const rows = await api.get<Row[]>('/api/products', { params: { seller_id: user!.id, status: 'all', limit: MINE_LIMIT }, auth: 'required', signal });
            return Array.isArray(rows) ? rows : [];
        },
        enabled: !!user,
    });
    const listings = useMemo<MyListing[]>(
        () => (query.data ?? []).map(row => ({ ...mapApiProduct(row, null), views: Number(row.views_count) || 0, paused: !!row.paused })),
        [query.data],
    );

    const edit = (id: string, change: Partial<Row> | null) =>
        client.setQueryData<Row[]>(key, rows => (change ? rows?.map(r => (r.id === id ? { ...r, ...change } : r)) : rows?.filter(r => r.id !== id)));
    // The public lists hold copies of the same listings.
    const settle = () => { client.invalidateQueries({ queryKey: ['products', 'list'] }); client.invalidateQueries({ queryKey: ['products', 'detail'] }); };

    const setStatus = useMutation({
        mutationFn: ({ id, status }: { id: string; status: OwnStatus }) =>
            api.patch<{ product?: { status?: string } }>(`/api/products/${id}/status`, { status }, { auth: 'required' }),
        onSuccess: (r, { id, status }) => { edit(id, { status: r?.product?.status ?? (status === 'paused' ? 'inactive' : status), paused: status === 'paused' }); settle(); },
    });
    const setPrice = useMutation({
        mutationFn: ({ id, price }: { id: string; price: number }) => api.patch(`/api/products/${id}`, { price }, { auth: 'required' }),
        onSuccess: (_r, { id, price }) => { edit(id, { price }); settle(); },
    });
    const remove = useMutation({
        mutationFn: (id: string) => api.delete(`/api/products/${id}`, { auth: 'required' }),
        onSuccess: (_r, id) => { edit(id, null); settle(); },
    });

    return { listings, isLoading: query.isLoading, isError: query.isError, refetch: query.refetch, setStatus, setPrice, remove, edit };
};
