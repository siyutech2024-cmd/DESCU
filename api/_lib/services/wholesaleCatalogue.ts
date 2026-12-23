import { supabase } from '../db/supabase.js';
import { PUBLIC_COLUMNS, publicWholesale } from '../domain/wholesale.js';
import type { WholesaleProduct } from '../domain/wholesaleOrder.js';
import { isMissingTable } from './sellerAssistantService.js';

const MAX_PRODUCTS = 500;

/** What Mayoreo has on sale, public columns only. Without the table there is simply nothing on sale. */
export const readCatalogue = async (): Promise<WholesaleProduct[]> => {
    const { data, error } = await supabase.from('wholesale_products').select(PUBLIC_COLUMNS.join(', '))
        .eq('status', 'active')
        .order('in_stock', { ascending: false }).order('created_at', { ascending: false })
        .limit(MAX_PRODUCTS);
    if (error && !isMissingTable(error)) throw error;
    return ((data ?? []) as unknown as Record<string, unknown>[]).map(publicWholesale) as unknown as WholesaleProduct[];
};
