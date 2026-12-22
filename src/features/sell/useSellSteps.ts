import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export const SELL_STEPS = ['photos', 'price', 'delivery', 'help', 'preview', 'done'] as const;
export type SellStep = typeof SELL_STEPS[number];

const PARAM = 'sell';
/** `depth`: history entries the flow has added; `linked`: it was opened by a link, so the entry below is the flow itself. */
interface Position { depth: number; linked: boolean }

export interface SellSteps {
    isOpen: boolean;
    step: SellStep;
    /** `at`: continue there, with the earlier steps behind it for the back button. */
    open: (at?: SellStep) => void;
    go: (step: SellStep) => void;
    replace: (step: SellStep) => void;
    back: () => void;
    /** Return to the first step, dropping the ones in between. */
    first: () => void;
    /** Close the flow and drop all its steps from the history; then go to `to`, if given. */
    leave: (to?: string) => void;
}

/**
 * The sell flow in the address bar: `?sell=1`, `?sell=price`… Every step is a history entry, so the
 * phone's back button goes one step back instead of throwing the person out, and leaving removes
 * those entries so "back" never returns to a finished form.
 */
export const useSellSteps = (): SellSteps => {
    const location = useLocation();
    const navigate = useNavigate();
    const value = new URLSearchParams(location.search).get(PARAM);
    const isOpen = value !== null;
    const step = SELL_STEPS.find(s => s === value) ?? 'photos';
    const at: Position = (location.state as { sell?: Position } | null)?.sell ?? { depth: 0, linked: true };

    const href = (next: SellStep | null) => {
        const params = new URLSearchParams(location.search);
        if (next) params.set(PARAM, next === 'photos' ? '1' : next);
        else params.delete(PARAM);
        const query = params.toString();
        return location.pathname + (query ? `?${query}` : '');
    };

    const leaving = useRef<{ to?: string } | null>(null);
    const finish = (to?: string) => {
        leaving.current = null;
        if (isOpen) navigate(to ?? href(null), { replace: true });
        else if (to) navigate(to);
    };
    // Going back several entries is asynchronous: the rest happens once the address has changed.
    useEffect(() => {
        if (leaving.current) finish(leaving.current.to);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.key]);

    return {
        isOpen,
        step,
        open: (to = 'photos') => {
            if (isOpen) return;
            const path: SellStep[] = to === 'photos' ? ['photos'] : to === 'price' ? ['photos', 'price'] : ['photos', 'price', 'delivery', 'preview'];
            path.forEach((s, i) => navigate(href(s), { state: { sell: { depth: i + 1, linked: false } } }));
        },
        go: next => navigate(href(next), { state: { sell: { depth: at.depth + 1, linked: at.linked } } }),
        replace: next => navigate(href(next), { replace: true, state: { sell: at } }),
        back: () => { if (at.depth > 0) navigate(-1); else navigate(href(null), { replace: true }); },
        first: () => {
            const steps = at.linked ? at.depth : at.depth - 1;
            if (steps > 0) navigate(-steps);
            else navigate(href('photos'), { replace: true, state: { sell: at } });
        },
        leave: to => {
            if (at.depth > 0) { leaving.current = { to }; navigate(-at.depth); } else finish(to);
        },
    };
};
