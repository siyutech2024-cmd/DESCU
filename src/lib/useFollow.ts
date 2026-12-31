import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

const HANDS = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const;
/**
 * Keeps the last word of a conversation in sight: when something is said (`many` counts it), and while photos, cards and the field
 * below grow. Whoever has scrolled up to read stays there. `all` is what stands inside `scroller`.
 */
export const useFollow = (scroller: React.RefObject<HTMLElement>, all: React.RefObject<HTMLElement>, many: number): void => {
    const follows = useRef(true);
    const down = useCallback(() => { const s = scroller.current; if (s) s.scrollTop = s.scrollHeight; }, [scroller]);
    useLayoutEffect(() => { follows.current = true; down(); }, [many, down]);
    // Looked for again with each message: the first one may bring the whole conversation onto the page.
    const there = many > 0;
    useEffect(() => {
        const s = scroller.current;
        if (!s || !all.current || typeof ResizeObserver === 'undefined') return;
        // Only a hand takes it away from the end: a photo that arrives in the same moment as our own scrolling looks just like one.
        let was = s.scrollTop, hand = 0;
        const touched = () => { hand = Date.now(); };
        const moved = () => {
            if (s.scrollHeight - s.scrollTop - s.clientHeight < 60) follows.current = true;
            else if (s.scrollTop < was && Date.now() - hand < 1000) follows.current = false;
            was = s.scrollTop;
        };
        const grown = new ResizeObserver(() => { if (follows.current) down(); });
        grown.observe(all.current);
        grown.observe(s);
        s.addEventListener('scroll', moved, { passive: true });
        for (const what of HANDS) s.addEventListener(what, touched, { passive: true });
        return () => { grown.disconnect(); s.removeEventListener('scroll', moved); for (const what of HANDS) s.removeEventListener(what, touched); };
    }, [scroller, all, down, there]);
};
