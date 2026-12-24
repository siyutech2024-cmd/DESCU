/** When anything last got through, whatever it was. */
let through = 0;

const codeOf = (err: unknown): number => {
    const e = err as { status?: unknown; statusCode?: unknown } | null;
    return Number(e?.statusCode) || Number(e?.status) || 0;
};
/** No connection, or a server that is busy or starting again. */
const passing = (code: number): boolean => code === 0 || code === 408 || code === 429 || code >= 500;

/**
 * Does `work` until it gets through. A connection that is gone is waited for, a quarter of an hour if need be. Five times counts
 * as failed when other things went through in the meantime; what is refused fails at once, and signed out after a few tries: when
 * the computer has slept, the session is back a moment later than the network.
 */
export const patiently = async <T>(work: () => Promise<T>, stopped: () => boolean = () => false): Promise<T> => {
    let before = Date.now(), failures = 0;
    for (let turn = 1; ; turn++) {
        try {
            const done = await work();
            through = Date.now();
            return done;
        } catch (err) {
            const code = codeOf(err), waits = passing(code);
            if (!waits || through >= before) failures++;
            before = Date.now();
            if (failures >= (waits || code === 401 || code === 403 ? 5 : 1) || turn >= 60 || stopped()) throw err;
            await new Promise(on => setTimeout(on, Math.min(15_000, 600 * 2 ** (turn - 1)) + Math.random() * 400));
        }
    }
};
