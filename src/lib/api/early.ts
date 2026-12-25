declare global {
    interface Window { __early?: { path: string; answer: Promise<Response> } }
}

/** What index.html asked for while the app was still loading. It is there once and only for that address; null: ask now. */
export const takeEarly = async (path: string): Promise<Response | null> => {
    const early = typeof window === 'undefined' ? undefined : window.__early;
    if (early?.path !== path) return null;
    window.__early = undefined;
    // No connection a moment ago says nothing about now.
    return early.answer.catch(() => null);
};
