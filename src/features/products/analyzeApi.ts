import { api, apiLines } from '@/lib/api/client';
import type { Language } from '@/types';
import type { UsedPrice } from '../../../api/_lib/domain/usedPrice';

/** What the photos show (POST /api/analyze, see api/_lib/controllers/aiController.ts). */
export interface ListingName {
    title: string;
    /** The title in a sentence: "Es un sillón de terciopelo". */
    said?: string;
    /** What else it could be, when the photos leave a doubt. */
    maybe?: string[];
    /** lowercase: electronics | furniture | clothing | books | sports | vehicles | real_estate | services | other */
    category: string;
    suggestedDeliveryType?: 'meetup' | 'shipping' | 'both';
    conditionGrade?: 'new' | 'like_new' | 'good' | 'fair' | null;
    /** What a buyer would want to know and the photos cannot show, as a question to the seller. */
    ask?: string;
}
/** What the item in the photos is worth used. */
export interface ListingWorth {
    suggestedPrice?: number;
    newPrice?: number | null;
    priceFactors?: { label: string; percent: number; seen: boolean }[];
    missingPhotos?: { what: string; why: string }[];
    pricing?: UsedPrice | null;
}
export type PhotoFinding =
    | ({ part: 'name'; failed?: undefined } & ListingName)
    | { part: 'text'; failed?: undefined; description: string }
    | ({ part: 'worth'; failed?: undefined } & ListingWorth)
    | { part: 'name' | 'text' | 'worth'; failed: true };

/** Smaller than this and the assistant takes frayed edges for tufts: worn trousers were "a blanket" at 700 pixels and trousers at 1100. */
const ENOUGH = 1100;
/** How much larger or smaller the longest side gets: small enough to leave a phone quickly, large enough to see details. */
export const readingScale = (longest: number, side: number): number =>
    (longest > side ? side / longest : longest < ENOUGH && side >= ENOUGH ? Math.min(2, ENOUGH / longest) : 1);

/** A copy for reading: it leaves a phone much faster than the photo of the listing. */
const readingCopy = (src: string, side: number): Promise<string> =>
    new Promise(resolve => {
        const img = new Image();
        img.onload = () => {
            const k = readingScale(Math.max(img.naturalWidth, img.naturalHeight), side);
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.naturalWidth * k);
            canvas.height = Math.round(img.naturalHeight * k);
            const g = canvas.getContext('2d');
            if (!g) { resolve(src); return; }
            g.imageSmoothingQuality = 'high';
            g.drawImage(img, 0, 0, canvas.width, canvas.height);
            const copy = canvas.toDataURL('image/jpeg', 0.78);
            resolve(k > 1 || copy.length < src.length ? copy : src);
        };
        img.onerror = () => resolve(src);
        img.src = src;
    });

export interface PhotoQuestion {
    language: Language;
    note?: string;
    currency?: string;
    /** What the seller calls it: text and price are about that. */
    named?: string;
    /** They named it with these photos in front of them, so there is nothing to doubt. */
    sure?: boolean;
}
/** Name, price and description of the item in the photos, each handed over as soon as it is known. */
export const readPhotos = async (photos: string[], { language, note = '', currency = 'MXN', named = '', sure = false }: PhotoQuestion, onFound: (found: PhotoFinding) => void): Promise<void> => {
    const [image, ...otherImages] = await Promise.all(photos.map((p, i) => readingCopy(p, i === 0 ? 1400 : 800)));
    await apiLines<PhotoFinding>('/api/analyze', { method: 'POST', body: { image, otherImages, language, note, named, sure, currency, stream: true }, auth: 'required' }, onFound);
};

/** Second-hand price for an item described in words. */
export const checkUsedPrice = (input: { title: string; conditionGrade?: string; currency: string; productId?: string }) =>
    api.post<{ pricing: UsedPrice | null; newPrice: number | null }>('/api/price-check', input, { auth: 'required' });
