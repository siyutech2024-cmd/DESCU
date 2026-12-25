import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api/client';
import { useLanguage } from '@/i18n';
import type { Language } from '@/types';
import { readingCopy } from '@/lib/readingCopy';
import { compressImage, getFullDataUrl } from '@/services/utils';
import { isPlainThing, parseIntent, readAlone, wishOf, type Criteria, type Wish } from './intent';
import { fetchMeaning, meaningKey, type Meaning } from './understanding';

export type IntentStatus = 'idle' | 'thinking' | 'reading' | 'unclear' | 'failed';
export type Understood = Criteria & { kind: Wish };

const criteriaOf = ({ q, wish, min_price, max_price, radius_km, delivery, sort }: Criteria): Criteria => ({
    q, ...(wish ? { wish } : {}), ...(min_price ? { min_price } : {}), ...(max_price ? { max_price } : {}),
    ...(radius_km ? { radius_km } : {}), ...(delivery ? { delivery } : {}), ...(sort ? { sort } : {}),
});

const PATIENCE_MS = 8000;
const saidKey = (language: Language, text: string) => ['said', language, text.trim().toLowerCase()] as const;

/** Read on the spot: a plain name, or an everyday request the device understands whole. null: ask the assistant. */
const readHere = (text: string): Understood | null => {
    if (isPlainThing(text)) return { kind: 'buy', q: text.trim() };
    const alone = wishOf(text) === 'buy' ? readAlone(text) : null;
    return alone && { kind: 'buy', ...alone };
};

/**
 * Turns what somebody typed, said or photographed into what they mean. A plain name is a search
 * already and everyday requests are read on the spot; anything else goes to the assistant, and if
 * that takes too long the device reads it as well as it can.
 * Photos need an account: they cost more to look at.
 */
export const useSearchIntent = () => {
    const { language } = useLanguage();
    const client = useQueryClient();
    const [status, setStatus] = useState<IntentStatus>('idle');
    const request = useRef(0);
    const forget = useCallback(() => { request.current++; }, []);
    useEffect(() => forget, [forget]);

    /** Forget whatever is in flight. */
    const cancel = useCallback(() => { forget(); setStatus('idle'); }, [forget]);

    const ask = useCallback((text: string, heard: string[] = []) => client.fetchQuery({
        queryKey: saidKey(language, text),
        queryFn: ({ signal }) => fetchMeaning(text, language, heard, signal),
        staleTime: Infinity,
        retry: false,
    }), [client, language]);

    /** Starts thinking while somebody is still typing or talking, so the answer is closer when they finish. */
    const prepare = useCallback((text: string) => {
        if (text.trim().length < 6 || wishOf(text) !== 'buy' || readHere(text)) return;
        void ask(text).catch(() => undefined);
    }, [ask]);

    /** null when it was cancelled. `heard` are other readings of the same speech. */
    const understand = useCallback(async (text: string, heard: string[] = []): Promise<Understood | null> => {
        const here = readHere(text);
        if (here) { cancel(); return here; }

        forget();
        const id = request.current;
        setStatus('thinking');
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            const meaning: Meaning = await Promise.race([
                ask(text, heard),
                new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('The assistant is taking too long')), PATIENCE_MS); }),
            ]);
            if (id !== request.current) return null;
            // The results page asks for the other words of this thing: it already has them.
            if (meaning.q) client.setQueryData(meaningKey(language, meaning.q), { ...meaning, kind: 'buy', wish: '' });
            setStatus('idle');
            return { kind: meaning.kind, ...criteriaOf(meaning) };
        } catch {
            if (id !== request.current) return null;
            setStatus('idle');
            return { kind: wishOf(text), ...parseIntent(text) };
        } finally {
            clearTimeout(timer);
        }
    }, [language, client, ask, cancel, forget]);

    /** null when it was cancelled or the photo could not be read (see `status`). */
    const look = useCallback(async (photo: File): Promise<Criteria | null> => {
        forget();
        const id = request.current;
        setStatus('reading');
        try {
            const image = (await readingCopy(await getFullDataUrl(await compressImage(photo, 1200, 0.8, 300)), 1100)).split(',')[1];
            const seen = await api.post<Criteria & { words?: string[] }>('/api/search-intent', { text: '', image, language }, { auth: 'required' });
            if (id !== request.current) return null;
            // It already said what sellers call it, so the results page need not ask again.
            if (seen.words?.length) client.setQueryData(meaningKey(language, seen.q), { kind: 'buy', q: seen.q, words: seen.words, near: [], wish: '' } satisfies Meaning);
            setStatus('idle');
            return { q: seen.q };
        } catch (error) {
            if (id !== request.current) return null;
            setStatus(error instanceof ApiError && error.status === 422 ? 'unclear' : 'failed');
            return null;
        }
    }, [language, client, forget]);

    return { status, prepare, understand, look, cancel };
};
