import type { Request, Response } from 'express';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { isEventLang, type EventLang } from '../domain/orderEvents.js';
import { asyncHandler, badRequest, parseBody } from '../lib/http.js';
import { withinLimit } from '../lib/limits.js';
import { isStopKey, pushKeys } from '../lib/noticeKeys.js';
import { isUuid } from '../lib/uuid.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';
import { canMail, canReachApp, dailyMax, mailFrom, mailedToday, sendMail, stopUrl } from '../services/noticeDelivery.js';

/** How a person wants to be told about messages and orders, and on which devices. */

/** GET /api/notices/settings — `language` null: never said, so the app sends the one it is used in. */
export const getSettings = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { data, error } = await supabase.from('notice_settings').select('email, push, language').eq('user_id', req.user!.id).maybeSingle();
    if (error) throw error;
    res.json({ email: data?.email ?? true, push: data?.push ?? true, language: data?.language ?? null, canMail: canMail() && !!req.user!.email, publicKey: pushKeys()?.publicKey ?? null, app: canReachApp() });
});

const SettingsSchema = z.object({ email: z.boolean().optional(), push: z.boolean().optional(), language: z.enum(['es', 'en', 'zh']).optional() })
    .refine(v => Object.keys(v).length > 0, 'Nothing to change');
/** PUT /api/notices/settings */
export const putSettings = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const change = parseBody(SettingsSchema, req.body);
    const { data, error } = await supabase.from('notice_settings')
        .upsert({ user_id: req.user!.id, ...change, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }).select('email, push, language').single();
    if (error) throw error;
    res.json(data);
});

/** The services through which browsers can be reached: nothing else is ever called with what a browser sends here. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
export const isPushAddress = (address: string): boolean => {
    try {
        const url = new URL(address);
        return url.protocol === 'https:' && !url.port && !url.username && PUSH_HOSTS.some(h => h.test(url.hostname));
    } catch {
        return false;
    }
};
const DeviceSchema = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('web'), address: z.string().max(1000).refine(isPushAddress, 'Unknown push service'), keys: z.object({ p256dh: z.string().min(80).max(200), auth: z.string().min(16).max(60) }) }),
    z.object({ kind: z.literal('app'), address: z.string().min(20).max(500) }),
]);
const DEVICES_EACH = 10;
/** POST /api/notices/devices — this browser or phone takes notices for the person signed in on it now. */
export const addDevice = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id, device = parseBody(DeviceSchema, req.body);
    if (!withinLimit(`device:${userId}`, 30, 3_600_000)) throw badRequest('Too many devices');
    const { error } = await supabase.from('push_devices').upsert(
        { user_id: userId, kind: device.kind, address: device.address, keys: device.kind === 'web' ? device.keys : {}, seen_at: new Date().toISOString() }, { onConflict: 'address' });
    if (error) throw error;
    // The oldest ones make room.
    const { data: all } = await supabase.from('push_devices').select('id').eq('user_id', userId).order('seen_at', { ascending: false }).limit(50);
    const extra = (all ?? []).slice(DEVICES_EACH).map(d => d.id);
    if (extra.length > 0) await supabase.from('push_devices').delete().in('id', extra);
    res.status(201).json({ success: true });
});
/** POST /api/notices/devices/remove { address } — on signing out, or when notices are turned off on this device. */
export const removeDevice = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { address } = parseBody(z.object({ address: z.string().min(1).max(1000) }), req.body);
    const { error } = await supabase.from('push_devices').delete().eq('user_id', req.user!.id).eq('address', address);
    if (error) throw error;
    res.json({ success: true });
});

// ---------- The link at the end of every e-mail ----------

const PAGE: Record<EventLang, { ask: string; more: string; yes: string; off: string; on: string; again: string; back: string; bad: string }> = {
    es: { ask: '¿Dejar de recibir correos?', more: 'Los mensajes y pedidos se siguen viendo en DESCU. Los correos sobre pagos y pedidos también se detienen.', yes: 'No recibir correos', off: 'Listo, ya no te mandamos correos.', on: 'Listo, te volvemos a avisar por correo.', again: 'Volver a recibirlos', back: 'Ir a DESCU', bad: 'Este enlace no es válido.' },
    en: { ask: 'Stop these e-mails?', more: 'You still find your messages and orders on DESCU. E-mails about payments and orders stop as well.', yes: 'Stop the e-mails', off: 'Done, no more e-mails.', on: 'Done, we write to you again.', again: 'Receive them again', back: 'Go to DESCU', bad: 'This link is not valid.' },
    zh: { ask: '不再接收邮件？', more: '消息和订单仍然可以在 DESCU 里看。付款和订单的邮件也会停止。', yes: '不再接收', off: '好了，不再给你发邮件。', on: '好了，会继续给你发邮件。', again: '重新接收', back: '去 DESCU', bad: '链接无效。' },
};
const page = (lang: EventLang, title: string, text: string, form = ''): string => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>DESCU</title>
<style>body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,'PingFang SC','Noto Sans SC',sans-serif;color:#16131a;background:#fff}main{max-width:420px;margin:0 auto;padding:64px 20px}h1{margin:0 0 12px;font-size:27px;line-height:36px;font-weight:600}p{margin:0 0 24px;font-size:16px;line-height:24px;color:#403b47}button,a{box-sizing:border-box;display:block;width:100%;padding:15px;border-radius:26px;font:700 16px/22px inherit;text-align:center;text-decoration:none;cursor:pointer}button{border:0;background:#16131a;color:#fff}a{color:#16131a}</style></head>
<body><main><h1>${title}</h1>${text ? `<p>${text}</p>` : ''}${form}<a href="https://descu.ai">${PAGE[lang].back}</a></main></body></html>`;

/**
 * /api/notices/stop?u=…&k=… — works without signing in; the key only fits this person. Opening the link asks first, because
 * mail programs open links by themselves; the button (and the mail program's own "unsubscribe") sends a POST.
 */
export const stopMails = asyncHandler<Request>(async (req, res: Response) => {
    const user = String(req.query.u ?? ''), key = String(req.query.k ?? ''), on = req.query.on === '1';
    res.set('Cache-Control', 'no-store').type('html');
    if (!isUuid(user) || !isStopKey(user, key)) { res.status(400).send(page('es', PAGE.es.bad, '')); return; }
    const { data } = await supabase.from('notice_settings').select('language').eq('user_id', user).maybeSingle();
    const lang: EventLang = isEventLang(data?.language) ? data!.language : 'es', say = PAGE[lang];
    const link = (back: boolean) => `/api/notices/stop?u=${user}&amp;k=${encodeURIComponent(key)}${back ? '&amp;on=1' : ''}`;
    if (req.method !== 'POST') { res.send(page(lang, say.ask, say.more, `<form method="post" action="${link(false)}"><button>${say.yes}</button></form>`)); return; }
    const { error } = await supabase.from('notice_settings').upsert({ user_id: user, email: on, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) throw error;
    res.send(page(lang, on ? say.on : say.off, '', on ? '' : `<form method="post" action="${link(true)}"><button>${say.again}</button></form>`));
});

// ---------- Admin panel ----------

/** GET /api/admin/notices — whether each way works, and how much went out. */
export const noticeStatus = asyncHandler<AdminRequest>(async (_req, res) => {
    const day = new Date(Date.now() - 86_400_000).toISOString();
    const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
    const [today, browsers, phones, pushed] = await Promise.all([
        mailedToday(),
        count(supabase.from('push_devices').select('id', { count: 'exact', head: true }).eq('kind', 'web')),
        count(supabase.from('push_devices').select('id', { count: 'exact', head: true }).eq('kind', 'app')),
        count(supabase.from('notice_log').select('id', { count: 'exact', head: true }).eq('channel', 'push').gte('created_at', day)),
    ]);
    res.json({ mail: { ready: canMail(), from: mailFrom(), today, max: dailyMax() }, web: { ready: !!pushKeys(), devices: browsers }, app: { ready: canReachApp(), devices: phones }, pushed });
});

/** POST /api/admin/notices/test — one e-mail to the administrator who presses it; says what the mail service answered. */
export const testMail = asyncHandler<AdminRequest>(async (req, res) => {
    const to = req.admin?.email;
    if (!to) throw badRequest('This account has no e-mail address');
    if (!canMail()) throw badRequest('RESEND_API_KEY is not set');
    const sent = await sendMail(to, {
        lang: 'zh', title: '测试邮件', text: '能看到这封信，说明 DESCU 的邮件通知已经通了。', button: '打开 DESCU', url: 'https://descu.ai', stopUrl: stopUrl(req.admin!.id),
    }, 'test', `test:${req.admin!.id}:${Date.now()}`);
    res.json({ success: sent.ok, to, why: sent.why ?? null });
});
