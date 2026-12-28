import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { PageCard, PageKind, PageView, Wanted } from '../../../api/_lib/domain/pages';
import type { PromoView } from '../../../api/_lib/domain/promo';

export type { PageCard, PageKind, PageView, Wanted } from '../../../api/_lib/domain/pages';
const MINUTE = 60_000;

/** Guides, wanted pages and themes that can be read now. `about`: only those on this wholesale category. */
export const usePages = ({ kind, about, many }: { kind?: PageKind; about?: string; many?: number } = {}, enabled = true) =>
    useQuery({ queryKey: ['pages', kind, about, many], enabled, staleTime: 10 * MINUTE, queryFn: ({ signal }) => api.get<{ pages: PageCard[] }>('/api/pages', { params: { kind, about, many }, signal }).then(r => r.pages) });
export const usePage = (kind: PageKind, slug: string) =>
    useQuery({ queryKey: ['page', kind, slug], enabled: !!slug, staleTime: MINUTE, queryFn: ({ signal }) => api.get<PageView>(`/api/pages/${kind}/${slug}`, { signal }) });
export const useWanted = () =>
    useQuery({ queryKey: ['wanted'], staleTime: MINUTE, queryFn: ({ signal }) => api.get<{ wanted: Wanted[]; asking: number }>('/api/busco', { signal }) });
/** Promotions of other shops, five a page. The last page stays until the next one is there. */
export const usePromo = (page: number) =>
    useQuery({ queryKey: ['promo', page], staleTime: MINUTE, placeholderData: keepPreviousData, queryFn: ({ signal }) => api.get<PromoView>('/api/promo', { params: { p: page > 1 ? page : undefined }, signal }) });
