import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api/client';
import { useLanguage } from '@/i18n';
import { compressImage, fileToBase64 } from '@/services/utils';
import { isPlainThing, parseIntent, readAlone, wishOf, type Criteria, type Wish } from './intent';
import { fetchMeaning, meaningKey, type Meaning } from './understanding';

export type IntentStatus = 'idle' | 'thinking' | 'reading' | 'unclear' | 'failed';
export type Understood = Criteria & { kind: Wish };

const criteriaOf = ({ q, wish, min_price, max_price, radius_km, delivery, sort }: Criteria): Criteria => ({
    q, ...(wish ? { wish } : {}), ...(min_price ? { min_price } : {}), ...(max_price ? { max_price } : {}),
    ...(radius_km ? { radius_km } : {}), ...(delivery ? { delivery } : {}), ...(sort ? { sort } : {}),
});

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
    const abort = useRef<AbortController | null>(null);
    const forget = useCallback(() => { request.current++; abort.current?.abort(); abort.current = null; }, []);
    useEffect(() => forget, [forget]);

    /** Forget whatever is in flight. */
    const cancel = useCallback(() => { forget(); setStatus('idle'); }, [forget]);

    /** null when it was cancelled. `heard` are other readings of the same speech. */
    const understand = useCallback(async (text: string, heard: string[] = []): Promise<Understood | null> => {
        const read = (): Understood => ({ kind: wishOf(text), ...parseIntent(text) });
        if (isPlainThing(text)) { cancel(); return { kind: 'buy', q: text.trim() }; }
        const alone = wishOf(text) === 'buy' ? readAlone(text) : null;
        if (alone) { cancel(); return { kind: 'buy', ...alone }; }

        forget();
        const id = request.current;
        const control = new AbortController();
        abort.current = control;
        const timer = setTimeout(() => control.abort(), 8000);
        setStatus('thinking');
        try {
            const meaning: Meaning = await fetchMeaning(text, language, heard, control.signal);
            if (id !== request.current) return null;
            // The results page asks for the other words of this thing: it already has them.
            if (meaning.q) client.setQueryData(meaningKey(language, meaning.q), { ...meaning, kind: 'buy', wish: '' });
            setStatus('idle');
            return { kind: meaning.kind, ...criteriaOf(meaning) };
        } catch {
            if (id !== request.current) return null;
            setStatus('idle');
            return read();
        } finally {
            clearTimeout(timer);
        }
    }, [language, client, cancel, forget]);

    /** null when it was cancelled or the photo could not be read (see `status`). */
    const look = useCallback(async (photo: File): Promise<Criteria | null> => {
        forget();
        const id = request.current;
        setStatus('reading');
        try {
            const image = await fileToBase64(await compressImage(photo, 800, 0.74, 150));
            const seen = await api.post<Criteria>('/api/search-intent', { text: '', image, language }, { auth: 'required' });
            if (id !== request.current) return null;
            setStatus('idle');
            return { q: seen.q };
        } catch (error) {
            if (id !== request.current) return null;
            setStatus(error instanceof ApiError && error.status === 422 ? 'unclear' : 'failed');
            return null;
        }
    }, [language, forget]);

    return { status, understand, look, cancel };
};
