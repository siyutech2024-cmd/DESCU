import { useCallback, useLayoutEffect } from 'react';

/** Returns to where the list was after opening one of its items. Call the result before leaving. */
export const useScrollMemory = (key: string, ready: boolean) => {
    const id = `descu-scroll:${key}`;
    useLayoutEffect(() => {
        if (!ready) return;
        try {
            const y = Number(sessionStorage.getItem(id) || 0);
            sessionStorage.removeItem(id);
            if (y) window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
        } catch { /* storage blocked */ }
    }, [id, ready]);
    return useCallback(() => {
        try { sessionStorage.setItem(id, String(window.scrollY)); } catch { /* storage blocked */ }
    }, [id]);
};
