import { Capacitor } from '@capacitor/core';
import { api } from '@/lib/api/client';

/**
 * Notices in this browser.
 *   none      it cannot show any (the app, an iPhone's browser tab, private windows)
 *   ask       it can, and nobody has asked yet
 *   on / off  allowed; `off`: not subscribed on this device
 *   blocked   the person said no to the browser; only the browser's own settings change that
 */
export type PushState = 'none' | 'ask' | 'on' | 'off' | 'blocked';
const WORKER = '/sw.js';

const possible = (): boolean =>
    !Capacitor.isNativePlatform() && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;
const subscription = async (): Promise<PushSubscription | null> => (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription() ?? null;

export const pushState = async (): Promise<PushState> => {
    if (!possible()) return 'none';
    if (Notification.permission === 'denied') return 'blocked';
    if (Notification.permission === 'default') return 'ask';
    return (await subscription().catch(() => null)) ? 'on' : 'off';
};

/** A key as the browser wants it: bytes, not text. */
export const keyBytes = (key: string): Uint8Array<ArrayBuffer> => {
    const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(key.length / 4) * 4, '='));
    return Uint8Array.from(raw, ch => ch.charCodeAt(0));
};
const sameKey = (sub: PushSubscription, key: Uint8Array): boolean => {
    const has = sub.options?.applicationServerKey;
    return !has || (has.byteLength === key.length && new Uint8Array(has).every((b, i) => b === key[i]));
};

/** Must be called from a tap: browsers only ask then. */
export const turnOnPush = async (publicKey: string): Promise<PushState> => {
    if (!possible()) return 'none';
    if (Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') return pushState();
    await navigator.serviceWorker.register(WORKER);
    const worker = await navigator.serviceWorker.ready, key = keyBytes(publicKey);
    let sub = await worker.pushManager.getSubscription();
    if (sub && !sameKey(sub, key)) { await sub.unsubscribe(); sub = null; }
    sub ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const { endpoint, keys } = sub.toJSON();
    await api.post('/api/notices/devices', { kind: 'web', address: endpoint, keys }, { auth: 'required' });
    return 'on';
};
/** The server forgets this browser; asked for again, it needs no new permission. */
export const turnOffPush = async (): Promise<PushState> => {
    if (!possible()) return 'none';
    const sub = await subscription().catch(() => null);
    if (sub) {
        await api.post('/api/notices/devices/remove', { address: sub.endpoint }, { auth: 'required' });
        await sub.unsubscribe();
    }
    return pushState();
};
/** Signing out: what comes for this person must not appear for whoever uses the browser next. Never in the way of signing out. */
export const leavePush = async (): Promise<void> => {
    try {
        const sub = possible() ? await subscription() : null;
        if (sub) await Promise.race([api.post('/api/notices/devices/remove', { address: sub.endpoint }, { auth: 'required' }), new Promise(done => setTimeout(done, 2500))]);
    } catch { /* signed out all the same */ }
};
