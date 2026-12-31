import { useEffect, useState } from 'react';

/** How many pixels of the page the keyboard covers: phones draw it over the page instead of making the page smaller. */
export const useKeyboard = (on = true): number => {
    const [covered, setCovered] = useState(0);
    useEffect(() => {
        const view = window.visualViewport;
        if (!on || !view) { setCovered(0); return; }
        // Pinched larger, the page is smaller than the window without any keyboard.
        const measure = () => setCovered(view.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)));
        measure();
        view.addEventListener('resize', measure);
        view.addEventListener('scroll', measure);
        return () => { view.removeEventListener('resize', measure); view.removeEventListener('scroll', measure); };
    }, [on]);
    return covered;
};
