import type { Language } from '@/types';

const SPOKEN_KEY = 'descu.spoken.v1';
/** The language to listen in: Spanish, until this person chose another one while reading the page in this language. */
export const speechLanguage = (page: Language): Language => {
    try {
        const [read, spoken] = (localStorage.getItem(SPOKEN_KEY) ?? '').split(':');
        if (read === page && (spoken === 'es' || spoken === 'en' || spoken === 'zh')) return spoken;
    } catch {
        // Storage is blocked: Spanish again.
    }
    return 'es';
};
export const rememberSpeech = (page: Language, spoken: Language) => {
    try { localStorage.setItem(SPOKEN_KEY, `${page}:${spoken}`); } catch { /* asked again next time */ }
};
