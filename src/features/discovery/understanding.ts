import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { useLanguage } from '@/i18n';
import type { Language, Product } from '@/types';
import { commonWords } from './commonThings';
import { aboutLooks, wantedInWords, type Criteria, type Wish } from './intent';

/** What the assistant understood (api/_lib/services/searchUnderstanding.ts). */
export interface Meaning extends Criteria {
    kind: Wish;
    /** Words sellers use for the thing, in any language. */
    words: string[];
    /** Other kinds of things that could help when there is none. */
    near: string[];
}

export const meaningKey = (language: Language, text: string) => ['meaning', language, text.trim().toLowerCase()] as const;
export const fetchMeaning = (text: string, language: Language, heard: string[] = [], signal?: AbortSignal) =>
    api.get<Meaning>('/api/search-understand', { params: { text: text.trim().slice(0, 200), lang: language, heard: heard.join('|') || undefined }, signal });

const PATIENCE_MS = 2500;

const useMeaning = (q: string, enabled: boolean) => {
    const { language } = useLanguage();
    return useQuery({
        queryKey: meaningKey(language, q),
        queryFn: ({ signal }) => fetchMeaning(q, language, [], signal),
        enabled: enabled && !!q,
        staleTime: Infinity,
        gcTime: 60 * 60_000,
        retry: false,
    });
};

/**
 * Other words for what is being looked for ("自行车" → bicicleta, bici). The device knows the common
 * ones; for the rest the search waits a moment, never longer: without them it still looks for the
 * word itself.
 */
export const useSearchWords = (q: string) => {
    const common = useMemo(() => commonWords(q), [q]);
    const { data, isError } = useMeaning(q, common.length === 0);
    const [waitedFor, setWaitedFor] = useState('');
    useEffect(() => {
        if (!q) return;
        const timer = setTimeout(() => setWaitedFor(q), PATIENCE_MS);
        return () => clearTimeout(timer);
    }, [q]);
    return { words: data?.words?.length ? data.words : common, ready: !q || common.length > 0 || !!data || isError || waitedFor === q };
};

/** Other kinds of things that could help; asked for only when nothing was found and nobody said yet. */
export const useNearThings = (q: string, nothingFound: boolean): string[] => {
    const { language } = useLanguage();
    const told = useQueryClient().getQueryData<Meaning>(meaningKey(language, q))?.near ?? [];
    const { data } = useQuery({
        queryKey: ['near', language, q.trim().toLowerCase()],
        queryFn: async ({ signal }) => (await fetchMeaning(q, language, [], signal)).near,
        enabled: nothingFound && !!q && told.length === 0,
        staleTime: Infinity,
        retry: false,
    });
    return told.length > 0 ? told : data ?? [];
};

export interface SmartPick { fits: string[]; best: string | null; why: string }
const READ = 20;

/** Reads the first results against what was asked: which really fit, which to open first and why. */
export const useSmartPick = (value: Criteria, results: Product[], enabled: boolean) => {
    const { language } = useLanguage();
    const wanted = wantedInWords(value).slice(0, 200);
    const ids = results.slice(0, READ).map(p => p.id).join(',');
    const query = useQuery({
        queryKey: ['smart-pick', language, wanted, ids],
        queryFn: ({ signal }) => api.get<SmartPick>('/api/search-pick', { params: { text: wanted, lang: language, ids, look: aboutLooks(value.wish) ? 1 : undefined }, signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(16_000)]) : signal }),
        enabled: enabled && !!wanted && !!ids,
        staleTime: 30 * 60_000,
        retry: false,
    });
    return { pick: query.data ?? null, thinking: query.isFetching && !query.data };
};
