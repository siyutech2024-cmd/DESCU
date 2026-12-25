import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Product, User } from '@/types';
import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/queryClient';
import { mapApiProduct, type ApiProduct } from '@/features/products/productMapper';
import type { ReviewReason } from '../../../api/_lib/domain/reviewReasons';
import type { Parcel } from '../../../api/_lib/domain/shippingPrices';

export interface MyListing extends Product {
    views: number;
    /** Off sale by the seller's own choice; comes back without a new review. */
    paused: boolean;
    /** What the review found wrong. */
    reason?: ReviewReason;
}
export type OwnStatus = 'active' | 'paused' | 'sold';
export type BulkAction = 'pause' | 'resume' | 'delete' | 'ship' | 'meet';
export interface BulkResult { done: string[]; skipped: { id: string; why: 'order' | 'status' | 'currency' }[] }
/** A light row: the first photo and what the list shows. The rest is asked for when a listing is opened to edit it. */
type Row = ApiProduct & { views_count?: number | null; paused?: boolean; reason?: ReviewReason };

const AT_ONCE = 500;

/** Every listing of the signed-in seller, whatever its status, and what can be done to them. */
export const useMyListings = (user: User | null) => {
    const client = useQueryClient();
    const key = queryKeys.products.mine(user?.id ?? '');
    const query = useQuery({
        queryKey: key,
        queryFn: async ({ signal }) => (await api.get<{ listings?: Row[] }>('/api/products/mine', { auth: 'required', signal })).listings ?? [],
        enabled: !!user,
    });
    const listings = useMemo<MyListing[]>(
        () => (query.data ?? []).map(row => ({ ...mapApiProduct(row, null), views: Number(row.views_count) || 0, paused: !!row.paused, reason: row.reason })),
        [query.data],
    );

    const write = (change: (rows: Row[]) => Row[]) => client.setQueryData<Row[]>(key, rows => rows && change(rows));
    const edit = (id: string, change: Partial<Row> | null) => write(rows => (change ? rows.map(r => (r.id === id ? { ...r, ...change } : r)) : rows.filter(r => r.id !== id)));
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
    /** The same thing to many; what cannot be done to a listing is left as it is and said. */
    const bulk = useMutation({
        mutationFn: async ({ ids, action, parcel }: { ids: string[]; action: BulkAction; parcel?: Parcel }): Promise<BulkResult> => {
            const all: BulkResult = { done: [], skipped: [] };
            for (let i = 0; i < ids.length; i += AT_ONCE) {
                const r = await api.post<BulkResult>('/api/products/bulk', { ids: ids.slice(i, i + AT_ONCE), action, ...(parcel ? { parcel } : {}) }, { auth: 'required' });
                all.done.push(...r.done);
                all.skipped.push(...r.skipped);
            }
            return all;
        },
        onSuccess: ({ done }, { action, parcel }) => {
            const set = new Set(done);
            const after = (r: Row): Row => action === 'pause' ? { ...r, status: 'inactive', paused: true }
                : action === 'resume' ? { ...r, status: 'active', paused: false }
                : action === 'meet' ? { ...r, delivery_type: 'meetup' }
                : { ...r, delivery_type: r.delivery_type === 'shipping' ? 'shipping' : 'both', ...(parcel ? { parcel } : {}) };
            write(rows => (action === 'delete' ? rows.filter(r => !set.has(r.id)) : rows.map(r => (set.has(r.id) ? after(r) : r))));
            settle();
        },
        onError: () => client.invalidateQueries({ queryKey: key }),
    });

    return { listings, isLoading: query.isLoading, isError: query.isError, refetch: query.refetch, setStatus, setPrice, remove, bulk, edit };
};
