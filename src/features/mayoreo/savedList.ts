import { MAX_ITEMS, readList, writeList, type ListItem } from '../../../api/_lib/domain/wholesaleOrder';

/** The list a shop is working on, kept on this device so that looking at a product or coming back tomorrow does not lose it. */
const KEY = 'descu.mayoreo.v1';

export const savedList = (): { items: ListItem[]; shop: string | null } => {
    try {
        const stored = JSON.parse(localStorage.getItem(KEY) || 'null');
        return { items: readList(stored?.lista), shop: typeof stored?.tienda === 'string' ? stored.tienda : null };
    } catch {
        return { items: [], shop: null };
    }
};

export const saveList = (lista: string, shop?: string | null) => {
    try {
        if (lista) localStorage.setItem(KEY, JSON.stringify({ lista, ...(shop ? { tienda: shop } : {}) }));
        else localStorage.removeItem(KEY);
    } catch {
        // The address still carries the list.
    }
};

/** Puts one product into the list, or changes its quantity, and returns the address part of the new list. */
export const addToSavedList = (code: string, pieces: number): string => {
    const { items, shop } = savedList();
    const next = [...items.filter(i => i.code !== code), { code, pieces }].slice(-MAX_ITEMS);
    const lista = writeList(next);
    saveList(lista, shop);
    return lista;
};
