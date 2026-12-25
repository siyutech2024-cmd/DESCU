import { useLanguage, useLocale } from '@/i18n';
import { useCopy } from '@/i18n/useCopy';
import { useRegion } from '@/contexts/RegionContext';
import type { Words } from './chatWords';

/** What chatWords.ts needs of the page: language, dates and money. */
export const useWords = (): Words => {
    const c = useCopy();
    const { t, language } = useLanguage();
    const locale = useLocale();
    const { formatCurrency } = useRegion();
    return { c, t, language, locale, money: (n, currency) => formatCurrency(n, currency || 'MXN') };
};
