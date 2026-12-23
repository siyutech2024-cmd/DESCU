import { ALL_CATEGORIES, categoryById, groupOf } from './wholesaleGroups.js';
import { depotOf, type StoredWholesale } from './wholesale.js';

/** The back office's view of the whole wholesale stock: narrowed and counted on the server, fifty at a time. */
export const SHOWS = ['all', 'active', 'hidden', 'out'] as const;
export interface StockAsk {
    show?: (typeof SHOWS)[number];
    /** A category or a group. */
    slug?: string;
    depot?: string;
    q?: string;
}
/** A row with where it really belongs, also when nobody chose its group or warehouse by hand. */
export interface StockItem extends Omit<StoredWholesale, 'depot'> { category: string; group: string; depot: string | null }

interface Place { group: string; category: string; depot: string | null; text: string }
const read = new WeakMap<StoredWholesale, Place>();
const placeOf = (r: StoredWholesale): Place => {
    let p = read.get(r);
    if (!p) {
        const group = groupOf(r);
        p = { group: group.id, category: group.category, depot: depotOf(r), text: `${r.title_zh} ${r.title_es} ${r.code} ${r.note_zh ?? ''} ${r.ref ?? ''}`.toLowerCase() };
        read.set(r, p);
    }
    return p;
};
export const itemOf = (r: StoredWholesale): StockItem => ({ ...r, category: placeOf(r).category, group: placeOf(r).group, depot: placeOf(r).depot });

const HAS: Record<(typeof SHOWS)[number], (r: StoredWholesale) => boolean> = {
    all: () => true, active: r => r.status === 'active', hidden: r => r.status === 'hidden', out: r => !r.in_stock,
};
const inSlug = (r: StoredWholesale, slug: string) => placeOf(r).group === slug || placeOf(r).category === slug;
const says = (r: StoredWholesale, words: string[]) => words.every(w => placeOf(r).text.includes(w));

/** Exactly the products the filters show: also what a change "for all of these" applies to. */
export const pick = (rows: StoredWholesale[], ask: StockAsk): StoredWholesale[] => {
    const words = (ask.q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter(r => HAS[ask.show ?? 'all'](r) && (!ask.slug || inSlug(r, ask.slug)) && (ask.depot === undefined || (placeOf(r).depot ?? '') === ask.depot) && says(r, words));
};

export interface Count { id: string; count: number }
const counted = (rows: StoredWholesale[], of: (r: StoredWholesale) => string): Map<string, number> => {
    const all = new Map<string, number>();
    for (const r of rows) all.set(of(r), (all.get(of(r)) ?? 0) + 1);
    return all;
};

export const STOCK_PAGE = 50;
export interface Stock {
    total: number;
    /** How many the filters show. */
    found: number;
    products: StockItem[];
    shows: Record<(typeof SHOWS)[number], number>;
    categories: (Count & { groups: Count[] })[];
    depots: Count[];
    /** Products of which neither a person nor their name says what they are. */
    unsorted: number;
}
export const stock = (rows: StoredWholesale[], ask: StockAsk & { page?: number }): Stock => {
    const { page = 1, ...by } = ask;
    // Every filter counts within the others, so a number on a button is what pressing it shows.
    const withoutShow = pick(rows, { ...by, show: 'all' });
    const withoutSlug = pick(rows, { ...by, slug: undefined });
    const withoutDepot = pick(rows, { ...by, depot: undefined });
    const found = pick(rows, by);
    const groups = counted(withoutSlug, r => placeOf(r).group);
    const depots = counted(withoutDepot, r => placeOf(r).depot ?? '');
    return {
        total: rows.length, found: found.length,
        products: found.slice((page - 1) * STOCK_PAGE, page * STOCK_PAGE).map(itemOf),
        shows: Object.fromEntries(SHOWS.map(s => [s, withoutShow.filter(HAS[s]).length])) as Stock['shows'],
        categories: ALL_CATEGORIES.map(c => {
            const own = c.groups.map(g => ({ id: g.id, count: groups.get(g.id) ?? 0 })).filter(g => g.count > 0);
            return { id: c.id, count: own.reduce((n, g) => n + g.count, 0), groups: own };
        }).filter(c => c.count > 0),
        depots: [...depots].map(([id, count]) => ({ id, count })).sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })),
        unsorted: unsorted(rows).length,
    };
};

/** Which references of a supplier's file are in the catalogue already: by their own column, or by the internal note. */
export const knownRefs = (rows: StoredWholesale[], refs: string[]): Map<string, StoredWholesale> => {
    const wanted = new Set(refs), found = new Map<string, StoredWholesale>();
    for (const r of rows) for (const word of [r.ref ?? '', ...(r.note_zh ?? '').split(/[\s|]+/)]) if (wanted.has(word) && !found.has(word)) found.set(word, r);
    return found;
};

/** Products whose group nobody chose and whose name says nothing the rules know. */
export const unsorted = (rows: StoredWholesale[]): StoredWholesale[] => rows.filter(r => !r.grp && placeOf(r).group === 'otros');
export const slugName = (slug: string): string => categoryById(slug)?.name.zh ?? ALL_CATEGORIES.flatMap(c => c.groups).find(g => g.id === slug)?.name.zh ?? slug;
