import { z } from 'zod';
import { SHOP_TYPES } from './shops.js';
import { GROUP_IDS, categoryById, groupOf } from './wholesaleGroups.js';
import type { WholesaleProduct } from './wholesaleOrder.js';

/** Wholesale (Mayoreo): a catalogue of its own, separate from the second-hand listings. */

export { SHOP_TYPES } from './shops.js';
export type { PriceTier, ShopType } from './shops.js';

/** Tiers in ascending quantity; a bigger order can never cost more per piece. */
export const TiersSchema = z.array(z.object({
    min: z.coerce.number().int().positive().max(1_000_000),
    price: z.coerce.number().positive().max(1_000_000),
})).min(1).max(5)
    .transform(t => [...t].sort((a, b) => a.min - b.min))
    .refine(t => t.every((x, i) => i === 0 || (x.min > t[i - 1].min && x.price <= t[i - 1].price)), 'Each tier needs a higher quantity and a price that is not higher');

const text = (max: number) => z.string().trim().max(max);

export const WholesaleInputSchema = z.object({
    title_es: text(120).min(2),
    title_zh: text(120).default(''),
    description_es: text(600).default(''),
    note_zh: text(600).default(''),
    /** Chosen by hand; without it the name decides (wholesaleGroups.ts). */
    grp: z.enum(GROUP_IDS as [string, ...string[]]).nullable().default(null),
    /** The warehouse it leaves from, a bare number. */
    depot: z.string().trim().regex(/^[A-Za-z0-9-]{1,12}$/).nullable().default(null),
    /** Its number in the file it was imported from. */
    ref: text(60).nullable().default(null),
    shops: z.array(z.enum(SHOP_TYPES)).max(SHOP_TYPES.length).default([]),
    images: z.array(z.string().url().max(2000)).max(6).default([]),
    tiers: TiersSchema,
    /** Quantities go up in steps of this many pieces (an inner pack). */
    step: z.coerce.number().int().positive().max(100_000).default(1),
    box_units: z.coerce.number().int().positive().max(1_000_000).nullable().default(null),
    box_weight_kg: z.coerce.number().positive().max(10_000).nullable().default(null),
    floor_price: z.coerce.number().positive().max(1_000_000).nullable().default(null),
    in_stock: z.boolean().default(true),
    status: z.enum(['active', 'hidden']).default('active'),
});
export type WholesaleInput = z.infer<typeof WholesaleInputSchema>;

/** A row of the table, with everything that is internal. */
export interface StoredWholesale {
    id: string; code: string; title_es: string; title_zh: string; description_es: string; note_zh: string; shops: string[]; images: string[];
    tiers: { min: number; price: number }[]; step: number; box_units: number | null; box_weight_kg: number | null; floor_price: number | null;
    in_stock: boolean; status: 'active' | 'hidden'; created_at: string; updated_at?: string; grp?: string | null; depot?: string | null; ref?: string | null;
}

/** Columns a customer may see. floor_price and note_zh are internal and never leave the admin API. */
export const PUBLIC_COLUMNS = ['id', 'code', 'title_es', 'title_zh', 'description_es', 'images', 'tiers', 'step', 'box_units', 'box_weight_kg', 'in_stock'] as const;

/** The warehouse goods leave from: its own column, or "WH-11" in the internal note. Customers see the number, never the supplier. */
export const depotOf = (row: { depot?: unknown; note_zh?: unknown }): string | null =>
    (typeof row.depot === 'string' && row.depot) || /\bWH-0*(\d{1,3})\b/.exec(String(row.note_zh ?? ''))?.[1] || null;

export const publicWholesale = (row: Record<string, unknown>): WholesaleProduct => {
    const group = groupOf(row as Parameters<typeof groupOf>[0]);
    const shops = Array.isArray(row.shops) ? row.shops as string[] : [];
    return {
        ...Object.fromEntries(PUBLIC_COLUMNS.map(c => [c, row[c] ?? null])),
        category: group.category, group: group.id, depot: depotOf(row),
        // Nobody said which shops: those that usually sell this kind of thing.
        shops: shops.length > 0 ? shops : categoryById(group.category)?.shops ?? [],
    } as unknown as WholesaleProduct;
};
