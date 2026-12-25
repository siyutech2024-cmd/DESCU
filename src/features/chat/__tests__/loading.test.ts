jest.mock('@/services/apiConfig', () => ({ API_BASE_URL: '' }));
jest.mock('@/services/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } } }));

import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/client';
import { hasFailed, isSettled, persistent } from '@/lib/queryClient';
import { getConversation, getMessages, listConversations } from '@/services/chatService';
import { getFavorites } from '@/services/favoriteService';

const answer = (status: number, body: unknown) => { global.fetch = jest.fn(async () => ({ ok: status < 400, status, text: async () => JSON.stringify(body) })) as unknown as typeof fetch; };

describe('a failed request is never "there is none"', () => {
    it.each([400, 500])('lists throw on %i instead of returning nothing', async status => {
        answer(status, { error: 'Invalid value' });
        await expect(listConversations()).rejects.toMatchObject({ status });
        await expect(getMessages('c')).rejects.toMatchObject({ status });
        await expect(getFavorites('u')).rejects.toMatchObject({ status });
        await expect(getConversation('c')).rejects.toMatchObject({ status });
    });
    it('an empty answer is an empty list', async () => {
        answer(200, { conversations: [], next: null });
        await expect(listConversations()).resolves.toEqual({ conversations: [], next: null });
    });
});

describe('what is shown while something keeps failing', () => {
    beforeEach(() => { jest.useFakeTimers(); });
    afterEach(() => { jest.useRealTimers(); });

    const watch = (queryFn: () => Promise<unknown>) => {
        const client = new QueryClient();
        client.mount();
        const observer = new QueryObserver(client, { queryKey: ['x'], queryFn, networkMode: 'always', ...persistent });
        const stop = observer.subscribe(() => undefined);
        return { now: () => observer.getCurrentResult(), end: () => { stop(); client.unmount(); client.clear(); } };
    };

    it('says so after three attempts, stays that way while trying again, and then shows it', async () => {
        let up = false, calls = 0;
        const q = watch(async () => { calls++; if (!up) throw new ApiError(500, 'x'); return ['a']; });
        await jest.advanceTimersByTimeAsync(2_000);
        expect([calls, hasFailed(q.now())]).toEqual([2, false]);
        await jest.advanceTimersByTimeAsync(2_000);
        expect([calls, hasFailed(q.now())]).toEqual([3, true]);
        up = true;
        const again = q.now().refetch();
        expect(hasFailed(q.now())).toBe(true); // no flicker back to "loading"
        await again;
        expect([hasFailed(q.now()), q.now().data]).toEqual([false, ['a']]);
        q.end();
    });
    it('is tried again every ten seconds only while there is nothing to show', () => {
        const every = (data: unknown, error: unknown) => persistent.refetchInterval({ state: { data, error } });
        expect(every(undefined, new ApiError(500, 'x'))).toBe(10_000);
        expect(every(undefined, new TypeError('Load failed'))).toBe(10_000);
        expect(every(undefined, new ApiError(404, 'gone'))).toBe(false);
        expect(every(undefined, null)).toBe(false);
        expect(every(['a'], new ApiError(500, 'x'))).toBe(false);
    });
    it('does not repeat a question that was answered with no', async () => {
        let calls = 0;
        const q = watch(async () => { calls++; throw new ApiError(404, 'gone'); });
        await jest.advanceTimersByTimeAsync(60_000);
        expect(calls).toBe(1);
        expect(isSettled(q.now().error)).toBe(true);
        q.end();
    });
});
