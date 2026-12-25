import { Category, DeliveryType } from '@/types';
import type { PlaceValue } from '@/features/location/mapLinks';
import type { Parcel } from '../../../api/_lib/domain/shippingPrices';
import type { UsedPrice } from '../../../api/_lib/domain/usedPrice';
import { guestDraft } from '@/features/products/listingDraft';
import type { Pace, PriceFactor } from './priceAdvice';

export type Grade = 'new' | 'like_new' | 'good' | 'fair';

export interface AssistantDraft { enabled: boolean; floor: number | null; negotiate: boolean; answer: boolean; meetup: string }

/** A listing in the making. Kept on the device after every change, so leaving loses nothing. */
export interface Draft {
    photos: string[];
    title: string;
    /** The title in a sentence, as the assistant put it: "Es un sillón de terciopelo". */
    said: string;
    description: string;
    price: string;
    category: Category;
    delivery: DeliveryType;
    /** How big the parcel is, asked only while that changes what shipping costs. */
    parcel: Parcel | null;
    grade: Grade | '';
    place: PlaceValue | null;
    /** Something the photos cannot show, in the seller's words. */
    note: string;
    pace: Pace | null;
    pricing: UsedPrice | null;
    /** What the price above was worked out for. */
    pricedFor: string;
    newPrice: number | null;
    factors: PriceFactor[];
    photoTips: { what: string; why: string }[];
    /** What a buyer of this thing would ask and the photos cannot answer, as a question to the seller. */
    ask: string;
    assistant: AssistantDraft;
    /** What the person wrote or chose: the assistant never writes over it. Everything else follows the photos. */
    mine: (keyof Draft)[];
    /** The photos that name, text and price were read from (photosKey). */
    readFrom: string;
    /** What the person was looking at when they last wrote something by hand. */
    about: { photos: string; title: string } | null;
    /** The photos show this, but what the person wrote is about another thing: they are asked. */
    looksLike: string;
}

export const emptyDraft: Draft = {
    photos: [], title: '', said: '', description: '', price: '', category: Category.Other, delivery: DeliveryType.Meetup, parcel: null, grade: '', place: null,
    note: '', pace: 'fair', pricing: null, pricedFor: '', newPrice: null, factors: [], photoTips: [], ask: '',
    assistant: { enabled: false, floor: null, negotiate: true, answer: true, meetup: '' },
    mine: [], readFrom: '', about: null, looksLike: '',
};

export const draftIsEmpty = (d: Draft) => d.photos.length === 0 && !d.title.trim() && !d.note.trim() && !d.price;

// ---------- Which photos the words are about ----------

const mark = (photo: string) => `${photo.length}.${photo.slice(-24)}`;
/** The same for the same photos in any order. */
export const photosKey = (photos: string[]): string => photos.map(mark).sort().join(' ');

/** The person filled this in. Something they emptied again is free for the assistant. */
export const isMine = (d: Draft, k: keyof Draft): boolean => d.mine.includes(k) && (typeof d[k] !== 'string' || !!(d[k] as string).trim());
/** What the assistant writes from the photos. */
const READ = ['title', 'description', 'price', 'grade', 'category', 'delivery'] as const;
/** Without anything that was read from the photos. What the person wrote stays. */
export const withoutReading = (d: Draft): Draft => ({
    ...d,
    ...Object.fromEntries(READ.filter(k => !isMine(d, k)).map(k => [k, emptyDraft[k]])),
    said: '', ask: '', readFrom: '', looksLike: '', pricing: null, pricedFor: '', newPrice: null, factors: [], photoTips: [],
    // How fast to sell is a wish; the lowest price for the assistant belonged to the old price.
    ...(isMine(d, 'price') ? {} : { pace: d.pace ?? 'fair', assistant: { ...d.assistant, floor: null } }),
});
/** Another thing altogether: only the photos stay, and where the person hands things over. */
export const forOtherThing = (d: Draft): Draft =>
    withoutReading({ ...d, mine: d.mine.filter(k => k === 'place'), note: '', parcel: null, pace: 'fair', about: null });
/** One photo taken away. With the last one goes everything that was read from it. */
export const withoutPhoto = (d: Draft, index: number): Draft => {
    const photos = d.photos.filter((_, i) => i !== index);
    return { ...(photos.length ? d : withoutReading(d)), photos };
};

const WORDS = ['title', 'description', 'price', 'grade', 'note'] as const;
/** Something the person wrote or chose. */
export const byHand = (d: Draft, change: Partial<Draft>): Draft => {
    const next = { ...d, ...change, mine: [...new Set([...d.mine, ...Object.keys(change) as (keyof Draft)[]])] };
    return WORDS.some(k => k in change) ? { ...next, looksLike: '', about: { photos: photosKey(d.photos), title: next.title.trim() } } : next;
};

/** Words that say nothing about what a thing is. */
const VAGUE = new Set(('para con sin por del los las una unos unas the and for with from negro negra blanco blanca rojo roja azul verde gris rosa amarillo amarilla cafe marron beige morado '
    + 'black white red blue green gray grey pink yellow brown purple grande chico chica pequeno pequena mediano mediana big small large medium talla size color juego set par pair piezas pieza pieces '
    + 'marca brand nuevo nueva usado usada new used 黑色 白色 红色 蓝色 绿色 灰色 粉色 黄色 棕色 米色 紫色 二手 全新 一个 一套 小号 大号').split(' '));
const things = (text: string): string[] => {
    const plain = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const pairs = (plain.match(/[\u4e00-\u9fff]{2,}/g) ?? []).flatMap(run => Array.from({ length: run.length - 1 }, (_, i) => run.slice(i, i + 2)));
    return [...(plain.match(/[a-z0-9]{3,}/g) ?? []), ...pairs].filter(w => !VAGUE.has(w));
};
/** "Bici roja" and "Bicicleta Trek" may be one thing; "Control de Xbox" and "Edredón de retazos" are not. */
export const sameThing = (a: string, b: string): boolean => {
    const other = things(b), alike = (x: string, y: string) => x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x)));
    const own = things(a);
    return !own.length || !other.length || own.some(x => other.some(y => alike(x, y)));
};
/** All the photos the person wrote about are gone, and the new ones show something else. */
export const isOtherThing = (d: Draft, seen: string): boolean => {
    if (!d.about?.photos || !d.about.title || !WORDS.some(k => isMine(d, k))) return false;
    const then = d.about.photos.split(' ');
    return !d.photos.some(p => then.includes(mark(p))) && !sameThing(seen, d.about.title);
};

export const pricingKey = (d: Pick<Draft, 'title' | 'grade'>) => `${d.title.trim().toLowerCase()}|${d.grade}`;
/**
 * "Es un sillón de terciopelo" with the title "Sillón de terciopelo" → ["Es un ", "sillón de terciopelo"].
 * null when the sentence is about another title, for example after the seller corrected it.
 */
export const splitSaid = (said: string, title: string): [string, string] | null => {
    const sentence = said.trim().replace(/[.。]$/, ''), name = title.trim();
    const at = sentence.length - name.length;
    const lead = sentence.slice(0, Math.max(0, at)).replace(/'/g, '’');
    if (!name || !/^(?:(?:es|son|it’s|they’re|this is|these are)(?: [^ ]+){0,3} |这是[^ ]{0,3})$/i.test(lead) || sentence.slice(at).toLowerCase() !== name.toLowerCase()) return null;
    return [lead, sentence.slice(at)];
};
export const validPrice = (price: string) => /^\d+(?:\.\d{1,2})?$/.test(price) && Number(price) > 0 && Number(price) <= 1e8;

/** Drafts from before 25 December 2026 do not say who wrote what. A title that is word for word the assistant's is not the person's. */
const guessMine = (d: Draft): (keyof Draft)[] => (splitSaid(d.said, d.title)
    ? (['price', 'note'] as const).filter(k => (k === 'note' || d.pace === null) && !!d[k])
    : [...WORDS.filter(k => !!d[k]), ...(draftIsEmpty(d) ? [] : (['category', 'delivery'] as const))]);

/** Reads a stored draft, including ones written by the previous version of the form. */
export const parseDraft = (raw: string | null): Draft | null => {
    try {
        const data = JSON.parse(raw || 'null');
        if (!data || !Array.isArray(data.photos) || !data.photos.every((p: unknown) => typeof p === 'string' && /^data:image\/(jpeg|webp);base64,/.test(p))) return null;
        const old = data.condition === 'new' ? 'new' : data.condition === 'used' ? 'good' : '';
        const draft: Draft = {
            ...emptyDraft, ...data,
            grade: ['new', 'like_new', 'good', 'fair'].includes(data.grade) ? data.grade : old,
            factors: Array.isArray(data.factors) ? data.factors : [],
            photoTips: Array.isArray(data.photoTips) ? data.photoTips : [],
            assistant: { ...emptyDraft.assistant, ...(data.assistant ?? {}) },
        };
        if (Array.isArray(data.mine)) return draft;
        const mine = guessMine(draft);
        return { ...draft, mine, about: mine.length && draft.photos.length ? { photos: photosKey(draft.photos), title: draft.title.trim() } : null };
    } catch {
        return null;
    }
};

const storageFor = (key: string): Storage => (key === guestDraft ? sessionStorage : localStorage);
export const loadDraft = (key: string): Draft => {
    try { return parseDraft(storageFor(key).getItem(key)) ?? emptyDraft; } catch { return emptyDraft; }
};
/** false when the browser refuses to keep it (full or blocked storage). */
export const storeDraft = (key: string, draft: Draft): boolean => {
    try {
        if (draftIsEmpty(draft)) storageFor(key).removeItem(key);
        else storageFor(key).setItem(key, JSON.stringify(draft));
        return true;
    } catch {
        return false;
    }
};
