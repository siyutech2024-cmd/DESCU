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
    /** Other names for the pink words: what else the assistant thought it could be, and names it had before. */
    maybe: string[];
    /** The name was picked from those, not typed: it answers what is in the photos, and goes when they go. */
    picked: boolean;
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
    /** What name, text and price were read from: the photos, and the name if the person gave it (readingKey). */
    readFrom: string;
    /** What the person was looking at when they last wrote something by hand. */
    about: { photos: string; title: string } | null;
    /** The photos show this, but what the person wrote is about another thing: they are asked. */
    looksLike: string;
}

export const emptyDraft: Draft = {
    photos: [], title: '', said: '', maybe: [], picked: false, description: '', price: '', category: Category.Other, delivery: DeliveryType.Meetup, parcel: null, grade: '', place: null,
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
/** Text and price follow the photos, and the name when the person corrects it. */
export const readingKey = (d: Draft): string => photosKey(d.photos) + (isMine(d, 'title') ? `|${d.title.trim().toLowerCase()}` : '');
/** Read from these photos, whatever it was called then. */
export const readFromThese = (d: Draft): boolean => d.readFrom.split('|')[0] === photosKey(d.photos);

/** What the assistant writes from the photos. */
const READ = ['title', 'description', 'price', 'grade', 'category', 'delivery'] as const;
/** Without anything that was read from the photos. What the person wrote stays. */
export const withoutReading = (d: Draft): Draft => ({
    ...d,
    ...Object.fromEntries(READ.filter(k => !isMine(d, k)).map(k => [k, emptyDraft[k]])),
    said: '', maybe: [], ask: '', readFrom: '', looksLike: '', pricing: null, pricedFor: '', newPrice: null, factors: [], photoTips: [],
    // How fast to sell is a wish; the lowest price for the assistant belonged to the old price.
    ...(isMine(d, 'price') ? {} : { pace: d.pace ?? 'fair', assistant: { ...d.assistant, floor: null } }),
});
/** Another thing altogether: only the photos stay, and where the person hands things over. */
export const forOtherThing = (d: Draft): Draft =>
    withoutReading({ ...d, mine: d.mine.filter(k => k === 'place'), picked: false, note: '', parcel: null, pace: 'fair', about: null });

const WORDS = ['title', 'description', 'price', 'grade', 'note'] as const;
/** Something the person wrote or chose. */
export const byHand = (d: Draft, change: Partial<Draft>): Draft => {
    const next = { ...d, ...change, picked: d.picked && !('title' in change), mine: [...new Set([...d.mine, ...Object.keys(change) as (keyof Draft)[]])] };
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
/**
 * Another name, picked or typed. The ones it had stay at hand, for whoever changes their mind. When it is
 * the name of another thing, what the assistant wrote about the first one is gone at once.
 */
export const renamed = (d: Draft, title: string, picked = false): Draft => ({
    ...byHand(d, { title }),
    picked,
    ...(sameThing(d.title, title) ? {} : {
        ...(isMine(d, 'description') ? {} : { description: '' }),
        ...(isMine(d, 'price') ? {} : { price: '', assistant: { ...d.assistant, floor: null } }),
        ask: '', pricing: null, pricedFor: '', newPrice: null, factors: [], photoTips: [],
    }),
    maybe: [...new Set([d.title.trim(), ...d.maybe])].filter(name => name && name.toLowerCase() !== title.trim().toLowerCase()).slice(0, 3),
});

/** What the person wrote last was written with one of these photos in front of them. */
export const wroteAboutThese = (d: Draft): boolean => {
    const then = d.about?.photos.split(' ') ?? [];
    return d.photos.some(p => then.includes(mark(p)));
};
/** One photo taken away. With the last one goes everything that was read from it, and a picked name with its photos. */
export const withoutPhoto = (d: Draft, index: number): Draft => {
    const left = { ...d, photos: d.photos.filter((_, i) => i !== index) };
    const next = d.picked && !wroteAboutThese(left) ? { ...left, picked: false, mine: d.mine.filter(k => k !== 'title') } : left;
    return next.photos.length ? next : withoutReading(next);
};
/** The person wrote about something else than these photos show: before there was one, or about photos that are gone. */
export const isOtherThing = (d: Draft, seen: string): boolean =>
    !!d.about?.title && WORDS.some(k => isMine(d, k)) && !wroteAboutThese(d) && !sameThing(seen, d.about.title);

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
            maybe: Array.isArray(data.maybe) ? data.maybe : [],
            picked: data.picked === true,
            // Read when the assistant still named things at first glance: it looks again.
            readFrom: Array.isArray(data.maybe) ? data.readFrom ?? '' : '',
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
