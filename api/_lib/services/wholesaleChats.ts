import { createHash, randomUUID } from 'node:crypto';
import { supabase } from '../db/supabase.js';
import { contactOf } from '../domain/contact.js';
import { lineOf, type ChatLang, type ChatMessage, type ChatOrder, type ChatSide, type DeskChat, type DeskMessage } from '../domain/wholesaleChat.js';
import { readList } from '../domain/wholesaleOrder.js';
import { sums, type OrderLine, type OrderStatus, type Parcel, type Priced } from '../domain/wholesaleOrders.js';
import { HttpError, badRequest } from '../lib/http.js';
import { isSignature, signatureOf } from '../lib/noticeKeys.js';
import { isNotInstalled } from './wholesaleCatalogue.js';

/** Conversations with wholesale customers: whose they are, what is in them, and which order they are about. */

const CHATS = 'wholesale_chats', MESSAGES = 'wholesale_messages', ORDERS = 'wholesale_orders', PHOTOS = 'mayoreo-chat';
export const MIGRATION = 'database/migrations/2026-12-30_wholesale_chats.sql';
const DAY = 86_400_000;

export interface PushAddress { address: string; keys: { p256dh: string; auth: string } }
export interface ChatRow {
    id: string; secrets: string[]; order_number: string | null; name: string; contact: string; contact_kind: 'whatsapp' | 'email' | null; city: string; shop: string | null; note: string;
    language: ChatLang; source: string | null; push: PushAddress | null; status: 'open' | 'closed'; waiting_since: string | null; told_at: string | null; last_text: string; last_zh: string | null; last_side: ChatSide | null; last_order: boolean; last_at: string;
    read_to: number; seen_at: string | null; created_at: string;
}
export interface MessageRow { id: number; chat_id: string; side: ChatSide; text: string; zh: string | null; photo: string | null; about: string | null; order_number: string | null; mark: string; author: string | null; created_at: string }
export interface OrderRow extends Priced { id: string; number: string; status: OrderStatus; items: OrderLine[]; customer: string; city: string; shop: string | null; language: ChatLang; parcels?: Parcel[]; replaced_by: string | null; history?: { from?: string }[]; created_at: string }

type Failure = { code?: string; message?: string } | null;
/** Says what is missing instead of a riddle, and passes on everything else. */
export const orThrow = (error: Failure): void => {
    if (!error) return;
    if (isNotInstalled(error)) throw new HttpError(503, `Wholesale customer service is not installed (${MIGRATION})`);
    throw error;
};
const answered = <T>({ data, error }: { data: unknown; error: Failure }): T => { orThrow(error); return data as T; };

// ---------- Whose conversation it is ----------

const fingerprint = (key: string): string => createHash('sha256').update(key).digest('hex');
export const chatByKey = async (key: string): Promise<ChatRow | null> => answered(await supabase.from(CHATS).select('*').contains('secrets', [fingerprint(key)]).limit(1).maybeSingle());
export const chatById = async (id: string): Promise<ChatRow | null> => answered(await supabase.from(CHATS).select('*').eq('id', id).maybeSingle());

/** Browsers that may read one conversation; the one that has been there longest makes room. */
const BROWSERS = 6;
/** Another browser may open it, with the key it made for itself. */
export const letIn = async (chat: ChatRow, key: string): Promise<void> => {
    const own = fingerprint(key);
    if (chat.secrets.includes(own)) return;
    chat.secrets = [...chat.secrets, own].slice(-BROWSERS);
    orThrow((await supabase.from(CHATS).update({ secrets: chat.secrets }).eq('id', chat.id)).error);
};

/** The same browser goes on with another conversation: from now on its key opens nothing here. */
export const letGo = async (chat: ChatRow, key: string): Promise<void> => {
    const own = fingerprint(key), secrets = chat.secrets.map(s => (s === own ? fingerprint(randomUUID()) : s));
    orThrow((await supabase.from(CHATS).update({ secrets }).eq('id', chat.id)).error);
};

export type Beginning = Partial<Pick<ChatRow, 'name' | 'city' | 'shop' | 'language' | 'source'>> & { contact?: string };
const reach = (said?: string) => { const c = said ? contactOf(said) : null; return c ? { contact: c.contact, contact_kind: c.kind } : {}; };
/** `of`: the key of the customer's browser, or the order the team writes about. Whoever begins the same one at the same moment gets the one that is there. */
export const beginChat = async (of: { key: string } | { order: string }, { contact, ...rest }: Beginning): Promise<ChatRow> => {
    const { data, error } = await supabase.from(CHATS).insert({ ...('key' in of ? { secrets: [fingerprint(of.key)] } : { order_number: of.order }), ...rest, ...reach(contact) }).select().single();
    const there = error?.code === '23505' ? await ('key' in of ? chatByKey(of.key) : unclaimed(of.order)) : null;
    if (there) return there;
    orThrow(error);
    return data as ChatRow;
};

export const changeChat = async (chat: ChatRow, change: Partial<Omit<ChatRow, 'id' | 'secrets' | 'created_at'>>): Promise<ChatRow> => {
    if (Object.keys(change).length === 0) return chat;
    return Object.assign(chat, answered<ChatRow>(await supabase.from(CHATS).update(change).eq('id', chat.id).select().single()));
};

/** A link that opens this conversation on any phone, for the team to send: "<id>.<last day>.<signature>". */
const LINK = 'wholesale chat link', LINK_DAYS = 30;
export const linkOf = (id: string, now = Date.now()): string => {
    const what = `${Buffer.from(id.replace(/-/g, ''), 'hex').toString('base64url')}.${(Math.floor(now / DAY) + LINK_DAYS).toString(36)}`;
    return `${what}.${signatureOf(LINK, what)}`;
};
/** The conversation a link opens, or null when it is made up or too old. */
export const readLink = (link: string, now = Date.now()): string | null => {
    const [, what, id, day, signature] = /^(([\w-]{22})\.([0-9a-z]{3,6}))\.([\w-]{20})$/.exec(link) ?? [];
    if (!what || !isSignature(LINK, what, signature) || parseInt(day, 36) < Math.floor(now / DAY)) return null;
    return Buffer.from(id, 'base64url').toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
};

// ---------- What is said ----------

export interface Said { side: ChatSide; mark: string; text?: string; zh?: string | null; photo?: string | null; about?: string | null; order_number?: string | null; author?: string | null }
/** Writes a message down. The same one twice (no signal, pressed again) is there once: then `again` is true and nobody is told. */
export const addMessage = async (chat: ChatRow, said: Said): Promise<{ message: MessageRow; again: boolean }> => {
    const { data, error } = await supabase.from(MESSAGES).insert({ chat_id: chat.id, text: '', ...said }).select().single();
    if (error?.code === '23505') return { message: answered(await supabase.from(MESSAGES).select('*').eq('chat_id', chat.id).eq('mark', said.mark).single()), again: true };
    orThrow(error);
    return { message: data as MessageRow, again: false };
};
/** The last word of a conversation, for the list; `waits`: somebody has to answer it. */
export const lastWord = (m: MessageRow, waits: boolean, chat: ChatRow) => ({
    last_text: lineOf({ text: m.text, photo: m.photo, order: m.order_number }), last_zh: m.zh ? m.zh.replace(/\s+/g, ' ').slice(0, 160) : null, last_side: m.side, last_order: !!m.order_number, last_at: m.created_at,
    waiting_since: waits ? chat.waiting_since ?? m.created_at : null, ...(waits ? { status: 'open' as const } : {}),
});

/** The same message, when it was written before. */
export const writtenBefore = async (chat: ChatRow, mark: string): Promise<MessageRow | null> => answered(await supabase.from(MESSAGES).select('*').eq('chat_id', chat.id).eq('mark', mark).maybeSingle());

const PAGE = 200;
/** What came after a message; without one the last two hundred. */
export const messagesOf = async (chatId: string, after = 0): Promise<MessageRow[]> => {
    const some = supabase.from(MESSAGES).select('*').eq('chat_id', chatId);
    if (after > 0) return answered(await some.gt('id', after).order('id', { ascending: true }).limit(PAGE));
    return answered<MessageRow[]>(await some.order('id', { ascending: false }).limit(PAGE)).reverse();
};
export const unreadIn = async (chat: ChatRow): Promise<number> => {
    const { count, error } = await supabase.from(MESSAGES).select('id', { count: 'exact', head: true }).eq('chat_id', chat.id).eq('side', 'team').gt('id', chat.read_to);
    orThrow(error);
    return count ?? 0;
};

// ---------- Photos ----------

const HEAVY = 5 * 1024 * 1024, WIDE = 1600, LINK_SECONDS = 86_400;
/** Drawn anew: whatever it was before, now it is a picture, no larger than needed and without the place where it was taken. */
export const keepPhoto = async (chatId: string, base64: string): Promise<string> => {
    const source = Buffer.from(base64, 'base64');
    if (source.length === 0 || source.length > HEAVY) throw badRequest('The photo is empty or too large');
    const { default: sharp } = await import('sharp');
    const picture = await sharp(source, { limitInputPixels: 60_000_000 }).rotate().flatten({ background: '#ffffff' })
        .resize({ width: WIDE, height: WIDE, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer().catch(() => { throw badRequest('This file is not a photo'); });
    const name = `${chatId}/${randomUUID()}.jpg`;
    const { error } = await supabase.storage.from(PHOTOS).upload(name, picture, { contentType: 'image/jpeg', cacheControl: '86400', upsert: false });
    if (error) throw error;
    return name;
};
/** Addresses that work for a day, by name. */
const photoLinks = async (names: string[]): Promise<Map<string, string>> => {
    if (names.length === 0) return new Map();
    const { data, error } = await supabase.storage.from(PHOTOS).createSignedUrls(names, LINK_SECONDS);
    if (error) { console.error('[wholesale chat] photos:', error.message); return new Map(); }
    return new Map(data.flatMap(d => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : [])));
};

export const forDesk = async (rows: MessageRow[]): Promise<DeskMessage[]> => {
    const links = await photoLinks(rows.flatMap(m => m.photo ?? []));
    return rows.map(m => ({ id: Number(m.id), side: m.side, text: m.text, zh: m.zh, at: m.created_at, photo: m.photo ? links.get(m.photo) ?? null : null, about: m.about, order: m.order_number }));
};
/** Without what only the team sees. */
export const forCustomer = async (rows: MessageRow[]): Promise<ChatMessage[]> => (await forDesk(rows)).map(({ zh: _zh, ...m }) => m);

const removePhotos = async (chatId: string): Promise<void> => {
    for (;;) {
        const { data, error } = await supabase.storage.from(PHOTOS).list(chatId, { limit: 100 });
        if (error) throw error;
        if (!data?.length) return;
        const gone = await supabase.storage.from(PHOTOS).remove(data.map(f => `${chatId}/${f.name}`));
        if (gone.error) throw gone.error;
        if (data.length < 100) return;
    }
};
/** All of it, for good: the messages go with their conversation. */
export const deleteChat = async (chat: ChatRow): Promise<void> => {
    await removePhotos(chat.id);
    orThrow((await supabase.from(CHATS).delete().eq('id', chat.id)).error);
};

// ---------- Orders ----------

export const ordersBy = async (numbers: string[]): Promise<OrderRow[]> => (numbers.length === 0 ? [] : answered(await supabase.from(ORDERS).select('*').in('number', [...new Set(numbers)])));
export const asCard = (o: OrderRow): ChatOrder => {
    const there = o.items.filter(l => !l.missing), s = sums(o);
    return {
        number: o.number, status: o.status, products: there.length, pieces: there.reduce((n, l) => n + l.pieces, 0), goods: Math.round((s.goods + s.adjust) * 100) / 100, shipping: o.shipping === null ? null : Number(o.shipping), total: s.total,
        replaced_by: o.replaced_by, parcels: (o.parcels ?? []).filter(p => p.tracking.trim()).map(p => ({ carrier: p.carrier, tracking: p.tracking })),
    };
};
/** The orders that messages speak of. */
export const numbersOf = (chat: ChatRow, rows: MessageRow[]): string[] => [...new Set([...rows.flatMap(m => m.order_number ?? []), ...(chat.order_number ? [chat.order_number] : [])])];

/** The order is written down by the page at the same moment: it may still be on its way. */
const WAITS = [700, 1200, 1800];
const findOrder = async (number: string): Promise<OrderRow | null> => {
    for (let turn = 0; ; turn++) {
        const found = answered<OrderRow | null>(await supabase.from(ORDERS).select('*').eq('number', number).maybeSingle());
        if (found || turn === WAITS.length) return found;
        await new Promise(on => setTimeout(on, WAITS[turn]));
    }
};
export const markOfOrder = (number: string): string => `order:${number}`;

/** A conversation the team began about an order, before the customer came for it. */
const unclaimed = async (number: string): Promise<ChatRow | null> => answered(await supabase.from(CHATS).select('*').eq('order_number', number).eq('secrets', '{}').limit(1).maybeSingle());
/** What was said in it goes on in the conversation the customer already has. */
const joined = async (into: ChatRow, from: ChatRow, number: string): Promise<ChatRow> => {
    const mark = markOfOrder(number), there = answered<{ id: number }[]>(await supabase.from(MESSAGES).select('id').eq('chat_id', into.id).eq('mark', mark));
    if (there.length > 0) orThrow((await supabase.from(MESSAGES).delete().eq('chat_id', from.id).eq('mark', mark)).error);
    orThrow((await supabase.from(MESSAGES).update({ chat_id: into.id }).eq('chat_id', from.id)).error);
    orThrow((await supabase.from(CHATS).delete().eq('id', from.id)).error);
    return changeChat(into, { note: [into.note, from.note].filter(Boolean).join('\n'), name: into.name || from.name, ...(into.contact ? {} : { contact: from.contact, contact_kind: from.contact_kind }) });
};

export interface Claimed { chat: ChatRow | null; /** The order is in the conversation. */ known: boolean; /** Just now, and nobody has worked on it yet. */ fresh: OrderRow | null }
/**
 * An order a browser says it sent becomes part of its conversation. The proof is the list it sent: whoever only guesses a number
 * does not know what is on it.
 */
export const claimOrder = async (chat: ChatRow | null, { number, list }: { number: string; list: string }, key: string, beginning: Beginning): Promise<Claimed> => {
    const order = await findOrder(number), codes = new Set(readList(list).map(i => i.code));
    if (!order || !order.items.some(l => codes.has(l.code))) return { chat, known: false, fresh: null };
    const begun = await unclaimed(number);
    const mine = chat ? (begun ? await joined(chat, begun, number) : chat) : begun ?? await beginChat({ key }, { ...beginning, city: beginning.city || order.city, contact: beginning.contact || order.customer });
    await letIn(mine, key);
    const { message, again } = await addMessage(mine, { side: 'customer', mark: markOfOrder(number), order_number: number });
    const teamWrote = !!begun && begun.last_side === 'team', news = !again && order.status === 'new' && !teamWrote;
    await changeChat(mine, { order_number: number, ...(!mine.contact ? reach(beginning.contact || order.customer) : {}), ...(!again ? lastWord(message, news, mine) : {}) });
    return { chat: mine, known: true, fresh: news ? order : null };
};

/** The conversation about an order, begun by the team when the customer has none yet. */
export const chatForOrder = async (number: string): Promise<ChatRow | null> => {
    const there = answered<ChatRow | null>(await supabase.from(CHATS).select('*').eq('order_number', number).order('last_at', { ascending: false }).limit(1).maybeSingle());
    if (there) return there;
    const [spoken] = answered<{ chat_id: string }[]>(await supabase.from(MESSAGES).select('chat_id').eq('order_number', number).limit(1));
    if (spoken) return chatById(spoken.chat_id);
    const [order] = await ordersBy([number]);
    if (!order) return null;
    const phone = /\+?\d[\d\s().-]{8,}\d/.exec(order.customer ?? '')?.[0] ?? '';
    const chat = await beginChat({ order: number }, { name: (order.customer ?? '').replace(phone, '').trim().slice(0, 80), contact: phone, city: order.city, shop: order.shop, language: order.language, source: order.history?.[0]?.from ?? null });
    const { message } = await addMessage(chat, { side: 'customer', mark: markOfOrder(number), order_number: number });
    return changeChat(chat, lastWord(message, false, chat));
};

// ---------- For the back office ----------

/** Everybody who waits for an answer, the longest first. An order somebody works on already waits for nothing here. */
export const waitingChats = async (): Promise<ChatRow[]> => {
    const all = answered<ChatRow[]>(await supabase.from(CHATS).select('*').not('waiting_since', 'is', null).order('waiting_since', { ascending: true }).limit(500));
    const orders = all.filter(c => c.last_order), open = new Set((await ordersBy(orders.flatMap(c => c.order_number ?? []))).filter(o => o.status === 'new').map(o => o.number));
    const settled = new Set(orders.filter(c => !open.has(c.order_number!)).map(c => c.id));
    if (settled.size > 0) orThrow((await supabase.from(CHATS).update({ waiting_since: null }).in('id', [...settled]).eq('last_order', true)).error);
    return all.filter(c => !settled.has(c.id));
};

export const asDesk = ({ secrets, push, told_at: _told, ...c }: ChatRow): DeskChat => ({ ...c, read_to: Number(c.read_to), opened: secrets.length > 0, notices: !!push });
