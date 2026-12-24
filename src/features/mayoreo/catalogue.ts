import type { Language } from '@/types';
import { measuresOf } from '../../../api/_lib/domain/wholesaleKinds';
import type { WholesaleProduct } from '../../../api/_lib/domain/wholesaleOrder';
import { commonOf, optionsOf } from '../../../api/_lib/domain/wholesaleShelf';

/** Measures that do not break over two lines. */
const kept = (s: string) => s.replace(/ × /g, '\u00a0×\u00a0').replace(/(\d) cm$/, '$1\u00a0cm');
/** The name in the reader's language. */
export const nameOf = (p: WholesaleProduct, language: Language): string => kept((language === 'zh' && p.title_zh) || p.title_es);

/** What all sizes or colours of a design have in common, "Unicornios"; for a product on its own its whole name. */
export const designName = (p: WholesaleProduct, language: Language, sizes: WholesaleProduct[] = [p]): string => {
    const parts = nameOf(p, language).split(' · ');
    if (parts.length === 3) return parts[1];
    return sizes.length > 1 ? kept(commonOf(sizes, language)) || nameOf(p, language) : nameOf(p, language);
};

/** What a button says for each of them: "18 × 23 × 10 cm", "azul marino", or the code where the names are the same. */
export const optionLabels = (sizes: WholesaleProduct[], language: Language): string[] => {
    const measures = sizes.map(p => measuresOf(p.title_es));
    return (measures.every(Boolean) && new Set(measures).size === sizes.length ? measures as string[] : optionsOf(sizes, language)).map(kept);
};
/** Do they differ in size, or in something else? */
export const inSizes = (sizes: WholesaleProduct[]): boolean => { const all = sizes.map(p => measuresOf(p.title_es)); return all.every(Boolean) && new Set(all).size === sizes.length; };

/** The measures in a name, "18 × 23 × 10 cm"; nothing when it has none. */
export const sizeLabel = (p: WholesaleProduct): string => { const size = measuresOf(p.title_es); return size ? kept(size) : ''; };
