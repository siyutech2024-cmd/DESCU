import { useSyncExternalStore } from 'react';
import { api } from '@/lib/api/client';
import type { WholesaleProduct } from './order';

/**
 * Products this visit has seen, by code. The catalogue has thousands and stays on the server; the list on the phone
 * only needs its own. `null`: asked for, and not on sale any more.
 */
const seen = new Map<string, WholesaleProduct | null>();
let version = 0;
const listeners = new Set<() => void>();

export const remember = (products: WholesaleProduct[], /** What was asked for: the rest of it is gone. */ asked: string[] = []): void => {
    const found = new Set(products.map(p => p.code));
    let changed = false;
    for (const p of products) if (seen.get(p.code) !== p) { seen.set(p.code, p); changed = true; }
    for (const code of asked) if (!found.has(code) && seen.get(code) !== null) { seen.set(code, null); changed = true; }
    if (!changed) return;
    version++;
    listeners.forEach(tell => tell());
};
export const goodsOf = (code: string): WholesaleProduct | null | undefined => seen.get(code);

const subscribe = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
/** Draws again whenever another product is known. */
export const useGoods = (): number => useSyncExternalStore(subscribe, () => version);

const read = async (codes: string[]): Promise<void> => {
    const { products } = await api.get<{ products: WholesaleProduct[] }>('/api/mayoreo/products', { params: { codes: codes.join(',') } });
    remember(products, codes);
};
const asking = new Set<string>();
/** Products not known yet. Rejects when they could not be read. */
export const findGoods = async (codes: string[]): Promise<void> => {
    const open = codes.filter(c => !seen.has(c) && !asking.has(c));
    if (open.length === 0) return;
    open.forEach(c => asking.add(c));
    try { await read(open); } finally { open.forEach(c => asking.delete(c)); }
};
let refreshed = 0;
/** Prices and stock of these as they are now, once a minute at most. When that fails, what was known stays. */
export const refreshGoods = async (codes: string[]): Promise<void> => {
    if (codes.length === 0 || Date.now() - refreshed < 60_000) return;
    refreshed = Date.now();
    try { await read(codes); } catch { refreshed = 0; }
};
