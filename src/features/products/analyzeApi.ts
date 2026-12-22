import { api } from '@/lib/api/client';
import type { Language } from '@/types';
import type { UsedPrice } from '../../../api/_lib/domain/usedPrice';

/** Shape returned by POST /api/analyze (see api/_lib/controllers/aiController.ts). */
export interface ProductAnalysis {
    title: string;
    description: string;
    /** lowercase: electronics | furniture | clothing | books | sports | vehicles | real_estate | services | other */
    category: string;
    suggestedPrice?: number;
    suggestedDeliveryType?: 'meetup' | 'shipping' | 'both';
    itemName?: string;
    conditionGrade?: 'new' | 'like_new' | 'good' | 'fair' | null;
    newPrice?: number | null;
    priceFactors?: { label: string; percent: number; seen: boolean }[];
    missingPhotos?: { what: string; why: string }[];
    pricing?: UsedPrice | null;
}

/** Ask the backend to describe a product from its photos. The AI key lives server-side only. */
export const analyzeProductImage = (image: string, language: Language, otherImages: string[] = [], note = '', currency = 'MXN') =>
    api.post<ProductAnalysis>('/api/analyze', { image, language, otherImages, note, currency }, { auth: 'required' });

/** Second-hand price for an item described in words. */
export const checkUsedPrice = (input: { title: string; conditionGrade?: string; currency: string; productId?: string }) =>
    api.post<{ pricing: UsedPrice | null; newPrice: number | null }>('/api/price-check', input, { auth: 'required' });
