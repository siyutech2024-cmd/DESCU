import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api/client';
import { useLanguage } from '@/i18n';
import { compressImage, fileToBase64 } from '@/services/utils';
import { parseIntent, type Criteria } from './intent';

export type IntentStatus = 'idle' | 'thinking' | 'reading' | 'unclear' | 'failed';

/**
 * Turns what somebody typed or photographed into search criteria. Plain words are read on the
 * device; longer sentences and photos go to the AI (signed-in people only, it costs money). The
 * numbers the device read itself always win over the AI's.
 */
export const useSearchIntent = (signedIn: boolean) => {
    const { language } = useLanguage();
    const [status, setStatus] = useState<IntentStatus>('idle');
    const request = useRef(0);
    useEffect(() => () => { request.current++; }, []);

    /** Forget whatever is in flight. */
    const cancel = useCallback(() => { request.current++; setStatus('idle'); }, []);

    /** null when it was cancelled or the photo could not be read (see `status`). */
    const understand = useCallback(async (text: string, photo?: File): Promise<Criteria | null> => {
        const id = ++request.current;
        const read = parseIntent(text);
        const needsAi = signedIn && (!!photo || text.trim().split(/\s+/).length >= 4 || text.length > 12);
        if (!needsAi) { setStatus('idle'); return read; }

        setStatus(photo ? 'reading' : 'thinking');
        try {
            const image = photo ? await fileToBase64(await compressImage(photo, 800, 0.74, 150)) : undefined;
            const ai = await api.post<Criteria>('/api/search-intent', { text, image, language }, { auth: 'required' });
            if (id !== request.current) return null;
            setStatus('idle');
            return { ...ai, max_price: read.max_price ?? ai.max_price, radius_km: read.radius_km ?? ai.radius_km, delivery: read.delivery ?? ai.delivery };
        } catch (error) {
            if (id !== request.current) return null;
            if (photo) {
                setStatus(error instanceof ApiError && error.status === 422 ? 'unclear' : 'failed');
                return null;
            }
            // Without the AI the words themselves still make a search.
            setStatus('idle');
            return read;
        }
    }, [language, signedIn]);

    return { status, understand, cancel };
};
