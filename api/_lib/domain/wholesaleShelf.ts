import { ALL_CATEGORIES, categoryById, groupById } from './wholesaleGroups.js';
import type { WholesaleProduct } from './wholesaleOrder.js';

/**
 * Looking through hundreds of thousands of wholesale products: by category and group, motif, size, warehouse and words; one
 * card per design, one screen at a time. The database does the looking (services/wholesaleCatalogue.ts); here is what is
 * asked and answered.
 */
export interface Ask {
    /** A category or a group, as in /mayoreo/c/{slug}. */
    slug?: string;
    kind?: string;
    size?: string;
    depot?: string;
    q?: string;
    /** Cheapest first. */
    cheap?: boolean;
    page?: number;
}
export interface Choice { id: string; /** Cards behind it. */ designs: number; picture: string | null }
export interface Shelf {
    /** Where one is. A catalogue with a single category, or a category with a single group, starts inside it. */
    category: string | null;
    group: string | null;
    products: number;
    designs: number;
    page: number;
    pages: number;
    /** One card per design; its sizes or colours, what is in stock first, from the cheapest up. */
    cards: WholesaleProduct[][];
    /** Nothing has all the words; these have most of them. */
    near: boolean;
    /** After a search: how many cards are the thing with everything that was asked of it; the others only come close and follow after them. */
    exact?: number;
    /** What was looked for, without the words around it; for the numbers. */
    said?: string;
    /** Words that were put right: "mochlas" was read as "mochila". */
    right?: string;
    /** Price per piece at the smallest order, from and to, and the smallest order in pieces; with the first page only, like all below. */
    from?: number | null;
    to?: number | null;
    least?: number | null;
    /** The ways on. */
    categories?: Choice[];
    groups?: Choice[];
    kinds?: Choice[];
    sizes?: Choice[];
}
export interface Proposal { products: WholesaleProduct[]; /** As in ?lista=…, in the order they were picked. */ list: string; /** false: nothing is meant for this kind of shop, so it was made from everything. */ suited: boolean }

/** Goods of which no warehouse is known. */
export const NO_DEPOT = '-';
/** Cards on one page. */
export const CARDS = 24;
/** Where the motif is what one chooses by. */
export const BY_MOTIF = new Set(['regalos', 'fiesta', 'papeleria']);
/** The place of a group when goods are mixed: the first group of every category, then the second of every one, and so on. */
export const TURNS: readonly string[] = ALL_CATEGORIES.flatMap((c, i) => c.groups.map((g, j) => ({ id: g.id, at: j * 100 + i }))).sort((a, b) => a.at - b.at).map(g => g.id);

export const isSlug = (slug: string): boolean => !!groupById(slug) || !!categoryById(slug);

/** What each kind of shop lives on: a first order is made of these before anything else. */
export const FOCUS: Record<string, readonly string[]> = {
    abarrotes: ['dulces-y-botanas', 'bebidas', 'despensa', 'limpieza', 'cuadernos', 'plumas-y-colores', 'vasos-y-termos', 'cables-y-cargadores', 'cuidado-personal', 'para-el-cabello', 'platos-y-vasos-de-fiesta', 'contactos'],
    papeleria: ['cuadernos', 'plumas-y-colores', 'utiles', 'manualidades', 'bolsas-de-regalo', 'papel-y-monos', 'globos', 'cajas-de-regalo', 'didacticos', 'tarjetas', 'mochilas', 'llaveros'],
    regalos: ['bolsas-de-regalo', 'peluches', 'cajas-de-regalo', 'vasos-y-termos', 'llaveros', 'decoracion', 'papel-y-monos', 'collares-y-pulseras', 'aromas', 'figuras', 'globos', 'tarjetas'],
    fiestas: ['globos', 'velas-de-pastel', 'platos-y-vasos-de-fiesta', 'decoracion-de-fiesta', 'bolsitas', 'bolsas-de-regalo', 'papel-y-monos', 'manteles-y-tapetes', 'dulces-y-botanas', 'cajas-de-regalo', 'antiestres'],
    jugueteria: ['carritos', 'munecas', 'peluches', 'didacticos', 'antiestres', 'figuras', 'aire-libre', 'juguetes-otros', 'manualidades', 'globos', 'mochilas', 'llaveros'],
    belleza: ['maquillaje', 'unas', 'brochas-y-espejos', 'para-el-cabello', 'cuidado-de-la-piel', 'cabello', 'perfumes', 'aretes', 'collares-y-pulseras', 'cuidado-personal'],
    ropa: ['prendas', 'calcetines', 'gorras', 'calzado', 'cinturones', 'bolsas-de-mano', 'carteras', 'lentes', 'aretes', 'collares-y-pulseras', 'para-el-cabello', 'mochilas'],
    hogar: ['cocina', 'vasos-y-termos', 'platos-y-vajilla', 'organizadores', 'limpieza', 'bano', 'decoracion', 'toallas', 'manteles-y-tapetes', 'cojines', 'ropa-de-cama', 'cortinas'],
    celulares: ['cables-y-cargadores', 'audifonos-y-bocinas', 'soportes-y-fundas', 'computo', 'luces', 'relojes', 'contactos', 'aparatos'],
    mascotas: ['correas-y-collares', 'platos-para-mascotas', 'juguetes-para-mascotas', 'camas-y-ropa-para-mascotas', 'aseo-de-mascotas', 'mascotas-otros'],
    ferreteria: ['herramientas', 'contactos', 'luces', 'pinturas', 'auto', 'jardin-y-pesca', 'senalamientos', 'cables-y-cargadores', 'limpieza', 'organizadores'],
    mercado: ['para-el-cabello', 'aretes', 'calcetines', 'vasos-y-termos', 'limpieza', 'cables-y-cargadores', 'maquillaje', 'llaveros', 'prendas', 'cocina', 'bolsas-de-mano', 'antiestres'],
};

/** Products that follow each other, by design: `first` says which belong together. */
export const byDesign = <T extends { code: string; first: number | null }>(pieces: T[]): T[][] => {
    const all = new Map<string, T[]>();
    for (const p of pieces) { const key = p.first === null ? p.code : `#${p.first}`, list = all.get(key); if (list) list.push(p); else all.set(key, [p]); }
    return [...all.values()];
};

/** How many words all these names begin and end with. */
const shared = (cut: string[][]): { head: number; tail: number } => {
    const shortest = Math.min(...cut.map(w => w.length));
    let head = 0, tail = 0;
    while (head < shortest && cut.every(w => w[head] === cut[0][head])) head++;
    while (tail < shortest - head && cut.every(w => w[w.length - 1 - tail] === cut[0][cut[0].length - 1 - tail])) tail++;
    return { head, tail };
};
const namesOf = (products: { title_es: string; title_zh?: string | null }[], lang: string) => products.map(p => (lang === 'zh' && p.title_zh) || p.title_es);
const cutUp = (name: string): string[] => name.split(/\s+(?:·\s+)?/).filter(Boolean);
/** What the names of a design have in common: "Globo látex 25 pzas" of "Globo látex color rojo 25 pzas" and the other colours. */
export const commonOf = (products: { title_es: string; title_zh?: string | null }[], lang: 'es' | 'en' | 'zh' = 'es'): string => {
    const cut = namesOf(products, lang).map(cutUp), { head, tail } = shared(cut), all = cut[0];
    return [...all.slice(0, head), ...all.slice(all.length - tail)].join(' ').replace(/ colou?r(?:es)?(?= |$)/i, '').replace(/[·,\s]+$/, '');
};

/** What tells the sizes or colours of a design apart, said briefly: "azul marino", "18 × 23 × 10 cm"; the code where the names are the same. */
export const optionsOf = (products: { code: string; title_es: string; title_zh?: string | null }[], lang: 'es' | 'en' | 'zh' = 'es'): string[] => {
    const names = namesOf(products, lang), cut = names.map(cutUp);
    if (names.length < 2) return names;
    const { head, tail } = shared(cut);
    // "18 × 23 × 10 cm" is said whole, not "23 × 10".
    const whole = (w: string[], from: number, to: number): [number, number] => {
        const part = (i: number) => i >= 0 && i < w.length && /^(?:[×x*]|[\d.,/]+(?:cm|mm|m|ml|l|g|kg|oz)?|cm|mm|m|ml|l|g|kg|oz|pzas?|piezas)$/i.test(w[i]);
        while (from < to && part(from) && part(from - 1)) from--;
        while (from < to && part(to - 1) && part(to)) to++;
        return [from, to];
    };
    const said = cut.map((w, i) => { const [from, to] = whole(w, head, w.length - tail); return w.slice(from, to).join(' ').replace(/^color(?:es)? /i, '').replace(/^[·,\s]+|[·,\s]+$/g, '') || products[i].code; });
    return new Set(said).size === said.length ? said : said.map((s, i) => (said.indexOf(s) === said.lastIndexOf(s) ? s : products[i].code));
};
