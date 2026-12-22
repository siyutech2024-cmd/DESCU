import type { Language } from '@/types';
import { localeFor } from '@/i18n/locale';

const OURS: Record<string, Record<Language, string>> = {
    EU: { es: 'Europa', en: 'Europe', zh: '欧洲' },
    Global: { es: 'cualquier país', en: 'any country', zh: '全球' },
};

/** Name of a market in the reader's language ("México", "Mexico", "墨西哥"). */
export const regionName = (region: string, language: Language): string => {
    if (OURS[region]) return OURS[region][language];
    try { return new Intl.DisplayNames([localeFor(language)], { type: 'region' }).of(region) ?? region; } catch { return region; }
};
