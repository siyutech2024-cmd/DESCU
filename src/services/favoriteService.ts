import { api } from '@/lib/api/client';

/**
 * The signed-in user's favourite product ids.
 * `userId` is kept for call-site compatibility; the API derives the user from the bearer token.
 * Throws when they could not be loaded: `[]` means that nothing is saved.
 */
export const getFavorites = async (_userId: string): Promise<string[]> => {
    const data = await api.get<{ productIds?: string[] }>('/api/users/favorites', { auth: 'required' });
    return Array.isArray(data?.productIds) ? data.productIds : [];
};

/** Toggle a favourite; resolves `true` when the product is now favourited, `false` when removed. Throws on failure. */
export const toggleFavorite = async (_userId: string, productId: string): Promise<boolean> => {
    const data = await api.post<{ favorited: boolean }>(
        `/api/users/favorites/${encodeURIComponent(productId)}/toggle`,
        undefined,
        { auth: 'required' }
    );
    return !!data?.favorited;
};
