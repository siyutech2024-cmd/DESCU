import { useSyncExternalStore } from 'react';
import { MAX_LIST, readList, writeList, type ListItem } from '../../../api/_lib/domain/wholesaleOrder';
import { isShop, type ShopType } from './shops';

/**
 * The list a shop is putting together. It lives on the device, so looking at a product, closing the page or coming back
 * tomorrow does not lose it, and every page of Mayoreo shows the same one.
 */
export interface Kept { items: ListItem[]; shop: ShopType | null; /** Proposed for a shop and a budget, and not touched since. */ proposed: boolean }
export interface ListState extends Kept {
    /** Typed by hand; null while nobody said. */
    city: string | null;
    budget: number;
    /** The list this one took the place of: nothing somebody made is lost with one tap. */
    before: Kept | null;
}

export const BUDGETS = [2000, 5000, 10000, 20000];
export const FIRST_SHOP: ShopType = 'papeleria';
const KEY = 'descu.mayoreo.v1';
const EMPTY: ListState = { items: [], shop: null, proposed: false, city: null, budget: BUDGETS[1], before: null };

interface Stored { lista?: unknown; tienda?: unknown; propuesta?: unknown; ciudad?: unknown; monto?: unknown; antes?: Stored }
const kept = (s: Stored | null | undefined): Kept => ({ items: readList(s?.lista), shop: typeof s?.tienda === 'string' && isShop(s.tienda) ? s.tienda : null, proposed: s?.propuesta === true });
const load = (): ListState => {
    try {
        const s = JSON.parse(localStorage.getItem(KEY) || 'null') as Stored | null;
        if (!s || typeof s !== 'object') return EMPTY;
        const before = s.antes ? kept(s.antes) : null, budget = Number(s.monto);
        return { ...kept(s), city: typeof s.ciudad === 'string' ? s.ciudad : null, budget: budget >= 100 && budget <= 1e7 ? budget : EMPTY.budget, before: before && before.items.length > 0 ? before : null };
    } catch {
        return EMPTY;
    }
};
const write = (k: Kept): Stored => ({ lista: writeList(k.items), ...(k.shop ? { tienda: k.shop } : {}), ...(k.proposed ? { propuesta: true } : {}) });
const save = (s: ListState) => {
    try {
        localStorage.setItem(KEY, JSON.stringify({ ...write(s), monto: s.budget, ...(s.city !== null ? { ciudad: s.city } : {}), ...(s.before ? { antes: write(s.before) } : {}) }));
    } catch {
        // Then it lasts as long as the page.
    }
};

let state: ListState | null = null;
const listeners = new Set<() => void>();
export const list = (): ListState => (state ??= load());
export const change = (next: Partial<ListState>): void => {
    state = { ...list(), ...next };
    save(state);
    listeners.forEach(tell => tell());
};
// The same list in another tab.
if (typeof window !== 'undefined') window.addEventListener('storage', e => { if (e.key === KEY) { state = load(); listeners.forEach(tell => tell()); } });

const subscribe = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
export const useList = (): ListState => useSyncExternalStore(subscribe, list);

const asKept = ({ items, shop, proposed }: ListState): Kept => ({ items, shop, proposed });
/** Another list takes the place of this one, which can be brought back. An empty one is not worth keeping. */
export const replaceList = (next: Partial<ListState>): void => {
    const now = list();
    change({ proposed: false, before: now.items.length > 0 ? asKept(now) : now.before, ...next });
};
export const bringBack = (): void => {
    const { before } = list();
    if (before) change({ ...before, before: null });
};

/** Pieces of one product: added at the end, changed where it is, or taken off with 0. false: the list is full. */
export const putPieces = (code: string, pieces: number): boolean => {
    const { items } = list();
    const at = items.findIndex(i => i.code === code);
    if (at < 0 && pieces > 0 && items.length >= MAX_LIST) return false;
    change({
        proposed: false,
        items: pieces <= 0 ? items.filter(i => i.code !== code) : at < 0 ? [...items, { code, pieces }] : items.map(i => (i.code === code ? { code, pieces } : i)),
    });
    return true;
};
/** Back where it was. */
export const putAt = (item: ListItem, at: number): void => {
    const items = list().items.filter(i => i.code !== item.code);
    change({ items: [...items.slice(0, at), item, ...items.slice(at)] });
};
