import { nicePrice } from './usedPrice.js';

/**
 * Rules for the seller's assistant (the seller turns it on per listing and sets a minimum).
 *
 * What it may do alone: answer questions with what the listing says, and counter an offer at or
 * above the seller's minimum. What it never does: accept an offer, go below the minimum, or
 * reveal that a minimum exists. Prices are decided here by arithmetic, never by a language model.
 */

/** The assistant stays quiet this long after the seller writes in the chat themselves. */
export const SELLER_ACTIVE_MS = 12 * 60 * 60 * 1000;
/** Replies per conversation per day, so two bots can never keep each other busy. */
export const MAX_REPLIES_PER_DAY = 12;

/** Share of the room between the asking price and the minimum given up at each counter. */
const CONCESSIONS = [0.35, 0.7, 1];

export type OfferDecision =
    | { action: 'counter'; price: number }
    /** At or above the minimum (or no room left): the seller decides. */
    | { action: 'ask_seller' };

export const decideOffer = ({ asking, floor, offer, countersSoFar, currency = 'MXN' }: {
    asking: number; floor: number; offer: number; countersSoFar: number; currency?: string;
}): OfferDecision => {
    if (!(asking > 0) || !(floor > 0) || floor >= asking || offer >= floor) return { action: 'ask_seller' };
    if (countersSoFar >= CONCESSIONS.length) return { action: 'ask_seller' };
    const wanted = asking - (asking - floor) * CONCESSIONS[countersSoFar];
    // Rounding may not cross the minimum.
    const price = Math.min(asking, Math.max(floor, nicePrice(wanted, currency)));
    return price > offer ? { action: 'counter', price } : { action: 'ask_seller' };
};

export interface AssistantContext {
    enabled: boolean;
    now: number;
    /** Last message the seller typed themselves, in ms (null: never). */
    sellerWroteAt: number | null;
    repliesToday: number;
}

export const mayReply = ({ enabled, now, sellerWroteAt, repliesToday }: AssistantContext): boolean =>
    enabled && repliesToday < MAX_REPLIES_PER_DAY && (sellerWroteAt === null || now - sellerWroteAt >= SELLER_ACTIVE_MS);

export type ReplyLanguage = 'es' | 'en' | 'zh';

/** The first automatic message in a chat always says what it is. */
export const introduction = (sellerName: string, lang: ReplyLanguage): string => ({
    es: `Hola, soy el asistente de ${sellerName} en DESCU. `,
    en: `Hi, I'm ${sellerName}'s assistant on DESCU. `,
    zh: `你好，我是 ${sellerName} 在 DESCU 的助手。`,
})[lang];

const FORBIDDEN = [
    /https?:\/\//i, /www\./i, /\bwa\.me\b/i, /\bwhats?app\b/i, /@/,
    /\bclabe\b/i, /\btransfer(?:encia|ir)\b/i, /\bdep[oó]sit/i, /\boxxo\b/i, /银行|转账/,
    // Phone and account numbers: 8 or more digits with the usual separators.
    /\d(?:[\s().-]?\d){7,}/,
];

/**
 * Last check before a generated sentence is sent in the seller's name. Returns null (say nothing,
 * tell the seller instead) when it is empty, too long, moves the deal off DESCU, or names a price
 * other than the public one.
 */
export const checkedReply = (reply: unknown, { asking }: { asking: number }): string | null => {
    if (typeof reply !== 'string') return null;
    const text = reply.replace(/\s+/g, ' ').trim();
    if (text.length < 2 || text.length > 500) return null;
    if (FORBIDDEN.some(p => p.test(text))) return null;
    const money = [...text.matchAll(/(?:mx)?\$\s*([\d,.]+)|([\d,.]+)\s*(?:pesos|mxn|比索)/gi)]
        .map(m => Number((m[1] ?? m[2]).replace(/[.,]$/, '').replace(/,/g, '')));
    if (money.some(v => Number.isFinite(v) && Math.abs(v - asking) > 0.01)) return null;
    return text;
};
