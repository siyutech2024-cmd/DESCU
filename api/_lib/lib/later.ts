import { waitUntil } from '@vercel/functions';

/**
 * Work that goes on after the answer was sent. On Vercel a function may be stopped right after its answer, so whatever is
 * merely started gets lost; `waitUntil` keeps it running until this is done. A failure is logged and never reaches the caller.
 */
export const later = (what: string, work: () => Promise<unknown>): void => {
    const running = Promise.resolve().then(work).then(() => undefined, (err: any) => { console.error(`[later] ${what}:`, err?.message ?? err); });
    try { waitUntil(running); } catch { /* outside Vercel the promise simply runs */ }
};
