import { useMemo } from 'react';
import type { Product } from '@/types';
import { useRegion } from '@/contexts/RegionContext';

/**
 * Local-market rule: outside "Global", only items priced in the region's currency are shown.
 * Search, category, sorting, distance limits and paging happen on the server (search_products).
 */
export const useProductFilters = (products: Product[]) => {
    const { region, currency } = useRegion();
    const filteredProducts = useMemo(
        () => (region === 'Global' ? products : products.filter(p => (p.currency || 'MXN') === currency)),
        [products, region, currency],
    );
    return { filteredProducts };
};
