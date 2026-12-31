import { phoneShown } from './contact.js';
import type { OrderStatus } from './wholesaleOrders.js';

/**
 * Wholesale customer service on the site: customers write from any page of Mayoreo without an account, the team answers in the
 * back office. The page, the back office and the server read the same from here.
 */

export type ChatLang = 'es' | 'en' | 'zh';
export type ChatSide = 'customer' | 'team';

/** What a browser keeps to find its conversation again. The server only keeps a fingerprint of it. */
export const CHAT_KEY = /^[A-Za-z0-9_-]{43}$/;
export const MAX_TEXT = 2000;

/** An order as the conversation shows it. */
export interface ChatOrder {
    number: string; status: OrderStatus; products: number; pieces: number;
    /** Without shipping. */ goods: number; /** Null: nobody has said yet. */ shipping: number | null; total: number;
    replaced_by: string | null; parcels: { carrier: string; tracking: string }[];
}
export interface ChatMessage {
    id: number; side: ChatSide; text: string; at: string;
    /** Its address, good for a day. */ photo: string | null;
    /** Code of the product the customer was looking at. */ about: string | null;
    /** The message is this order. */ order: string | null;
}
/** What the customer's browser hears when it asks for news. */
export interface ChatNews {
    /** Made just now: the browser has to keep it. */ key?: string;
    /** There is no conversation (any more) for the key it sent. */ gone?: boolean;
    messages: ChatMessage[]; orders: ChatOrder[];
    /** Answers the customer has not seen. */ unread: number;
    /** Where the customer hears of an answer: what they left, and whether their browser takes notices. */
    contact: string; notices: boolean; publicKey: string | null;
    /** The order it asked about is in the conversation. */ known?: boolean;
}

/** The same message for the team. */
export interface DeskMessage extends ChatMessage { /** In Chinese. */ zh: string | null }
export interface DeskChat {
    id: string; order_number: string | null; name: string; contact: string; contact_kind: 'whatsapp' | 'email' | null; city: string; shop: string | null; note: string;
    language: ChatLang; source: string | null; status: 'open' | 'closed'; waiting_since: string | null; last_text: string; last_zh: string | null; last_side: ChatSide | null; last_order: boolean; last_at: string;
    read_to: number; seen_at: string | null; created_at: string;
    /** A browser of the customer has this conversation. */ opened: boolean;
    /** The customer is told of answers with the page closed. */ notices: boolean;
}

const CHINESE = /[\u3400-\u9fff]/;
export const hasChinese = (text: string): boolean => CHINESE.test(text);
/** Nothing in it that a translation could change: a number, a link, a smile. */
export const saysNothing = (text: string): boolean => !/\p{L}{2,}/u.test(text.replace(/https?:\/\/\S+/g, ''));

const numbersIn = (text: string): string[] => (text.match(/\d[\d.,]*/g) ?? []).map(n => n.replace(/[.,]+$/, '').replace(/,(?=\d{3}(?:\D|$))/g, ''));
/** Whether every number of the original is in the translation: a price must never change on the way. */
export const keepsNumbers = (from: string, to: string): boolean => {
    const there = numbersIn(to);
    return numbersIn(from).every(n => { const at = there.indexOf(n); if (at < 0) return false; there.splice(at, 1); return true; });
};

/** One line for the list. */
export const lineOf = (m: Pick<ChatMessage, 'text'> & { photo: unknown; order: string | null }): string =>
    m.text.replace(/\s+/g, ' ').trim().slice(0, 160) || (m.photo ? '📷' : m.order ? `Pedido ${m.order}` : '');

/** The customer has the page open right now: the page asks for news well within this time, and says so when it is put away. */
export const HERE = 75_000;
export const isHere = (seenAt: string | null, now = Date.now()): boolean => !!seenAt && now - Date.parse(seenAt) < HERE;

/** How the team tells customers apart. */
export const nameOf = (c: Pick<DeskChat, 'name' | 'contact' | 'contact_kind' | 'order_number' | 'city'>, nobody: string): string =>
    c.name || (c.contact_kind === 'whatsapp' ? phoneShown(c.contact) : c.contact) || c.order_number || c.city || nobody;
