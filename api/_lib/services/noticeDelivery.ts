import { createSign } from 'node:crypto';
import { supabase } from '../db/supabase.js';
import { mailHtml, mailText, subjectOf, type Mail } from '../domain/noticeMail.js';
import { isEventLang, type EventLang } from '../domain/orderEvents.js';
import { pushKeys, stopKey } from '../lib/noticeKeys.js';
import { webPush } from '../lib/webPush.js';

/**
 * Takes a notice to where the person is: their browsers, their phone and their e-mail, as each of them wants it.
 * What is not set up on this server is skipped without a word: RESEND_API_KEY for e-mail, FIREBASE_SERVICE_ACCOUNT for the
 * app. Browsers need nothing. Nothing in here may stop the action that caused the notice.
 */
const SITE = 'https://descu.ai';
const SUPPORT = 'ventas@descu.ai';

export type Saying = Record<EventLang, { title: string; text: string; button: string }>;
export interface Delivery {
    userId: string;
    /** order, offer, message… */
    kind: string;
    say: Saying;
    /** Where it leads, from the root of the site. */
    path: string;
    product?: string | null;
    image?: string | null;
    /** More lines in the e-mail. */
    lines?: (lang: EventLang) => string[];
    /** A newer notification with the same tag takes the place of the older one. */
    tag?: string;
    push?: boolean;
    mail?: boolean;
    /** Can be left out when the day's e-mails run short. */
    minor?: boolean;
}

export interface NoticeSettings { email: boolean; push: boolean; language: EventLang }
const AS_NEW: NoticeSettings = { email: true, push: true, language: 'es' };
const MISSING = new Set(['42P01', 'PGRST205', '42703', 'PGRST204']);

export const settingsOf = async (userIds: string[]): Promise<Map<string, NoticeSettings>> => {
    const { data, error } = await supabase.from('notice_settings').select('user_id, email, push, language').in('user_id', userIds);
    if (error && !MISSING.has(String(error.code))) throw error;
    const said = new Map((data ?? []).map(r => [r.user_id as string, r]));
    return new Map(userIds.map(id => {
        const r = said.get(id);
        return [id, r ? { email: r.email !== false, push: r.push !== false, language: isEventLang(r.language) ? r.language : 'es' } : AS_NEW];
    }));
};

const log = async (userId: string, channel: 'email' | 'push', kind: string) => {
    const { error } = await supabase.from('notice_log').insert({ user_id: userId, channel, kind: kind.slice(0, 40) });
    if (error && !MISSING.has(String(error.code))) console.error('[Notices] log:', error.message);
};

// ---------- E-mail (Resend) ----------

/** The free plan sends 100 a day; the last twenty are for sign-in codes, which go out through the same account. */
export const dailyMax = () => Number(process.env.MAIL_DAILY_MAX) || 80;
export const canMail = (): boolean => !!process.env.RESEND_API_KEY?.trim();
export const mailFrom = (): string => process.env.MAIL_FROM?.trim() || 'DESCU <avisos@descu.ai>';
export const mailedToday = async (): Promise<number> => {
    const { count } = await supabase.from('notice_log').select('id', { count: 'exact', head: true })
        .eq('channel', 'email').gte('created_at', new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString());
    return count ?? 0;
};
export const stopUrl = (userId: string): string => `${SITE}/api/notices/stop?u=${userId}&k=${stopKey(userId)}`;

export const sendMail = async (to: string, mail: Mail, kind: string, key: string): Promise<{ ok: boolean; why?: string }> => {
    try {
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST', signal: AbortSignal.timeout(10_000),
            headers: { authorization: `Bearer ${process.env.RESEND_API_KEY?.trim()}`, 'content-type': 'application/json', 'idempotency-key': key.slice(0, 250) },
            body: JSON.stringify({
                from: mailFrom(), to: [to], reply_to: SUPPORT, subject: subjectOf(mail), html: mailHtml(mail), text: mailText(mail),
                headers: { 'List-Unsubscribe': `<${mail.stopUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
                tags: [{ name: 'kind', value: kind.replace(/[^\w-]/g, '_') }],
            }),
        });
        if (res.ok) return { ok: true };
        const said = await res.json().catch(() => null) as { message?: string } | null;
        return { ok: false, why: said?.message ?? `HTTP ${res.status}` };
    } catch (err) {
        return { ok: false, why: (err as Error).message };
    }
};

// ---------- Notifications ----------

interface Device { id: string; user_id: string; kind: 'web' | 'app'; address: string; keys: { p256dh?: string; auth?: string } | null }
interface Payload { title: string; body: string; url: string; tag: string }
/** `gone`: the browser or phone does not take notices from here any more. */
type Sent = 'ok' | 'gone' | 'failed';

const toBrowser = async (d: Device, p: Payload): Promise<Sent> => {
    const keys = pushKeys();
    if (!keys || !d.keys?.p256dh || !d.keys.auth) return 'gone';
    const webpush = await webPush();
    try {
        await webpush.sendNotification({ endpoint: d.address, keys: { p256dh: d.keys.p256dh, auth: d.keys.auth } }, JSON.stringify(p), {
            vapidDetails: { subject: SITE, ...keys }, TTL: 3 * 86_400, urgency: 'high', timeout: 10_000,
        });
        return 'ok';
    } catch (err) {
        const status = (err as { statusCode?: number }).statusCode ?? 0;
        // 403: the browser was subscribed with another key of this server.
        if ([403, 404, 410].includes(status)) return 'gone';
        console.error('[Notices] browser push:', status, (err as Error).message);
        return 'failed';
    }
};

interface Firebase { project_id: string; client_email: string; private_key: string }
const firebase = (): Firebase | null => {
    try {
        const f = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT ?? '') as Firebase;
        return f.project_id && f.client_email && f.private_key ? f : null;
    } catch {
        return null;
    }
};
export const canReachApp = (): boolean => !!firebase();
let pass: { token: string; until: number } | null = null;
/** Firebase takes messages from whoever shows a pass that Google hands out against the service account. */
const firebasePass = async (f: Firebase): Promise<string> => {
    if (pass && pass.until > Date.now() + 60_000) return pass.token;
    const now = Math.floor(Date.now() / 1000), part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const claim = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: f.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
    const signed = `${claim}.${createSign('RSA-SHA256').update(claim).sign(f.private_key.replace(/\\n/g, '\n'), 'base64url')}`;
    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', signal: AbortSignal.timeout(10_000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signed }),
    });
    const said = await res.json() as { access_token?: string; expires_in?: number; error_description?: string };
    if (!said.access_token) throw new Error(said.error_description ?? `HTTP ${res.status}`);
    pass = { token: said.access_token, until: Date.now() + (said.expires_in ?? 3600) * 1000 };
    return pass.token;
};
const toApp = async (d: Device, p: Payload): Promise<Sent> => {
    const f = firebase();
    if (!f) return 'failed';
    try {
        const res = await fetch(`https://fcm.googleapis.com/v1/projects/${f.project_id}/messages:send`, {
            method: 'POST', signal: AbortSignal.timeout(10_000), headers: { authorization: `Bearer ${await firebasePass(f)}`, 'content-type': 'application/json' },
            body: JSON.stringify({ message: { token: d.address, notification: { title: p.title, body: p.body }, data: { url: p.url }, android: { priority: 'high', notification: { tag: p.tag } } } }),
        });
        if (res.ok) return 'ok';
        const said = await res.json().catch(() => null) as { error?: { status?: string; message?: string; details?: { errorCode?: string }[] } } | null;
        if (res.status === 404 || said?.error?.details?.some(x => x.errorCode === 'UNREGISTERED')) return 'gone';
        console.error('[Notices] app push:', res.status, said?.error?.message);
        return 'failed';
    } catch (err) {
        console.error('[Notices] app push:', (err as Error).message);
        return 'failed';
    }
};

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** `full`: an e-mail was left out because the day's are used up. */
export interface Delivered { pushed: number; mailed: number; failed: string[]; full: boolean }

/** Everything on the list to everybody on it. Answers what went out; a way that fails does not stop the others. */
export const deliver = async (list: Delivery[]): Promise<Delivered> => {
    const report: Delivered = { pushed: 0, mailed: 0, failed: [], full: false };
    const wanted = list.filter(d => d.push !== false || d.mail);
    if (wanted.length === 0) return report;
    const ids = [...new Set(wanted.map(d => d.userId))];
    const [settings, devices, people] = await Promise.all([
        settingsOf(ids),
        supabase.from('push_devices').select('id, user_id, kind, address, keys').in('user_id', ids).then(r => (r.data ?? []) as Device[]),
        canMail() && wanted.some(d => d.mail) ? supabase.from('users').select('id, email').in('id', ids).then(r => r.data ?? []) : [],
    ]);
    const address = new Map(people.map(u => [u.id as string, u.email as string | null]));
    let left = address.size > 0 ? dailyMax() - await mailedToday() : 0;

    for (const d of wanted) {
        const how = settings.get(d.userId) ?? AS_NEW, say = d.say[how.language];
        if (d.push !== false && how.push) {
            const payload: Payload = { title: cut(say.title, 80), body: cut([d.product, say.text].filter(Boolean).join('\n'), 220), url: d.path, tag: d.tag ?? `${d.kind}:${d.path}` };
            const results = await Promise.all(devices.filter(x => x.user_id === d.userId).map(async x => ({ x, sent: await (x.kind === 'app' ? toApp : toBrowser)(x, payload) })));
            const gone = results.filter(r => r.sent === 'gone').map(r => r.x.id);
            if (gone.length > 0) await supabase.from('push_devices').delete().in('id', gone);
            if (results.some(r => r.sent === 'ok')) { report.pushed++; await log(d.userId, 'push', d.kind); }
        }
        const to = address.get(d.userId);
        if (!d.mail || !how.email || !to) continue;
        // What is minor leaves the last third of the day's e-mails to what is about money.
        if (left <= (d.minor ? dailyMax() / 3 : 0)) { report.full = true; continue; }
        const mail: Mail = { lang: how.language, title: say.title, text: say.text, product: d.product, image: d.image, lines: d.lines?.(how.language), button: say.button, url: SITE + d.path, stopUrl: stopUrl(d.userId) };
        const sent = await sendMail(to, mail, d.kind, `${d.kind}:${d.userId}:${d.tag ?? d.path}:${Math.floor(Date.now() / 600_000)}`);
        if (sent.ok) { left--; report.mailed++; await log(d.userId, 'email', d.kind); }
        else { report.failed.push(sent.why ?? '?'); console.error('[Notices] mail:', sent.why); }
    }
    return report;
};
