import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { readPrices, setShippingPrices, shippingPrices, type ShippingPrices } from '../../../api/_lib/domain/shippingPrices';

/** What a parcel costs by its size, as set in the back office. The whole page calculates with the prices last heard. */
export const useShippingPrices = (enabled = true): ShippingPrices => {
    const { data } = useQuery({
        queryKey: ['shipping-prices'],
        enabled,
        staleTime: 60 * 60_000,
        gcTime: 24 * 60 * 60_000,
        queryFn: async () => {
            const { prices } = await api.get<{ prices: Record<string, unknown> }>('/api/shipping-prices');
            const read = readPrices(prices);
            setShippingPrices(read);
            return read;
        },
    });
    return data ?? shippingPrices();
};
