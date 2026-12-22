import { api } from '@/lib/api/client';
import type { Language } from '@/types';
import type { UsedPrice } from '../../../api/_lib/domain/usedPrice';

/** What the photos show (POST /api/analyze, see api/_lib/controllers/aiController.ts). */
export interface ListingWords {
    title: string;
    description: string;
    /** lowercase: electronics | furniture | clothing | books | sports | vehicles | real_estate | services | other */
    category: string;
    suggestedDeliveryType?: 'meetup' | 'shipping' | 'both';
    conditionGrade?: 'new' | 'like_new' | 'good' | 'fair' | null;
}
/** What the item in the photos is worth used. */
export interface ListingWorth {
    suggestedPrice?: number;
    newPrice?: number | null;
    priceFactors?: { label: string; percent: number; seen: boolean }[];
    missingPhotos?: { what: string; why: string }[];
    pricing?: UsedPrice | null;
}

const analyze = <T>(part: 'words' | 'price') => ([image, ...otherImages]: string[], language: Language, note = '', currency = 'MXN') =>
    api.post<T>('/api/analyze', { image, language, otherImages, note, currency, part }, { auth: 'required' });
/** The AI key lives server-side only. Both can be asked for at the same time. */
export const describePhotos = analyze<ListingWords>('words');
export const pricePhotos = analyze<ListingWorth>('price');

/** Second-hand price for an item described in words. */
export const checkUsedPrice = (input: { title: string; conditionGrade?: string; currency: string; productId?: string }) =>
    api.post<{ pricing: UsedPrice | null; newPrice: number | null }>('/api/price-check', input, { auth: 'required' });
