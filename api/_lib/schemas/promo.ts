import { z } from 'zod';
import { cleanLink, isCollector } from '../domain/promo.js';

/** One promotion as the back office writes it down. Shared by its form and the server. */
const line = (min: number, max: number) => z.string().transform(s => s.replace(/\s+/g, ' ').trim()).pipe(z.string().min(min).max(max));
const day = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).refine(s => { const t = Date.parse(`${s}T12:00:00Z`); return !Number.isNaN(t) && new Date(t).toISOString().startsWith(s); });
const link = z.string().trim().max(1500).refine(s => { try { return new URL(s).protocol === 'https:'; } catch { return false; } }).refine(s => !isCollector(s));

export const PromoInput = z.object({
    /** Left out: a new one, unless there is one with the same link already. */
    id: z.string().regex(/^[a-z0-9-]{1,60}$/).optional(),
    name: line(3, 120), shop: line(2, 40),
    url: link.transform(cleanLink),
    image: z.union([z.literal('').transform(() => null), link]).nullish().transform(s => s ?? null),
    price: z.number().min(0).max(1e7),
    was: z.number().positive().max(1e7).nullish().transform(n => n ?? null),
    ends: day.nullish().transform(s => s ?? null),
    /** Left out: today. */
    seen: day.nullish().transform(s => s ?? null),
    goods: z.array(z.string().trim().toUpperCase().regex(/^[A-Z]{1,3}-\d{1,8}$/)).max(12).transform(list => [...new Set(list)]).default([]),
    q: line(0, 80).nullish().transform(s => s || null),
    over: z.boolean().default(false),
});
export type PromoInput = z.infer<typeof PromoInput>;
export const PromosInput = z.object({ promos: z.array(PromoInput).min(1).max(50) });
