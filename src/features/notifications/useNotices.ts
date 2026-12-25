import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth';
import { useLanguage } from '@/i18n';
import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/queryClient';
import { pushState, turnOffPush, turnOnPush, type PushState } from './push';

export interface NoticeSettings { email: boolean; push: boolean; language: string | null; canMail: boolean; publicKey: string | null; app: boolean }
const key = (userId: string) => ['notice-settings', userId] as const;

/** How the person is told about messages and orders: by e-mail, and in this browser. */
export const useNotices = () => {
    const { user } = useAuth();
    const client = useQueryClient();
    const userId = user?.id ?? '';
    const { data: settings } = useQuery({ queryKey: key(userId), queryFn: () => api.get<NoticeSettings>('/api/notices/settings', { auth: 'required' }), enabled: !!userId, staleTime: 10 * 60_000 });
    const [here, setHere] = useState<PushState | null>(null);
    useEffect(() => { let alive = true; pushState().then(s => { if (alive) setHere(s); }); return () => { alive = false; }; }, []);

    const change = useCallback(async (part: Partial<Pick<NoticeSettings, 'email' | 'push' | 'language'>>) => {
        client.setQueryData<NoticeSettings>(key(userId), s => s && { ...s, ...part });
        try { await api.put('/api/notices/settings', part, { auth: 'required' }); }
        catch (error) { client.invalidateQueries({ queryKey: key(userId) }); throw error; }
    }, [client, userId]);
    const turnOn = useCallback(async () => {
        if (!settings?.publicKey) return;
        const state = await turnOnPush(settings.publicKey);
        setHere(state);
        if (state === 'on' && !settings.push) await change({ push: true });
    }, [settings, change]);
    const turnOff = useCallback(async () => setHere(await turnOffPush()), []);

    /** `none` also while this server has no key or the person said no to all of them. */
    const state: PushState | null = settings && !settings.publicKey ? 'none' : here;
    return { settings, state, change, turnOn, turnOff };
};

/**
 * Once for each visit: tells the server which language the person reads, keeps this browser's address current, and opens what
 * a tapped notification points to.
 */
export const useNoticeLink = () => {
    const { user } = useAuth();
    const { language } = useLanguage();
    const client = useQueryClient();
    const navigate = useNavigate();
    const { settings, change } = useNotices();
    const userId = user?.id ?? '', known = settings?.language, publicKey = settings?.publicKey;

    useEffect(() => { if (settings && known !== language) change({ language }).catch(() => undefined); }, [settings, known, language, change]);
    useEffect(() => {
        if (!userId || !publicKey) return;
        // Another person may have used this browser before, or it has changed its address.
        pushState().then(s => (s === 'on' ? turnOnPush(publicKey) : null)).catch(() => undefined);
    }, [userId, publicKey]);
    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;
        const hear = (e: MessageEvent<{ type?: string; path?: string }>) => {
            if (e.data?.type === 'open' && e.data.path?.startsWith('/')) navigate(e.data.path);
            if (e.data?.type === 'notice' || e.data?.type === 'open') {
                for (const queryKey of [queryKeys.conversations(userId), queryKeys.orders(userId), ['notifications']]) client.invalidateQueries({ queryKey });
            }
        };
        navigator.serviceWorker.addEventListener('message', hear);
        return () => navigator.serviceWorker.removeEventListener('message', hear);
    }, [client, navigate, userId]);
};
