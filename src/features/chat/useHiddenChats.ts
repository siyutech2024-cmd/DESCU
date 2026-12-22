import { useCallback, useSyncExternalStore } from 'react';

/** Conversations the person put out of sight, on this device only. */
const KEY = 'descu_hidden_chats';
const listeners = new Set<() => void>();
let cache: { raw: string | null; ids: Set<string> } = { raw: null, ids: new Set() };

const read = (): Set<string> => {
    let raw: string | null = null;
    try { raw = localStorage.getItem(KEY); } catch { /* storage blocked */ }
    if (raw !== cache.raw) {
        let ids: unknown = [];
        try { ids = JSON.parse(raw ?? '[]'); } catch { /* not ours */ }
        cache = { raw, ids: new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : []) };
    }
    return cache.ids;
};
const write = (ids: Set<string>) => {
    try { if (ids.size) localStorage.setItem(KEY, JSON.stringify([...ids])); else localStorage.removeItem(KEY); } catch { /* storage blocked */ }
    listeners.forEach(l => l());
};
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const useHiddenChats = () => {
    const hidden = useSyncExternalStore(subscribe, read, read);
    const hide = useCallback((id: string) => write(new Set([...read(), id])), []);
    const showAll = useCallback(() => write(new Set()), []);
    return { hidden, hide, showAll };
};
