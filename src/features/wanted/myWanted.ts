import { useSyncExternalStore } from 'react';
import { api } from '@/lib/api/client';

/**
 * Requests made on this device without an account. The browser keeps a key for each, so the same person can take it down again;
 * after signing in they are still found here.
 */
export interface MyWanted { id: string; secret: string; q: string; max: number | null; city: string | null; page: string | null; at: number }
const KEY = 'descu.wanted.v1', DAYS = 60;
let cache: MyWanted[] | null = null;
const listeners = new Set<() => void>();
const read = (): MyWanted[] => {
    if (cache) return cache;
    try { const all = JSON.parse(localStorage.getItem(KEY) || '[]'); cache = Array.isArray(all) ? all.filter((w: MyWanted) => w?.id && w.secret && Date.now() - w.at < DAYS * 86_400_000) : []; } catch { cache = []; }
    return cache!;
};
const write = (all: MyWanted[]) => { cache = all.slice(0, 20); try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* then only for this visit */ } listeners.forEach(tell => tell()); };
export const keepWanted = (w: MyWanted) => write([w, ...read().filter(x => x.id !== w.id)]);
export const useMyWanted = (): MyWanted[] => useSyncExternalStore(tell => { listeners.add(tell); return () => { listeners.delete(tell); }; }, read);
/** Found, or not wanted any more. */
export const closeWanted = async (w: MyWanted): Promise<void> => {
    try { await api.post(`/api/busco/${w.id}/close`, { secret: w.secret }); } catch (err) { if ((err as { status?: number }).status !== 404) throw err; }
    write(read().filter(x => x.id !== w.id));
};
