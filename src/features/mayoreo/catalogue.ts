import type { Language } from '@/types';
import { measuresOf } from '../../../api/_lib/domain/wholesaleKinds';
import type { WholesaleProduct } from '../../../api/_lib/domain/wholesaleOrder';

/** The name in the reader's language, with measures that do not break over two lines. */
export const nameOf = (p: WholesaleProduct, language: Language): string =>
    ((language === 'zh' && p.title_zh) || p.title_es).replace(/ × /g, '\u00a0×\u00a0').replace(/(\d) cm$/, '$1\u00a0cm');

/** What all sizes of a design have in common, "Unicornios"; for anything else its whole name. */
export const designName = (p: WholesaleProduct, language: Language): string => {
    const parts = nameOf(p, language).split(' · ');
    return parts.length === 3 ? parts[1] : nameOf(p, language);
};

/** The size as a button says it: "18 × 23 × 10 cm", or the whole name when it has none. */
export const sizeLabel = (p: WholesaleProduct, language: Language): string => measuresOf(p.title_es) ?? nameOf(p, language);
