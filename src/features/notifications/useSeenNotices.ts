import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { notificationTarget } from './notificationTarget';
import type { AppNotification } from './useNotifications';

const MINE = '/ventas';
/** The unread notices that lead to one of these pages. "My listings" shows every listing that needs a change. */
export const settledBy = (list: AppNotification[], here: string, before: ReadonlyMap<string, number>): string[] =>
    list.filter(n => {
        if (n.is_read) return false;
        const to = notificationTarget(n), page = to.split('?')[0] === MINE ? MINE : to;
        return page === here || Date.parse(n.created_at) <= (before.get(page) ?? 0);
    }).map(n => n.id);

/**
 * Whoever opened the page a notice leads to has seen it, whichever way they came: from the bell, a notification
 * on the phone, an e-mail or the menu. So the bell and the home page do not go on asking for what is done.
 */
export const useSeenNotices = (list: AppNotification[] | undefined): void => {
    const { pathname, search } = useLocation();
    const here = pathname === MINE ? MINE : pathname + search;
    const client = useQueryClient();
    /** Pages opened since the last look: the list often comes later than the page. */
    const before = useRef(new Map<string, number>());
    const told = useRef(new Set<string>());
    useEffect(() => { before.current.set(here, Date.now()); }, [here]);
    useEffect(() => {
        if (!list) return;
        const justNow = new Map([...before.current].filter(([, at]) => Date.now() - at < 60_000));
        before.current.clear();
        const ids = settledBy(list, here, justNow).filter(id => !told.current.has(id)).slice(0, 100);
        if (ids.length === 0) return;
        ids.forEach(id => told.current.add(id));
        api.post('/api/notifications/read', { ids }, { auth: 'required' })
            .then(() => client.invalidateQueries({ queryKey: ['notifications'] }), () => ids.forEach(id => told.current.delete(id)));
    }, [list, here, client]);
};
