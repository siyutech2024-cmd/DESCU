import type { StoredWholesale } from './wholesale.js';
import { ALL_CATEGORIES, categoryById } from './wholesaleGroups.js';

/** The back office's view of the whole wholesale stock: narrowed and counted by the database, fifty at a time. */
export const SHOWS = ['all', 'active', 'hidden', 'out', 'doubt'] as const;
export interface StockAsk {
    /** `doubt`: somebody has to decide before customers see it. */
    show?: (typeof SHOWS)[number];
    /** A category or a group. */
    slug?: string;
    depot?: string;
    q?: string;
}
/** A row with where it really belongs, also when nobody chose its group by hand. */
export interface StockItem extends StoredWholesale { category: string; group: string }
export interface Count { id: string; count: number }

/** As the database counts: every filter within the others, so a number on a button is what pressing it shows. */
export interface StockFound {
    total: number; unsorted: number; found: number; shows: Record<(typeof SHOWS)[number], number>; groups: Record<string, number>; depots: Count[]; products: StockItem[];
}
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
export const arranged = ({ groups, depots, ...found }: StockFound): Stock => ({
    ...found,
    categories: ALL_CATEGORIES.map(c => {
        const own = c.groups.map(g => ({ id: g.id, count: groups[g.id] ?? 0 })).filter(g => g.count > 0);
        return { id: c.id, count: own.reduce((n, g) => n + g.count, 0), groups: own };
    }).filter(c => c.count > 0),
    depots: [...depots].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })),
});
export const NO_STOCK: Stock = { total: 0, found: 0, products: [], shows: { all: 0, active: 0, hidden: 0, out: 0, doubt: 0 }, categories: [], depots: [], unsorted: 0 };

export const slugName = (slug: string): string => categoryById(slug)?.name.zh ?? ALL_CATEGORIES.flatMap(c => c.groups).find(g => g.id === slug)?.name.zh ?? slug;
