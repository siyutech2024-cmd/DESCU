import { patiently } from './patiently';

describe('patiently', () => {
    // Every test a day later: what got through in the one before is long ago.
    let day = Date.UTC(2026, 0, 1);
    beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(day += 86_400_000); });
    afterEach(() => { jest.useRealTimers(); });
    /** Fails so many times with this, then works; says how often it was tried. */
    const after = (times: number, err: unknown) => { const seen = { tries: 0 }; return { seen, work: async () => { if (++seen.tries <= times) throw err; return 'done'; } }; };
    const settle = async (work: Promise<unknown>, minutes: number) => { const result = work.then(value => ({ value }), error => ({ error })); await jest.advanceTimersByTimeAsync(minutes * 60_000); return result; };

    it('waits for a connection that is gone', async () => {
        const { seen, work } = after(30, new TypeError('Failed to fetch'));
        expect(await settle(patiently(work), 10)).toEqual({ value: 'done' });
        expect(seen.tries).toBe(31);
    });
    it('a server that starts again is waited for too, but not for ever', async () => {
        const { seen, work } = after(1000, Object.assign(new Error('Bad gateway'), { status: 502 }));
        expect(await settle(patiently(work), 30)).toMatchObject({ error: { status: 502 } });
        expect(seen.tries).toBe(60);
    });
    it('does not wait long for the one thing that fails while others go through', async () => {
        const { seen, work } = after(1000, new Error('The file changed'));
        const result = patiently(work).then(() => 'done', () => 'gave up');
        for (let i = 0; i < 60; i++) { await patiently(async () => 'another one'); await jest.advanceTimersByTimeAsync(1000); }
        expect(await result).toBe('gave up');
        expect(seen.tries).toBeLessThan(8);
    });
    it('something that still got through when the connection went does not count for long', async () => {
        const { seen, work } = after(30, new TypeError('Failed to fetch'));
        const result = patiently(work);
        await jest.advanceTimersByTimeAsync(100);
        await patiently(async () => 'was on its way already');
        expect(await settle(result, 10)).toEqual({ value: 'done' });
        expect(seen.tries).toBe(31);
    });
    it('takes a refusal for an answer, and gives a session a moment to come back', async () => {
        const refused = after(5, { status: 400, statusCode: '400' });
        expect(await settle(patiently(refused.work), 1)).toMatchObject({ error: { status: 400 } });
        expect(refused.seen.tries).toBe(1);
        const signedOut = after(2, { status: 400, statusCode: '403' });
        expect(await settle(patiently(signedOut.work), 1)).toEqual({ value: 'done' });
    });
    it('stops when it is told to', async () => {
        const { seen, work } = after(1000, new TypeError('Failed to fetch'));
        let stop = false;
        const result = patiently(work, () => stop).catch(() => 'stopped');
        await jest.advanceTimersByTimeAsync(3000);
        stop = true;
        await jest.advanceTimersByTimeAsync(20_000);
        expect(await result).toBe('stopped');
        expect(seen.tries).toBeLessThan(8);
    });
});
