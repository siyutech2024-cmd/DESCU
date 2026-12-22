import { useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { Language } from '@/types';
import type { UsedPrice, PriceVerdict } from '../../../api/_lib/domain/usedPrice';

export interface QuickAnswer { q: string; a: string; known: boolean }
export interface ListingInsights { price: (UsedPrice & { verdict: PriceVerdict }) | null; answers: QuickAnswer[] }

/** Price comparison and ready answers for a listing. Extra information: the page never waits for it. */
export const useListingInsights = (productId: string, language: Language, enabled: boolean) =>
    useQuery({
        queryKey: ['insights', productId, language],
        queryFn: ({ signal }) => api.get<ListingInsights>(`/api/products/${productId}/insights`, { params: { lang: language }, signal }),
        enabled,
        staleTime: 10 * 60_000,
        retry: 0,
    });

export const useAskListing = (productId: string, language: Language) =>
    useMutation({
        mutationFn: (question: string) => api.post<QuickAnswer>(`/api/products/${productId}/ask`, { question, language }, { auth: 'required' }),
    });

/** Counts one view per visit. The seller looking at their own listing does not count. */
export const useCountView = (productId: string, skip: boolean) => {
    useEffect(() => {
        if (skip) return;
        const key = `descu-seen:${productId}`;
        try {
            if (sessionStorage.getItem(key)) return;
            sessionStorage.setItem(key, '1');
        } catch { return; }
        api.post(`/api/products/${productId}/view`, {}).catch(() => undefined);
    }, [productId, skip]);
};
