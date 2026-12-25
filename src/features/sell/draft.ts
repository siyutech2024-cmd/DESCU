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
    assistant: AssistantDraft;
}

export const emptyDraft: Draft = {
    photos: [], title: '', said: '', description: '', price: '', category: Category.Other, delivery: DeliveryType.Meetup, parcel: null, grade: '', place: null,
    note: '', pace: 'fair', pricing: null, pricedFor: '', newPrice: null, factors: [], photoTips: [],
    assistant: { enabled: false, floor: null, negotiate: true, answer: true, meetup: '' },
};

export const draftIsEmpty = (d: Draft) => d.photos.length === 0 && !d.title.trim() && !d.note.trim() && !d.price;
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

/** Reads a stored draft, including ones written by the previous version of the form. */
export const parseDraft = (raw: string | null): Draft | null => {
    try {
        const data = JSON.parse(raw || 'null');
        if (!data || !Array.isArray(data.photos) || !data.photos.every((p: unknown) => typeof p === 'string' && /^data:image\/(jpeg|webp);base64,/.test(p))) return null;
        const old = data.condition === 'new' ? 'new' : data.condition === 'used' ? 'good' : '';
        return {
            ...emptyDraft, ...data,
            grade: ['new', 'like_new', 'good', 'fair'].includes(data.grade) ? data.grade : old,
            factors: Array.isArray(data.factors) ? data.factors : [],
            photoTips: Array.isArray(data.photoTips) ? data.photoTips : [],
            assistant: { ...emptyDraft.assistant, ...(data.assistant ?? {}) },
        };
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
