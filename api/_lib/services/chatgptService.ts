import type { Request } from 'express';
import { waitUntil } from '@vercel/functions';
import { supabase } from '../db/supabase.js';
import { allRows, goodsBy } from './wholesaleCatalogue.js';

/**
 * ChatGPT as a way to DESCU, for the numbers of the back office. Who comes from there is among the visitors already: their events say so
 * in `source` (src/lib/cameFrom.ts). What goes before, only the server sees: somebody takes a short address to ChatGPT (`open`), and ChatGPT
 * reads a page for the person it is talking to (`read`). These are rows of the same table, of the side `gpt` and without a visitor, so that
 * no other number counts them. The plugin is not among them: it promises to store nothing, and it keeps that promise.
 */
const SIDE = 'gpt', TABLE = 'site_events';
type Sign = 'open' | 'read';
const MISSING = new Set(['42P01', 'PGRST205']);

const note = (name: Sign, path: string, extra: Record<string, string> = {}): void => {
    const work = Promise.resolve(supabase.from(TABLE).insert({ name, side: SIDE, path: path.slice(0, 120), extra }))
        .then(({ error }) => { if (error && !MISSING.has(String(error.code))) console.error('[chatgpt] noting:', error.message); }, () => undefined);
    try { waitUntil(work); } catch { /* outside Vercel the promise simply runs */ }
};
type Asked = { headers?: Record<string, unknown> };
const header = (req: Asked, name: string) => { const v = req.headers?.[name]; return typeof v === 'string' ? v : ''; };

/** Previews of a link are not people. */
const MACHINE = /bot|crawl|spider|slurp|preview|headless|facebookexternalhit|^whatsapp|telegram|curl|python|axios|monitor|chatgpt-user/i;
/** /chatgpt or /chatgpt/{shop} was taken; `from` is the site the link stood on. */
export const noteOpened = (req: Request): void => {
    if (MACHINE.test(header(req, 'user-agent')) || header(req, 'purpose') === 'prefetch' || header(req, 'sec-purpose').startsWith('prefetch')) return;
    let from = '';
    try { from = new URL(header(req, 'referer')).hostname.replace(/^(www|m|l|lm)\./, '').slice(0, 60); } catch { /* typed in, or an app */ }
    note('open', req.path.replace(/\/+$/, ''), { ...(from ? { from } : {}) });
};
/** ChatGPT reads a page because somebody asked it something; its index and its training have crawlers of other names. Answers kept by Vercel do not pass here, so there are more. */
export const noteRead = (req: Asked, path: string): void => { if (/\bChatGPT-User\b/i.test(header(req, 'user-agent'))) note('read', path); };

// ---------- the report ----------

const ZONE = 'America/Mexico_City';
const dayOf = (at: string | Date) => new Date(at).toLocaleDateString('en-CA', { timeZone: ZONE });
interface Row { at: string; name: string; visitor: string | null; visit: string | null; path: string | null; items: string[] | null; source: string | null }
const LOOKED = new Set(['click', 'view']), LISTED = new Set(['add', 'favorite']), ASKED = new Set(['lead', 'chat', 'checkout']);
const most = <T extends object>(by: Map<string, T>, size: (t: T) => number, many = 30): (T & { id: string })[] => [...by].map(([id, t]) => ({ ...t, id })).sort((a, b) => size(b) - size(a) || a.id.localeCompare(b.id)).slice(0, many);
const times = (rows: Row[], of: (r: Row) => string) => { const by = new Map<string, { times: number }>(); for (const r of rows) { const k = of(r), x = by.get(k); if (x) x.times += 1; else by.set(k, { times: 1 }); } return most(by, x => x.times).map(({ id, times: n }) => ({ name: id, times: n })); };

const readRows = async (narrow: 'people' | 'signs', since: string): Promise<Row[]> => {
    const { rows, error } = await allRows<Row>((from, to) => {
        const q = supabase.from(TABLE).select('at, name, visitor, visit, path, items, source').gte('at', since);
        return (narrow === 'people' ? q.ilike('source', '%chatgpt%') : q.eq('side', SIDE)).order('id').range(from, to);
    });
    if (error) throw error;
    return rows;
};

/** The last `days` days of Mexico City, today included. Null: the tables are not installed. */
export const chatgptReport = async (days: number) => {
    const all = Array.from({ length: days }, (_, i) => dayOf(new Date(Date.now() - (days - 1 - i) * 86_400_000))), since = `${all[0]}T00:00:00-06:00`;
    let people: Row[], signs: Row[];
    try { [people, signs] = await Promise.all([readRows('people', since), readRows('signs', since)]); } catch (err) { if (MISSING.has(String((err as { code?: string }).code))) return null; throw err; }
    // Few orders, and where somebody came from stands in their history.
    const { rows: orders, error } = await allRows<{ status: string; total: number | null; history: { from?: string }[] | null }>((from, to) => supabase.from('wholesale_orders').select('status, total, history').gte('created_at', since).neq('status', 'replaced').order('id').range(from, to));
    if (error) console.error('[chatgpt] orders:', error.message);
    const cameFrom = (o: (typeof orders)[number]) => String(o.history?.[0]?.from ?? '');
    const theirs = orders.filter(o => /chatgpt/i.test(cameFrom(o))), paid = theirs.filter(o => ['paid', 'shipped', 'done'].includes(o.status));

    const who = (names?: Set<string>, rows = people) => new Set(rows.filter(r => r.visitor && (!names || names.has(r.name))).map(r => r.visitor)).size;
    // An answer, the goods connected there or an advertisement: source and medium say which; the campaign stays out.
    const way = (from: string | null) => String(from ?? '').split(' / ').slice(0, 2).join(' / ');
    const ways = [...new Set([...people.map(r => r.source), ...theirs.map(cameFrom)].map(way))].map(from => {
        const rows = people.filter(r => way(r.source) === from);
        return { from, visitors: who(undefined, rows), adders: who(LISTED, rows), leaders: who(ASKED, rows), orders: theirs.filter(o => way(cameFrom(o)) === from).length };
    }).sort((a, b) => b.visitors - a.visitors || b.orders - a.orders);
    const first = new Map<string, Row>();
    for (const r of [...people].sort((a, b) => a.at.localeCompare(b.at))) if (r.name === 'page' && r.visit && !first.has(r.visit)) first.set(r.visit, r);
    const items = new Map<string, { looked: Set<string>; listed: Set<string>; asked: Set<string> }>();
    for (const r of people) {
        const as = LOOKED.has(r.name) ? 'looked' : LISTED.has(r.name) ? 'listed' : ASKED.has(r.name) ? 'asked' : null;
        if (as && r.visitor) for (const i of r.items ?? []) { const x = items.get(i) ?? { looked: new Set<string>(), listed: new Set<string>(), asked: new Set<string>() }; x[as].add(r.visitor); items.set(i, x); }
    }
    const best = most(items, x => x.asked.size * 100 + x.listed.size * 10 + x.looked.size);
    const goods = new Map((await goodsBy(best.map(x => x.id).filter(id => /^[A-Z]{1,3}-\d+$/.test(id))).catch(() => [])).map(p => [p.code, p]));
    const on = (rows: Row[]) => { const by = new Map<string, number>(); for (const r of rows) by.set(dayOf(r.at), (by.get(dayOf(r.at)) ?? 0) + 1); return by; };
    const opened = signs.filter(s => s.name === 'open'), read = signs.filter(s => s.name === 'read');
    const byDay = { opened: on(opened), read: on(read) }, visitors = new Map<string, Set<string>>();
    for (const r of people) if (r.visitor) visitors.set(dayOf(r.at), (visitors.get(dayOf(r.at)) ?? new Set()).add(r.visitor));
    return {
        totals: { visitors: who(), lookers: who(LOOKED), adders: who(LISTED), leaders: who(ASKED), orders: theirs.length, value: theirs.reduce((n, o) => n + Number(o.total ?? 0), 0), paid: paid.length, opened: opened.length, read: read.length },
        days: all.map(day => ({ day, visitors: visitors.get(day)?.size ?? 0, opened: byDay.opened.get(day) ?? 0, read: byDay.read.get(day) ?? 0 })),
        ways, landings: times([...first.values()], r => r.path ?? '/'),
        items: best.map(({ id, looked, listed, asked }) => ({ item: id, title: goods.get(id)?.title_es ?? id, title_zh: goods.get(id)?.title_zh ?? null, picture: goods.get(id)?.images?.[0] ?? null, looked: looked.size, listed: listed.size, asked: asked.size })),
        opened: times(opened, r => r.path ?? '/chatgpt'), read: times(read, r => r.path ?? '/'),
    };
};
