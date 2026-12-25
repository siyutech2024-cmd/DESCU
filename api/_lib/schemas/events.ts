import { z } from 'zod';

/** What the page tells about a visit (src/lib/events.ts). Shared by the page and the server; every field has its limit. */
export const EVENT_NAMES = [
    'page', 'leave', 'tap', 'search', 'filter', 'seen', 'click', 'view', 'dwell', 'add', 'qty', 'remove', 'list', 'lead',
    'share', 'favorite', 'chat', 'offer', 'checkout', 'order', 'voice', 'language', 'proposal', 'request',
] as const;
export type EventName = typeof EVENT_NAMES[number];
export const SIDES = ['mayoreo', 'usado', 'site'] as const;
export type Side = typeof SIDES[number];

const text = (max: number) => z.string().max(400).transform(s => s.replace(/\p{Cc}+/gu, ' ').trim().slice(0, max)).optional();
const amount = z.number().finite().min(-1e9).max(1e9).optional();
/** Codes of wholesale goods and ids of listings, nothing else. */
const item = z.string().regex(/^(?:[A-Z]{1,3}-\d{1,9}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/);
const EventSchema = z.object({
    name: z.enum(EVENT_NAMES), side: z.enum(SIDES).default('site'),
    /** Milliseconds between when it happened and when it was sent. */
    ago: z.number().min(0).max(6 * 60 * 60_000).catch(0).default(0),
    path: text(120), surface: text(24), q: text(80), grp: text(60),
    items: z.array(item).max(100).optional(), pos: z.array(z.number().int().min(0).max(100_000)).max(100).optional(),
    n: amount, value: amount,
    extra: z.record(z.string().max(24), z.union([z.string().max(80), z.number(), z.boolean()])).refine(o => Object.keys(o).length <= 12).optional(),
});
export type SiteEvent = z.input<typeof EventSchema>;
export const BatchSchema = z.object({
    visitor: z.uuid(), visit: z.uuid(), lang: z.enum(['es', 'en', 'zh']).optional(), device: z.enum(['phone', 'tablet', 'computer', 'app']).optional(), source: text(130),
    /** One event that makes no sense does not cost the others. */
    events: z.array(z.unknown()).min(1).max(60).transform(list => list.flatMap(e => { const read = EventSchema.safeParse(e); return read.success ? [read.data] : []; })),
});
