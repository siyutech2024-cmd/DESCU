import type { Language } from '@/types';

interface Titled { title?: string | null; title_es?: string | null; title_en?: string | null; title_zh?: string | null }

/** Name of a listing in the reader's language; what the seller wrote until it is translated. */
export const localTitle = (p: Titled | null | undefined, language: Language): string =>
    p?.[`title_${language}`]?.trim() || p?.title?.trim() || '';
