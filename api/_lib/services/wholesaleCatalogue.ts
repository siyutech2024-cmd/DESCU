import { supabase } from '../db/supabase.js';
import { PUBLIC_COLUMNS, publicWholesale } from '../domain/wholesale.js';
import type { WholesaleProduct } from '../domain/wholesaleOrder.js';
import { isMissingTable } from './sellerAssistantService.js';

const PAGE = 1000;
const MAX_PRODUCTS = 5000;

/** Every row of a query, page by page: the database answers with a thousand at most. */
export const allRows = async <T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { code?: string } | null }>): Promise<{ rows: T[]; error: { code?: string } | null }> => {
    const rows: T[] = [];
    while (rows.length < MAX_PRODUCTS) {
        const { data, error } = await page(rows.length, rows.length + PAGE - 1);
        if (error) return { rows, error };
        const got = (data ?? []) as T[];
        rows.push(...got);
        if (got.length < PAGE) break;
    }
    return { rows, error: null };
};

/** What Mayoreo has on sale, public columns only. Without the table there is simply nothing on sale. */
export const readCatalogue = async (): Promise<WholesaleProduct[]> => {
    const { rows, error } = await allRows<Record<string, unknown>>((from, to) => supabase.from('wholesale_products').select(PUBLIC_COLUMNS.join(', '))
        .eq('status', 'active')
        .order('in_stock', { ascending: false }).order('created_at', { ascending: false }).order('code')
        .range(from, to));
    if (error && !isMissingTable(error)) throw error;
    return rows.map(publicWholesale) as unknown as WholesaleProduct[];
};
