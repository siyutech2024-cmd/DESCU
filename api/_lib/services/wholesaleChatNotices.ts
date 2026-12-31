import { supabase } from '../db/supabase.js';
import { isHere, nameOf } from '../domain/wholesaleChat.js';
import { later } from '../lib/later.js';
import { pushKeys } from '../lib/noticeKeys.js';
import { webPush } from '../lib/webPush.js';
import { canMail, deliver, type Saying } from './noticeDelivery.js';
import { chatById, orThrow, waitingChats, type ChatRow, type PushAddress } from './wholesaleChats.js';

/** Telling the team that a customer wrote, and the customer that the team answered. Nothing in here may stop what caused it. */

const WATCHERS = 'wholesale_watchers', SITE = 'https://descu.ai';
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Customers' messages only go to people who work in the back office today, whatever they once switched on. */
const known = new Map<string, { admin: boolean; until: number }>();
const isAdmin = async (userId: string): Promise<boolean> => {
    const kept = known.get(userId);
    if (kept && kept.until > Date.now()) return kept.admin;
    const { data, error } = await supabase.auth.admin.getUserById(userId);
    if (error) throw error;
    const admin = ['admin', 'super_admin'].includes(data.user?.app_metadata?.role);
    known.set(userId, { admin, until: Date.now() + 10 * 60_000 });
    return admin;
};

interface Watcher { user_id: string; language: 'es' | 'zh' }
const watchers = async (): Promise<Watcher[]> => {
    const { data, error } = await supabase.from(WATCHERS).select('user_id, language');
    orThrow(error);
    return (await Promise.all(((data ?? []) as Watcher[]).map(async w => ((await isAdmin(w.user_id)) ? w : null)))).filter(w => !!w);
};
/** The desk has a language of its own, whatever else the person is written to in. */
const inAll = (words: Saying['es']): Saying => ({ es: words, en: words, zh: words });

export interface Words { title: string; text: string }
/** To every device on which somebody of the team switched notices on. */
export const tellTeam = async (chatId: string, say: { zh: Words; es: Words }): Promise<void> => {
    await deliver((await watchers()).map(w => ({ userId: w.user_id, kind: 'mayoreo_chat', path: `/admin/mayoreo-chats/${chatId}`, tag: `mayoreo:${chatId}`, mail: false, say: inAll({ ...say[w.language], button: '' }) })));
};

/** So long a customer may wait before the team hears of it by e-mail as well. */
export const PATIENCE_MS = 4 * 60_000;
const LINES = 6;
/** Every five minutes: one e-mail about everybody who waits, and none about the same wait again. */
export const mailWaitingChats = async (now = Date.now()): Promise<{ waiting: number; mailed: number }> => {
    if (!canMail()) return { waiting: 0, mailed: 0 };
    const due = (await waitingChats()).filter(c => { const since = Date.parse(c.waiting_since!); return now - since >= PATIENCE_MS && (!c.told_at || Date.parse(c.told_at) < since); });
    if (due.length === 0) return { waiting: 0, mailed: 0 };
    const people = await watchers(), n = due.length, one = n === 1;
    const { mailed } = await deliver(people.map(w => {
        const zh = w.language === 'zh', lines = due.slice(0, LINES).map(c => `${nameOf(c, zh ? '新客人' : 'Cliente nuevo')}: ${cut(c.last_order ? (zh ? `下了单 ${c.order_number}` : `Pedido ${c.order_number}`) : (zh && c.last_zh) || c.last_text, 160)}`);
        return {
            userId: w.user_id, kind: 'mayoreo_chat', path: `/admin/mayoreo-chats${one ? `/${due[0].id}` : ''}`, tag: `mayoreo-waits:${due[n - 1].waiting_since}`, push: false, mail: true, lines: () => lines,
            say: inAll(zh ? { title: one ? '有批发客人在等回复' : `${n} 个批发客人在等回复`, text: '', button: '去回复' } : { title: one ? 'Un cliente de mayoreo espera respuesta' : `${n} clientes de mayoreo esperan respuesta`, text: '', button: 'Contestar' }),
        };
    }));
    // Nobody could be written to: then the next run tries again.
    if (mailed > 0) orThrow((await supabase.from('wholesale_chats').update({ told_at: new Date(now).toISOString() }).in('id', due.map(c => c.id))).error);
    return { waiting: n, mailed };
};

/** Opens the page with the conversation. */
const ANSWER = '/mayoreo?chat=1';
const push = async (to: PushAddress, text: string, chatId: string): Promise<'ok' | 'gone' | 'failed'> => {
    const keys = pushKeys();
    if (!keys) return 'failed';
    const webpush = await webPush();
    try {
        await webpush.sendNotification({ endpoint: to.address, keys: to.keys }, JSON.stringify({ title: 'DESCU Mayoreo', body: cut(text, 220), url: ANSWER, tag: `mayoreo:${chatId}` }), {
            vapidDetails: { subject: SITE, ...keys }, TTL: 3 * 86_400, urgency: 'high', timeout: 10_000,
        });
        return 'ok';
    } catch (err) {
        const status = (err as { statusCode?: number }).statusCode ?? 0;
        if ([403, 404, 410].includes(status)) return 'gone';
        console.error('[wholesale chat] push:', status, (err as Error).message);
        return 'failed';
    }
};
/** After an answer: to the customer's browser, unless they have the page open and read it there. */
export const tellCustomer = (chat: ChatRow, text: string): void => {
    if (!chat.push || isHere(chat.seen_at)) return;
    later('Wholesale answer', async () => {
        if (await push(chat.push!, text, chat.id) !== 'gone') return;
        // That browser takes nothing from here any more; a newer address stays.
        const now = await chatById(chat.id);
        if (now?.push?.address === chat.push!.address) await supabase.from('wholesale_chats').update({ push: null }).eq('id', chat.id);
    });
};
