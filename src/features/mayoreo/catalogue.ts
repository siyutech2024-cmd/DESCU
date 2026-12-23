import type { Language } from '@/types';
import { KINDS, SIZES, designOf, kindsOf, measuresOf, sizeOf, type Kind } from '../../../api/_lib/domain/wholesaleKinds';
import type { WholesaleProduct } from '../../../api/_lib/domain/wholesaleOrder';

export { designOf, measuresOf, sizeOf } from '../../../api/_lib/domain/wholesaleKinds';

/** Looking through hundreds of wholesale products: by words, by motif, by size, one card per design. */
export interface Narrowing { text: string; category: string; kind: string; size: string; /** Only what leaves from this warehouse. */ depot: string }
export const EVERYTHING: Narrowing = { text: '', category: 'all', kind: 'all', size: 'all', depot: 'all' };

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** "flores" finds "flor", "medianas" finds "mediana". */
const stem = (w: string) => (w.length > 4 ? w.replace(/es$|s$/, '') : w);

/** The name in the reader's language, with measures that do not break over two lines. */
export const nameOf = (p: WholesaleProduct, language: Language): string =>
    ((language === 'zh' && p.title_zh) || p.title_es).replace(/ × /g, '\u00a0×\u00a0').replace(/(\d) cm$/, '$1\u00a0cm');

/** What all sizes of a design have in common, "Unicornios"; for anything else its whole name. */
export const designName = (p: WholesaleProduct, language: Language): string => {
    const parts = nameOf(p, language).split(' · ');
    return parts.length === 3 ? parts[1] : nameOf(p, language);
};

export const narrow = (products: WholesaleProduct[], by: Narrowing): WholesaleProduct[] => {
    const words = fold(by.text).split(/[^\p{L}\p{N}.-]+/u).filter(Boolean).map(stem);
    return products.filter(p =>
        (by.category === 'all' || p.category === by.category)
        && (by.depot === 'all' || (p.depot ?? '') === by.depot)
        && (by.kind === 'all' || kindsOf(p.title_es).includes(by.kind))
        && (by.size === 'all' || sizeOf(p.title_es) === by.size)
        && (words.length === 0 || (text => words.every(w => text.includes(w)))(fold(`${p.title_es} ${p.title_zh ?? ''} ${p.code}`))));
};

/** The same design in several sizes is one card; `products` keeps the order of the catalogue, sizes go up in price. */
export interface Design { key: string; products: WholesaleProduct[] }
const entry = (p: WholesaleProduct) => p.tiers[0]?.price ?? 0;
export const designs = (products: WholesaleProduct[]): Design[] => {
    const all = new Map<string, WholesaleProduct[]>();
    for (const p of products) {
        const design = designOf(p.title_es);
        const key = design ? `${p.category}:${design}` : p.id;
        const list = all.get(key);
        if (list) list.push(p); else all.set(key, [p]);
    }
    return [...all].map(([key, list]) => ({ key, products: [...list].sort((a, b) => Number(b.in_stock) - Number(a.in_stock) || entry(a) - entry(b)) }));
};

/** The design in every size it comes in, smallest first; just the product when it has no others. */
export const sizesOf = (products: WholesaleProduct[], p: WholesaleProduct): WholesaleProduct[] => {
    const design = designOf(p.title_es);
    return design ? products.filter(x => x.category === p.category && designOf(x.title_es) === design).sort((a, b) => entry(a) - entry(b)) : [p];
};

export interface Choice { id: string; name: string; count: number; /** A design to show on its button. */ picture: string | null }
const MIN_DESIGNS = 3;
const counted = (products: WholesaleProduct[], list: readonly Kind[], has: (p: WholesaleProduct, id: string) => boolean, language: Language): Choice[] =>
    list.map(k => {
        const found = products.filter(p => has(p, k.id));
        // Something of which it is the main thing, not a birthday bag that happens to have a bow.
        const face = found.find(p => p.images[0] && kindsOf(p.title_es)[0] === k.id) ?? found.find(p => p.images[0]);
        return { id: k.id, name: k.name[language], count: designs(found).length, picture: face?.images[0] ?? null };
    }).filter(k => k.count >= MIN_DESIGNS);

/** Motifs and sizes worth offering: at least three designs have them. */
export const kindChoices = (products: WholesaleProduct[], language: Language) => counted(products, KINDS, (p, id) => kindsOf(p.title_es).includes(id), language);
export const sizeChoices = (products: WholesaleProduct[], language: Language) => counted(products, SIZES, (p, id) => sizeOf(p.title_es) === id, language);

/** The size as a button says it: "18 × 23 × 10 cm", or the whole name when it has none. */
export const sizeLabel = (p: WholesaleProduct, language: Language): string => measuresOf(p.title_es) ?? nameOf(p, language);
