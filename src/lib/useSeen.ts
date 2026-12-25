import { useCallback, useEffect, useRef } from 'react';
import type { Side } from '../../api/_lib/schemas/events';
import { about, watch, type Found } from './events';

/** A `ref` for a card: counts it as seen once half of it was in sight for a moment. */
export const useSeen = <T extends Element>(side: Side, item: string, from: Found | undefined) => {
    const stop = useRef<(() => void) | null>(null);
    const { surface, q, grp, pos } = from ?? {};
    return useCallback((el: T | null) => {
        stop.current?.();
        stop.current = el && surface ? watch(el, { side, item, from: { surface, q, grp, pos } }) : null;
    }, [side, item, surface, q, grp, pos]);
};

/** While a product is open: that it was looked at, and for how long. */
export const useLookedAt = (side: Side, item: string | null | undefined, from?: string) => {
    useEffect(() => {
        if (!item) return;
        about('view', side, item, from ? { extra: { as: from } } : {});
        const at = Date.now();
        return () => { const n = Math.round((Date.now() - at) / 1000); if (n > 1) about('dwell', side, item, { n: Math.min(n, 1800) }); };
    }, [side, item, from]);
};
