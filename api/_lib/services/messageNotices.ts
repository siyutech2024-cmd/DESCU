import { supabase } from '../db/supabase.js';
import { goneUntil, isAfter } from '../domain/chatDeletion.js';
import { SYSTEM_SENDER } from '../domain/chatMessages.js';
import type { EventLang } from '../domain/orderEvents.js';
import { later } from '../lib/later.js';
import { isUuid, uuidsOf } from '../lib/uuid.js';
import { isMissing, otherOf, setMarks, type ConversationRow, type Mark } from './chatListService.js';
import { picturePath } from '../domain/pictureNames.js';
import { canMail, deliver, type Saying } from './noticeDelivery.js';

/** Telling somebody that a message is waiting: on their devices at once, by e-mail only when nobody has read it for a while. */
interface MessageRow { conversation_id: string; sender_id: string; text: string | null; content?: string | null; message_type: string | null; created_at: string }

const LANGS: EventLang[] = ['es', 'en', 'zh'];
const KINDS: Record<string, readonly [string, string, string]> = {
    images: ['Te mandó fotos', 'Sent you photos', '发来照片'],
    location: ['Te mandó una ubicación', 'Sent you a location', '发来位置'],
    meetup_time: ['Propone una cita', 'Suggests a meetup', '约你见面'],
    price_negotiation: ['Te hizo una oferta', 'Made you an offer', '给你出价'],
    price_negotiation_response: ['Contestó tu oferta', 'Answered your offer', '回复了出价'],
};
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const wordsOf = (m: MessageRow, i: number): string => {
    const kind = KINDS[m.message_type ?? 'text'];
    return kind ? kind[i] : cut((m.text ?? '').replace(/\s+/g, ' ').trim(), 160);
};

interface Listing { id: string; title: string | null; title_es: string | null; title_en: string | null; title_zh: string | null; seller_id: string | null; seller_name: string | null; images: string[] | null }
const LISTING = 'id, title, title_es, title_en, title_zh, seller_id, seller_name, images';
/** A seller is known by the name on the listing, everybody else by their own. */
const nameOf = (id: string, product: Listing | undefined, users: Map<string, string | null>): string =>
    (product?.seller_id === id ? product.seller_name : null) || users.get(id) || 'DESCU';
const namesOf = async (ids: string[]): Promise<Map<string, string | null>> =>
    new Map(((await supabase.from('users').select('id, name').in('id', ids)).data ?? []).map(u => [u.id as string, u.name as string | null]));

const BUTTON = ['Contestar', 'Answer', '去回复'] as const;

/** Right after a message was stored: to the browsers and the phone of the other person. */
export const tellNewMessage = ({ conversation, senderId, message }: { conversation: ConversationRow; senderId: string; message: MessageRow }): void => later('New message', async () => {
    const to = otherOf(conversation, senderId);
    if (!isUuid(to)) return;
    const [{ data: product }, users] = await Promise.all([
        supabase.from('products').select(LISTING).eq('id', conversation.product_id).maybeSingle(),
        namesOf([senderId]),
    ]);
    const title = nameOf(senderId, (product as Listing | null) ?? undefined, users);
    await deliver([{
        userId: to, kind: 'message', path: `/chat/${conversation.id}`, tag: `chat:${conversation.id}`, mail: false,
        say: Object.fromEntries(LANGS.map((l, i) => [l, { title, text: wordsOf(message, i), button: BUTTON[i] }])) as Saying,
    }]);
});

/** So long a message may wait before it is worth an e-mail. */
export const PATIENCE_MS = 10 * 60_000;
const LOOK_BACK_MS = 48 * 3_600_000;
const LINES = 5;

/**
 * Every ten minutes: one e-mail for each person with chats that nobody has read, and none about the same chat again until they
 * have read it. A chat where the person (or their assistant) wrote last is not waiting for them.
 */
export const mailWaiting = async (now = Date.now()): Promise<{ people: number; mailed: number }> => {
    if (!canMail()) return { people: 0, mailed: 0 };
    const { data, error } = await supabase.from('messages').select('conversation_id, sender_id, text, message_type, created_at')
        .eq('is_read', false).is('deleted_at', null).neq('sender_id', SYSTEM_SENDER)
        .gte('created_at', new Date(now - LOOK_BACK_MS).toISOString()).lt('created_at', new Date(now - PATIENCE_MS).toISOString())
        .order('created_at', { ascending: false }).limit(1000);
    if (error) throw error;
    const waiting = new Map<string, MessageRow[]>();
    for (const m of (data ?? []) as MessageRow[]) waiting.set(m.conversation_id, [...(waiting.get(m.conversation_id) ?? []), m]);
    if (waiting.size === 0) return { people: 0, mailed: 0 };

    const ids = [...waiting.keys()];
    const [chats, marksRes, newest] = await Promise.all([
        supabase.from('conversations').select('id, product_id, user1_id, user2_id, updated_at, deleted_by, deleted_at').in('id', ids),
        supabase.from('chat_marks').select('user_id, conversation_id, hidden_at, read_at, mailed_at').in('conversation_id', ids),
        supabase.from('messages').select('conversation_id, sender_id, created_at').in('conversation_id', ids).neq('sender_id', SYSTEM_SENDER)
            .order('created_at', { ascending: false }).limit(ids.length * 20),
    ]);
    if (chats.error) throw chats.error;
    if (marksRes.error && !isMissing(marksRes.error)) throw marksRes.error;
    if (newest.error) throw newest.error;
    const marks = new Map(((marksRes.data ?? []) as (Mark & { user_id: string })[]).map(m => [`${m.user_id} ${m.conversation_id}`, m]));
    const lastBy = new Map<string, string>();
    for (const m of newest.data ?? []) if (!lastBy.has(m.conversation_id)) lastBy.set(m.conversation_id, m.sender_id);

    const people = new Map<string, { chat: ConversationRow; messages: MessageRow[] }[]>();
    for (const chat of (chats.data ?? []) as ConversationRow[]) {
        const from = waiting.get(chat.id)![0].sender_id;
        if (from !== chat.user1_id && from !== chat.user2_id) continue;
        const to = otherOf(chat, from), mark = marks.get(`${to} ${chat.id}`);
        const messages = waiting.get(chat.id)!.filter(m => m.sender_id === from && isAfter(m.created_at, goneUntil(chat, to)));
        if (!isUuid(to) || messages.length === 0 || lastBy.get(chat.id) === to) continue;
        if (mark?.mailed_at && !(mark.read_at && isAfter(mark.read_at, mark.mailed_at))) continue;
        people.set(to, [...(people.get(to) ?? []), { chat, messages }]);
    }
    if (people.size === 0) return { people: 0, mailed: 0 };
    for (const list of people.values()) list.sort((a, b) => Date.parse(b.messages[0].created_at) - Date.parse(a.messages[0].created_at));

    const all = [...people.values()].flat();
    const [products, users] = await Promise.all([
        supabase.from('products').select(LISTING).in('id', uuidsOf(all.map(x => x.chat.product_id))).then(r => new Map(((r.data ?? []) as Listing[]).map(p => [p.id, p]))),
        namesOf([...new Set(all.map(x => x.messages[0].sender_id))]),
    ]);
    let mailed = 0;
    for (const [to, list] of people) {
        const thing = (x: typeof list[number]) => products.get(x.chat.product_id);
        const from = (x: typeof list[number]) => nameOf(x.messages[0].sender_id, thing(x), users);
        const one = list.length === 1 ? list[0] : null;
        const say = Object.fromEntries(LANGS.map((l, i) => [l, one
            ? { title: [`${from(one)} te escribió`, `${from(one)} wrote to you`, `${from(one)} 给你发了消息`][i], text: wordsOf(one.messages[0], i), button: BUTTON[i] }
            : { title: [`${list.length} personas esperan tu respuesta`, `${list.length} people are waiting for you`, `有 ${list.length} 个人在等你回复`][i], text: '', button: ['Ver mis mensajes', 'See my messages', '查看消息'][i] },
        ])) as Saying;
        const report = await deliver([{
            userId: to, kind: 'message_waiting', path: one ? `/chat/${one.chat.id}` : '/chat', tag: `waiting:${list.map(x => x.chat.id).sort().join()}`.slice(0, 200), push: false, mail: true, say,
            product: one ? thing(one)?.title : null, image: one && thing(one)?.images?.length ? `https://descu.ai${picturePath(one.chat.product_id, null, 'small')}` : null,
            lines: one ? undefined : lang => list.slice(0, LINES).map(x => `${from(x)}: ${wordsOf(x.messages[0], LANGS.indexOf(lang))}`),
        }]);
        mailed += report.mailed;
        // One that could not be sent is tried again; one that this person does not want counts as said.
        if (!report.full && report.failed.length === 0) await setMarks(to, list.map(x => x.chat.id), { mailed_at: new Date(now).toISOString() });
    }
    return { people: people.size, mailed };
};
