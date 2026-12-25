import { z } from 'zod';

/** Pages of the back office and buy requests of everybody. Shared by the forms and the server. */
export const PAGE_KINDS = ['guia', 'busco', 'tema'] as const;
export type PageKind = typeof PAGE_KINDS[number];

const line = (max: number) => z.string().transform(s => s.replace(/\s+/g, ' ').trim()).pipe(z.string().max(max));
const words = z.array(line(60)).max(12).transform(list => [...new Set(list.map(w => w.toLowerCase()).filter(Boolean))]);
export const PageInput = z.object({
    kind: z.enum(PAGE_KINDS),
    slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
    title: line(160).pipe(z.string().min(3)),
    description: line(320).default(''),
    body: z.string().max(40_000).default(''),
    faq: z.array(z.object({ q: line(200), a: line(900) })).max(12).transform(list => list.filter(f => f.q && f.a)).default([]),
    q: line(80).nullish().transform(s => s || null),
    words: words.default([]),
    max_price: z.number().positive().max(1e7).nullish().transform(n => n ?? null),
    goods: z.array(z.string().trim().toUpperCase().regex(/^[A-Z]{1,3}-\d{1,8}$/)).max(60).default([]),
    category: z.string().trim().max(60).nullish().transform(s => s || null),
    keyword: line(80).nullish().transform(s => s || null),
    status: z.enum(['draft', 'published']).default('draft'),
    /** Left out: now, once it is published. */
    publish_at: z.iso.datetime({ offset: true }).nullish().transform(s => s ?? null),
});
export type PageInput = z.infer<typeof PageInput>;

export const RequestInput = z.object({
    page: z.string().regex(/^[a-z0-9-]{1,80}$/).nullish(),
    q: line(80).pipe(z.string().min(2)),
    max_price: z.number().positive().max(1e7).nullish(),
    city: line(60).nullish(),
    contact: z.string().max(120).nullish(),
    /** Shown to sellers, without name or contact. */
    shown: z.boolean().default(true),
    source: line(130).nullish(),
    lang: z.enum(['es', 'en', 'zh']).default('es'),
});
