import type { Language } from '@/types';

const SPOKEN_KEY = 'descu.spoken.v1';
/**
 * The language to listen in: the one this person last spoke while reading the page in this language;
 * Chinese in a Chinese browser, whatever the page is set to; otherwise the page's own.
 */
export const speechLanguage = (page: Language): Language => {
    try {
        const [read, spoken] = (localStorage.getItem(SPOKEN_KEY) ?? '').split(':');
        if (read === page && (spoken === 'es' || spoken === 'en' || spoken === 'zh')) return spoken;
    } catch {
        // Storage is blocked: guess again.
    }
    return typeof navigator !== 'undefined' && /^zh/i.test(navigator.language ?? '') ? 'zh' : page;
};
export const rememberSpeech = (page: Language, spoken: Language) => {
    try { localStorage.setItem(SPOKEN_KEY, `${page}:${spoken}`); } catch { /* asked again next time */ }
};
