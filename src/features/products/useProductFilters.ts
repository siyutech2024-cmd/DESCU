import { useMemo } from 'react';
import type { Coordinates, Product } from '@/types';
import { useRegion } from '@/contexts/RegionContext';


/**
 * Display-side shaping of the feed. Search, category, sorting and paging happen on the
 * server (search_products); this only adds the distance shown on each card and applies
 * the region's currency rule (to be replaced by the market model in phase 3).
 */
export const useProductFilters = (products: Product[], origin: Coordinates | null) => {
    const { region, currency: regionCurrency } = useRegion();

    const filteredProducts = useMemo(() => {
        let list = products;
        // Local-market rule: outside "Global", only show items priced in the region's currency.
        if (region !== 'Global') list = list.filter(p => (p.currency || 'MXN') === regionCurrency);
        if (!origin) return list;
        return list;
    }, [products, origin, region, regionCurrency]);

    return { filteredProducts };
};
