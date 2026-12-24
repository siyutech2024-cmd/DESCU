import { z } from 'zod';
import { SHOP_TYPES } from './shops.js';
import { GROUP_IDS } from './wholesaleGroups.js';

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
    /** Pieces inside one unit: a card with 4 clips. The price is for the unit. */
    pack: z.coerce.number().int().positive().max(100_000).nullable().default(null),
    /** Where the supplier's file has it: helps to find its group. */
    filed: text(300).default(''),
    /** The supplier's file says these are one design in several sizes or colours. */
    family: text(60).nullable().default(null),
    /** Why somebody has to decide before customers see it. */
    doubt: text(300).default(''),
    /** What one unit costs at the supplier, who that is and what it is called there. Internal. */
    cost: z.coerce.number().min(0).max(1_000_000).nullable().default(null),
    supplier: text(120).default(''),
    supplier_sku: text(120).default(''),
});
export type WholesaleInput = z.infer<typeof WholesaleInputSchema>;

/** A row of the table, with everything that is internal. */
export interface StoredWholesale {
    id: string; code: string; title_es: string; title_zh: string; description_es: string; note_zh: string; shops: string[]; images: string[];
    tiers: { min: number; price: number }[]; step: number; box_units: number | null; box_weight_kg: number | null; floor_price: number | null;
    in_stock: boolean; status: 'active' | 'hidden'; created_at: string; updated_at?: string; grp?: string | null; depot?: string | null; ref?: string | null;
    pack?: number | null; filed?: string; family?: string | null; doubt?: string; cost?: number | null; supplier?: string; supplier_sku?: string;
}
