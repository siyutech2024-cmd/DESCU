import { supabase } from '../db/supabase.js';
import { PARCELS, readPrices, setShippingPrices, shippingPrices, type ShippingPrices } from '../domain/shippingPrices.js';

/** The shipping prices stand in the settings (admin panel); each server looks there at most once a minute. */
const TTL_MS = 60_000;
let readAt = 0;
export const priceKey = (parcel: string): string => `shipping_fee_${parcel}`;

/** `fresh`: before an amount is written down. Without an answer the last known prices stay in force. */
export const loadShippingPrices = async (fresh = false): Promise<ShippingPrices> => {
    if (!fresh && Date.now() - readAt < TTL_MS) return shippingPrices();
    try {
        const { data, error } = await supabase.from('system_settings').select('setting_key, setting_value').in('setting_key', PARCELS.map(priceKey));
        if (error) throw new Error(error.message);
        readAt = Date.now();
        const said = new Map((data ?? []).map(r => [r.setting_key as string, r.setting_value]));
        setShippingPrices(readPrices(Object.fromEntries(PARCELS.map(p => [p, said.get(priceKey(p))]))));
    } catch (err) {
        console.error('[Shipping prices]', (err as Error)?.message ?? err);
    }
    return shippingPrices();
};
