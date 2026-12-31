import type { Request } from 'express';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { contactOf } from '../domain/contact.js';
import { SHOP_TYPES } from '../domain/shops.js';
import { CHAT_KEY, HERE, MAX_TEXT, hasChinese, keepsNumbers, lineOf, nameOf, type ChatNews } from '../domain/wholesaleChat.js';
import { amount } from '../domain/wholesaleOrder.js';
import { ORDER_NUMBER } from '../domain/wholesaleOrders.js';
import { HttpError, asyncHandler, badRequest, notFound, parseBody, parseParams, parseQuery } from '../lib/http.js';
import { later } from '../lib/later.js';
import { callerAddress, withinLimit } from '../lib/limits.js';
import { pushKeys } from '../lib/noticeKeys.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import { canMail } from '../services/noticeDelivery.js';
import { mailWaitingChats, tellCustomer, tellTeam } from '../services/wholesaleChatNotices.js';
import { inChinese, translateChat } from '../services/wholesaleChatWords.js';
import {
    addMessage, asCard, asDesk, beginChat, changeChat, chatById, chatByKey, chatForOrder, claimOrder, deleteChat, forCustomer, forDesk, keepPhoto, lastWord, letGo, letIn, linkOf, messagesOf, numbersOf, orThrow, ordersBy, readLink, unreadIn, waitingChats, writtenBefore,
    type ChatRow, type MessageRow, type OrderRow,
} from '../services/wholesaleChats.js';
import { isPushAddress } from './noticeSettingsController.js';

/** Wholesale customer service: what customers say from the pages of Mayoreo, and the desk in the back office where they are answered. */

const CHATS = 'wholesale_chats', WATCHERS = 'wholesale_watchers';
const text = (max: number) => z.string().trim().max(max);
const key = z.string().regex(CHAT_KEY), number = z.string().regex(ORDER_NUMBER), mark = z.string().regex(/^[\w-]{8,64}$/);
/** A picture in the body, as base64: the page makes it small before it sends it. */
const photo = z.string().max(7_000_000).regex(/^[A-Za-z0-9+/]+=*$/);
const code = z.string().regex(/^[A-Za-z]{1,3}-\d{1,9}$/).transform(s => s.toUpperCase());

/**
 * `key`: opens the conversation this browser has. `spare`: a key the browser made for the next one. It is kept there before it is
 * sent, so when an answer gets lost on the way, the same browser still finds what it began.
 */
const Keys = { key: key.nullish(), spare: key };
/** What the page knows about whoever writes. None of it is worth losing a message for. */
const About = {
    language: z.enum(['es', 'en', 'zh']).catch('es'),
    source: text(140).nullish().catch(null).transform(s => s || null),
    city: text(60).nullish().catch(null).transform(s => s ?? ''),
    shop: z.enum(SHOP_TYPES).nullish().catch(null).transform(s => s ?? null),
    contact: text(120).nullish().catch(null).transform(s => s ?? ''),
};

// ---------- The customer ----------

/** Generous: whole towns share one address with their phone company. */
const often = (what: string, limit: number, ms: number) => { if (!withinLimit(`mchat:${what}`, limit, ms)) throw new HttpError(429, 'Too many messages right now'); };
/** A visit to the page is written down this often at most. */
const SEEN_EVERY = 25_000;

const LookSchema = z.object({
    ...Keys, /** From a link the team sent. */ link: z.string().max(80).nullish(),
    after: z.number().int().min(0).default(0), /** The last answer the customer has seen. */ read: z.number().int().min(0).nullish(), /** The page is being put away. */ left: z.boolean().nullish(),
    order: z.object({ number, list: z.string().max(5000) }).nullish(), ...About,
});
const nothing = (): ChatNews => ({ messages: [], orders: [], unread: 0, contact: '', notices: false, publicKey: pushKeys()?.publicKey ?? null });
const newsFor = async (chat: ChatRow, after: number): Promise<ChatNews> => {
    const rows = await messagesOf(chat.id, after);
    const [messages, orders, unread] = await Promise.all([forCustomer(rows), ordersBy(numbersOf(chat, rows)), unreadIn(chat)]);
    return { ...nothing(), messages, orders: orders.map(asCard), unread, contact: chat.contact, notices: !!chat.push };
};

/** POST /api/mayoreo/chat — what is new for this browser. Begins a conversation only when it brings an order it has sent. */
export const lookIntoChat = asyncHandler<Request>(async (req, res) => {
    const { key: has, spare, link, after, read, left, order, ...about } = parseBody(LookSchema, req.body);
    often(`look:${callerAddress(req)}`, 600, 60_000);
    res.set('Cache-Control', 'no-store');
    let chat = has ? await chatByKey(has) : null;
    const gone = !!has && !chat, had = !!chat;
    // Begun a moment ago, and the answer never arrived.
    chat ??= await chatByKey(spare);

    // A link opens the conversation it is for, also on another phone.
    const linked = link ? readLink(link) : null;
    let moved = false;
    if (linked && linked !== chat?.id) {
        const other = await chatById(linked);
        if (other) {
            if (chat && !had) await letGo(chat, spare);
            await letIn(other, spare);
            chat = other;
            moved = true;
        }
    }
    let known: boolean | undefined;
    if (order) {
        const claimed = await claimOrder(chat, order, had && !moved ? has! : spare, about);
        known = claimed.known;
        chat = claimed.chat;
        if (claimed.fresh) tellOfOrder(claimed.chat!, claimed.fresh);
    }
    if (!chat) return res.json({ ...nothing(), ...(gone ? { gone } : {}), ...(order ? { known } : {}) } satisfies ChatNews);

    const now = Date.now();
    await changeChat(chat, {
        ...(read && read > chat.read_to ? { read_to: read } : {}),
        ...(left ? { seen_at: new Date(now - HERE).toISOString() } : !chat.seen_at || now - Date.parse(chat.seen_at) > SEEN_EVERY ? { seen_at: new Date(now).toISOString() } : {}),
    });
    const same = had && !moved;
    res.json({ ...await newsFor(chat, same ? after : 0), ...(same ? {} : { key: spare }), ...(order ? { known } : {}) } satisfies ChatNews);
});

const keepPhotoIn = async (chat: ChatRow, picture?: string | null): Promise<string | null> => (picture ? keepPhoto(chat.id, picture) : null);
const SaySchema = z.object({ ...Keys, mark, text: text(MAX_TEXT).default(''), photo: photo.nullish(), about: code.nullish().catch(null), ...About })
    .refine(m => m.text || m.photo, 'Nothing to send');
/** Nobody begins this many conversations in ten minutes. */
const MANY = 60;

/** POST /api/mayoreo/chat/messages — a customer writes, or sends a photo. The first message begins the conversation. */
export const sayInChat = asyncHandler<Request>(async (req, res) => {
    const { key: has, spare, mark: own, text: words, photo: picture, about: item, language, ...about } = parseBody(SaySchema, req.body);
    const address = callerAddress(req);
    often(`say:${address}`, 60, 60_000);
    if (picture) often(`photo:${address}`, 60, 3_600_000);
    let chat = has ? await chatByKey(has) : null;
    const had = !!chat;
    chat ??= await chatByKey(spare);
    const begins = !chat;
    if (!chat) {
        often(`begin:${address}`, 30, 3_600_000);
        const { count, error } = await supabase.from(CHATS).select('id', { count: 'exact', head: true }).gt('created_at', new Date(Date.now() - 600_000).toISOString());
        orThrow(error);
        if ((count ?? 0) >= MANY) throw new HttpError(429, 'Too many messages right now');
        chat = await beginChat({ key: spare }, { ...about, language });
    }
    const mine = chat;
    const before = begins ? null : await writtenBefore(mine, own);
    const { message, again } = before ? { message: before, again: true } : await keepPhotoIn(mine, picture).then(name => addMessage(mine, { side: 'customer', mark: own, text: words, about: item ?? null, photo: name })).catch(async err => {
        // A conversation without a first message is none.
        if (begins) await deleteChat(mine).catch(() => undefined);
        throw err;
    });
    if (!again) {
        await changeChat(chat, { ...lastWord(message, true, chat), language, seen_at: message.created_at, ...(!chat.city && about.city ? { city: about.city } : {}) });
        later('Wholesale message', async () => {
            const zh = await inChinese(message.text);
            if (zh) await keepChinese(mine.id, message, zh);
            const line = (s: string) => lineOf({ text: s, photo: message.photo, order: null });
            await tellTeam(mine.id, {
                zh: { title: `批发客人：${nameOf(mine, '新客人')}`, text: message.text ? line(zh ?? message.text) : '发来照片' },
                es: { title: `Cliente de mayoreo: ${nameOf(mine, 'nuevo')}`, text: message.text ? line(message.text) : 'Mandó una foto' },
            });
        });
    }
    res.status(201).json({ message: (await forCustomer([message]))[0], ...(had ? {} : { key: spare }) });
});

/** The translation, on the message and in the list while it is still the last word. */
const keepChinese = async (chatId: string, message: Pick<MessageRow, 'id' | 'created_at'>, zh: string): Promise<void> => {
    orThrow((await supabase.from('wholesale_messages').update({ zh }).eq('id', message.id)).error);
    orThrow((await supabase.from(CHATS).update({ last_zh: zh.replace(/\s+/g, ' ').slice(0, 160) }).eq('id', chatId).eq('last_at', message.created_at)).error);
};
/** An order that has just come in, or one from before whose customer is back on the site and can be answered there now. */
const tellOfOrder = (chat: ChatRow, o: OrderRow): void => later('Wholesale order', async () => {
    const { products, pieces, goods } = asCard(o), where = o.city ? `${o.city} · ` : '', back = Date.now() - Date.parse(o.created_at) > 3_600_000;
    await tellTeam(chat.id, {
        zh: { title: back ? `客人回到网站了：${o.number}` : `新批发单 ${o.number}`, text: `${where}${products} 种 ${pieces} 件 · MX$${amount(goods)}` },
        es: { title: back ? `El cliente volvió al sitio: ${o.number}` : `Pedido nuevo ${o.number}`, text: `${where}${products} productos, ${pieces} piezas · MX$${amount(goods)}` },
    });
});

const PushSchema = z.object({ address: z.string().max(1000).refine(isPushAddress, 'Unknown push service'), keys: z.object({ p256dh: z.string().min(80).max(200), auth: z.string().min(16).max(60) }) });
const ReachSchema = z.object({ key, contact: text(120).optional(), push: PushSchema.nullable().optional() }).refine(r => r.contact || r.push !== undefined, 'Nothing to keep');
/** POST /api/mayoreo/chat/reach — where the customer hears of an answer once the page is closed. */
export const reachMe = asyncHandler<Request>(async (req, res) => {
    const { key: has, contact, push } = parseBody(ReachSchema, req.body);
    often(`reach:${callerAddress(req)}`, 20, 3_600_000);
    const chat = await chatByKey(has);
    if (!chat) throw notFound('Conversation not found');
    const said = contact ? contactOf(contact) : null;
    if (contact && !said) throw badRequest('Neither a telephone nor an e-mail address');
    await changeChat(chat, { ...(said ? { contact: said.contact, contact_kind: said.kind } : {}), ...(push !== undefined ? { push } : {}) });
    res.json({ contact: chat.contact, notices: !!chat.push });
});

// ---------- The desk ----------

const IdParam = z.object({ id: z.guid() });
const one = async (req: AdminRequest): Promise<ChatRow> => {
    const chat = await chatById(parseParams(IdParam, req.params).id);
    if (!chat) throw notFound('Conversation not found');
    return chat;
};
const PAGE = 100;
const ListSchema = z.object({ count: z.enum(['waiting']).optional(), show: z.enum(['open', 'closed']).default('open'), before: z.string().max(40).optional(), q: text(80).optional() });
const isWatching = async (userId: string): Promise<boolean> => {
    const { data, error } = await supabase.from(WATCHERS).select('user_id').eq('user_id', userId).maybeSingle();
    orThrow(error);
    return !!data;
};

/**
 * GET /api/admin/mayoreo/chats — everybody who waits for an answer first, then the others, the latest first; ?show=closed those that are done;
 * ?before=… older ones; ?q=… wherever a name, contact, city, order number or note says this; ?count=waiting only how many wait, for the menu.
 */
export const adminListChats = asyncHandler<AdminRequest>(async (req, res) => {
    const { count, show, before, q } = parseQuery(ListSchema, req.query);
    // Not installed yet: then nobody waits.
    const waits = await waitingChats().catch((err: HttpError) => { if (err.status === 503) return null; throw err; });
    if (count) return res.json({ count: waits?.length ?? 0 });
    if (!waits) return res.json({ ready: false, chats: [], orders: [], more: false, waiting: 0, watching: false, mail: false });
    const word = q?.replace(/[^\p{L}\p{N}\s@+.-]/gu, ' ').trim().replace(/\s+/g, '%');
    const all = () => supabase.from(CHATS).select('*');
    const digits = q?.replace(/\D/g, '') ?? '';
    const latest = word ? all().or([...['name', 'contact', 'city', 'order_number', 'note', 'last_text', 'last_zh'].map(c => `${c}.ilike.%${word}%`), ...(digits.length >= 4 ? [`contact.ilike.%${digits}%`] : [])].join(','))
        : before ? all().eq('status', show).lt('last_at', before) : all().eq('status', show);
    const { data, error } = await latest.order('last_at', { ascending: false }).limit(PAGE);
    orThrow(error);
    const first = !word && !before && show === 'open' ? waits : [], there = new Set(first.map(c => c.id)), chats = [...first, ...((data ?? []) as ChatRow[]).filter(c => !there.has(c.id))];
    const [orders, watching] = await Promise.all([ordersBy(chats.flatMap(c => c.order_number ?? [])), isWatching(req.admin!.id)]);
    res.json({ ready: true, chats: chats.map(asDesk), orders: orders.map(asCard), more: (data ?? []).length === PAGE, waiting: waits.length, watching, mail: canMail() });
});

const AfterSchema = z.object({ after: z.coerce.number().int().min(0).default(0) });
/** GET /api/admin/mayoreo/chats/:id?after=… — one conversation with the orders it is about, whole or what is new in it. */
export const adminReadChat = asyncHandler<AdminRequest>(async (req, res) => {
    const { after } = parseQuery(AfterSchema, req.query), chat = await one(req);
    const rows = await messagesOf(chat.id, after);
    const [messages, orders] = await Promise.all([forDesk(rows), ordersBy(numbersOf(chat, rows))]);
    res.json({ chat: asDesk(chat), messages, orders, link: linkOf(chat.id) });
});

/** POST /api/admin/mayoreo/chats { order } — the conversation about an order; begun now when the customer has none. */
export const adminOpenChat = asyncHandler<AdminRequest>(async (req, res) => {
    const chat = await chatForOrder(parseBody(z.object({ order: number }), req.body).order);
    if (!chat) throw notFound('Order not found');
    res.json({ id: chat.id });
});

const AnswerSchema = z.object({ mark, text: text(MAX_TEXT).default(''), zh: text(4000).nullish(), photo: photo.nullish(), /** A product the team recommends. */ about: code.nullish() }).refine(m => m.text || m.photo, 'Nothing to send');
/** POST /api/admin/mayoreo/chats/:id/messages — the team answers. */
export const adminAnswerChat = asyncHandler<AdminRequest>(async (req, res) => {
    const { photo: picture, zh, ...said } = parseBody(AnswerSchema, req.body), chat = await one(req);
    const { message, again } = await addMessage(chat, { ...said, about: said.about ?? null, side: 'team', zh: zh || null, photo: await keepPhotoIn(chat, picture), author: req.admin!.id });
    if (!again) {
        await changeChat(chat, { ...lastWord(message, false, chat), status: 'open' });
        tellCustomer(chat, message.text || { es: 'Te mandamos una foto', en: 'We sent you a photo', zh: '给你发了照片' }[chat.language]);
    }
    res.status(201).json({ message: (await forDesk([message]))[0], chat: asDesk(chat) });
});

const ChangeSchema = z.object({ name: text(80), contact: text(120), city: text(60), note: text(1000), status: z.enum(['open', 'closed']), waiting: z.literal(false) }).partial().refine(c => Object.keys(c).length > 0, 'Nothing to change');
/** PATCH /api/admin/mayoreo/chats/:id — who it is, a note, or that it is done; `waiting: false`: this needs no answer. */
export const adminChangeChat = asyncHandler<AdminRequest>(async (req, res) => {
    const { contact, waiting, ...change } = parseBody(ChangeSchema, req.body), chat = await one(req);
    const said = contact ? contactOf(contact) : null;
    if (contact && !said) throw badRequest('Neither a telephone nor an e-mail address');
    await changeChat(chat, { ...change, ...(contact !== undefined ? { contact: said?.contact ?? '', contact_kind: said?.kind ?? null } : {}), ...(waiting === false || change.status === 'closed' ? { waiting_since: null } : {}) });
    res.json(asDesk(chat));
});

/** DELETE /api/admin/mayoreo/chats/:id — a test, or a customer who asks for it: messages and photos are gone for good. */
export const adminDeleteChat = asyncHandler<AdminRequest>(async (req, res) => {
    await deleteChat(await one(req));
    res.json({ success: true });
});

const TranslateSchema = z.object({ text: text(4000).min(1), to: z.enum(['es', 'en', 'zh']), /** What a customer wrote: the translation is kept with it. */ message: z.number().int().positive().optional() });
/** POST /api/admin/mayoreo/chats/translate — `sure`: false when a number did not come through as it was. */
export const adminTranslate = asyncHandler<AdminRequest>(async (req, res) => {
    const { text: words, to, message } = parseBody(TranslateSchema, req.body);
    let said: string;
    try { said = await translateChat(words, to); } catch (err) {
        console.error('[wholesale chat] translating:', (err as Error)?.message ?? err);
        throw new HttpError(502, 'Nobody can translate right now');
    }
    if (message && to === 'zh') {
        const { data, error } = await supabase.from('wholesale_messages').select('id, chat_id, created_at').eq('id', message).maybeSingle();
        orThrow(error);
        if (data) await keepChinese(data.chat_id, data, said);
    }
    res.json({ text: said, sure: keepsNumbers(words, said) && (to === 'zh' || !hasChinese(said)) });
});

/** GET /api/cron/mayoreo-chats — every five minutes: who has waited for a while is worth an e-mail to the team. */
export const runWaitingChats = asyncHandler(async (_req, res) => {
    res.json({ success: true, ...await mailWaitingChats(), timestamp: new Date().toISOString() });
});

/** PUT /api/admin/mayoreo/chats/watch — whether this person is told on their devices when a customer writes. */
export const adminWatchChats = asyncHandler<AdminRequest>(async (req, res) => {
    const { on, language } = parseBody(z.object({ on: z.boolean(), language: z.enum(['es', 'zh']).default('zh') }), req.body), user_id = req.admin!.id;
    const { error } = on ? await supabase.from(WATCHERS).upsert({ user_id, language }, { onConflict: 'user_id' }) : await supabase.from(WATCHERS).delete().eq('user_id', user_id);
    orThrow(error);
    res.json({ watching: on });
});
