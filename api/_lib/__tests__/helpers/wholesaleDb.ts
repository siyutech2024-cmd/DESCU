import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { indexOf } from '../../domain/wholesaleIndex';
import { FakeQuery, db, type Row } from './fakeSupabase';

/**
 * The wholesale catalogue as it really is: PostgreSQL with the migrations of this repository, behind the few calls the app makes
 * of the Supabase client. `db.wholesale_products` stays what the tests write and look at: it is copied into the database before
 * every call and read back after every change. Every other table is the usual array.
 *
 *   jest.mock('../db/supabase', () => ({ supabase: jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));
 *   afterAll(closeWholesale);
 */
const TABLE = 'wholesale_products';
let worker: Worker | null = null, ready: Promise<void> | null = null, turn = 0, closed = false;
const waiting = new Map<number, { ok: (rows: Row[]) => void; no: (err: { code?: string; message: string }) => void }>();
const send = (sql: string, params?: unknown[]) => new Promise<Row[]>((ok, no) => { const id = ++turn; waiting.set(id, { ok, no }); worker!.postMessage({ id, sql, params }); });

const migration = (name: string) => readFileSync(join(__dirname, '../../../../database/migrations', name), 'utf8');
const start = () => ready ??= (async () => {
    // What still runs behind the last test must not open it again: nobody would close it, and the test run would never end.
    if (closed) return new Promise<void>(() => undefined);
    worker = new Worker(join(__dirname, 'pgWorker.mjs'));
    await new Promise<void>((ok, no) => {
        worker!.on('error', no);
        worker!.on('message', (m: { ready?: boolean; id: number; rows: Row[]; error?: { code?: string; message: string } }) => {
            if (m.ready) return ok();
            const one = waiting.get(m.id);
            waiting.delete(m.id);
            if (m.error) one?.no(m.error); else one?.ok(m.rows);
        });
    });
    await send('create role anon; create role authenticated; create role service_role; create schema extensions;');
    // Of the first migration only the catalogue; the rest is about second-hand listings.
    const first = migration('2026-12-22_ai_marketplace.sql');
    await send(first.slice(first.indexOf('-- 3. Wholesale catalogue'), first.indexOf('-- 4. Listing views')));
    for (const name of ['2026-12-22_wholesale_orders.sql', '2026-12-23_wholesale_groups.sql', '2026-12-24_wholesale_scale.sql', '2026-12-24_wholesale_count_later.sql', '2026-12-24_wholesale_orders_loop.sql', '2026-12-25_wholesale_search.sql']) await send(migration(name));
    // What the ranking reads of the second-hand side.
    await send('create table public.products (id uuid primary key default gen_random_uuid(), seller_id uuid, title text, title_es text, title_en text, title_zh text, description text, price numeric, images jsonb, category text, status text, deleted_at timestamptz, country varchar, latitude numeric, longitude numeric, delivery_type text, is_promoted boolean, listed_at timestamptz, created_at timestamptz default now())');
    await send(migration('2026-12-25_events_and_ranking.sql'));
})();
export const closeWholesale = async () => { closed = true; await worker?.terminate(); worker = null; ready = null; copied = ''; };
/** Straight to the database, for what only it can say; it stays there until the test changes its array. */
export const sql = async (text: string, params: unknown[] = []): Promise<Row[]> => { await copyIn(); return send(text, params); };

/** Several statements at once: a whole migration. */
export const script = async (text: string): Promise<void> => { await copyIn(); await send(text); };

/** Columns the database works out itself. */
const MADE = new Set(['price', 'least', 'code_no', 'design_key', 'category', 'house', 'mark']);
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
let copied = '', named = 0;
/** What the test put into the array goes into the table, and is read as the app reads it. Several calls at the same time wait for each other. */
let before: Promise<void> = Promise.resolve();
const copyIn = (): Promise<void> => (before = before.catch(() => undefined).then(copyNow));
const copyNow = async () => {
    await start();
    const rows = db[TABLE] ??= [], now = JSON.stringify(rows);
    if (now === copied) return;
    for (const r of rows) if (!UUID.test(r.id ?? '')) r.id = `cccccccc-0000-4000-8000-${String(++named).padStart(12, '0')}`;
    await send('truncate public.wholesale_products');
    for (const r of rows) {
        // Not touched since it was added, unless the test says so.
        const clean = Object.fromEntries(Object.entries({ updated_at: r.created_at, ...r }).filter(([k, v]) => !MADE.has(k) && v !== undefined)), columns = Object.keys(clean).map(k => `"${k}"`).join(', ');
        await send(`insert into public.wholesale_products (${columns}) select ${columns} from jsonb_populate_record(null::public.wholesale_products, $1::jsonb)`, [JSON.stringify(clean)]);
    }
    await send('update public.wholesale_products set indexed_at = null');
    await send(`select setval('public.wholesale_code_seq', greatest(1000, (select coalesce(max(code_no), 0) from public.wholesale_products)))`, []);
    // Read, counted and in its groups before the test looks.
    const [{ r: unread }] = await send('select public.wholesale_unread(100000) as r', []);
    await send('select public.wholesale_read($1::jsonb)', [JSON.stringify((unread as Row[]).map(r => ({ ...indexOf(r as Parameters<typeof indexOf>[0]), id: r.id })))]);
    await send('select public.wholesale_recount(true)', []);
    copied = JSON.stringify(rows);
};
const copyOut = async () => {
    const rows = (await send('select to_jsonb(w) as r from public.wholesale_products w order by created_at desc, id', [])).map(x => x.r as Row);
    const there = db[TABLE] ??= [];
    there.splice(0, there.length, ...rows);
    copied = JSON.stringify(there);
};
const CHANGES = /^wholesale_(change|import|absent|reprice)$/;

const answer = async <T,>(work: () => Promise<T>): Promise<{ data: T | null; error: unknown }> => { try { return { data: await work(), error: null }; } catch (error) { return { data: null, error }; } };

/** Only what the app does with the products directly: one row in, changed, read or out. */
class TableQuery {
    private op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    private values: Row = {};
    private where: string[] = [];
    private params: unknown[] = [];
    private rest = '';
    private counted = false;
    private one: 'single' | 'maybe' | null = null;
    private p(v: unknown) { this.params.push(v); return `$${this.params.length}`; }
    select(_columns?: string, options?: { count?: string }) { if (options?.count) this.counted = true; return this; }
    insert(row: Row) { this.op = 'insert'; this.values = row; return this; }
    update(row: Row) { this.op = 'update'; this.values = row; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(column: string, v: unknown) { this.where.push(`"${column}"::text = ${this.p(String(v))}`); return this; }
    ilike(column: string, pattern: string) { this.where.push(`"${column}" ilike ${this.p(pattern)}`); return this; }
    is(column: string, _null: null) { this.where.push(`"${column}" is null`); return this; }
    private than(column: string, how: string, v: unknown) { this.where.push(`"${column}" ${how} ${this.p(v)}`); return this; }
    gt(column: string, v: unknown) { return this.than(column, '>', v); }
    gte(column: string, v: unknown) { return this.than(column, '>=', v); }
    lt(column: string, v: unknown) { return this.than(column, '<', v); }
    lte(column: string, v: unknown) { return this.than(column, '<=', v); }
    order(column: string, options?: { ascending?: boolean }) { this.rest += `${/ order by /.test(this.rest) ? ',' : ' order by'} "${column}"${options?.ascending === false ? ' desc' : ''}`; return this; }
    limit(n: number) { this.rest += ` limit ${n}`; return this; }
    single() { this.one = 'single'; return this; }
    maybeSingle() { this.one = 'maybe'; return this; }
    private async run() {
        await copyIn();
        const where = this.where.length > 0 ? ` where ${this.where.join(' and ')}` : '', columns = Object.keys(this.values).map(k => `"${k}"`).join(', ');
        const of = `from jsonb_populate_record(null::public.${TABLE}, ${this.op === 'insert' || this.op === 'update' ? this.p(JSON.stringify(this.values)) : 'null'}::jsonb)`;
        const rows = this.op === 'select' ? await send(`select to_jsonb(w) as r from public.${TABLE} w${where}${this.rest}`, this.params)
            : this.op === 'insert' ? await send(`insert into public.${TABLE} as w (${columns}) select ${columns} ${of} returning to_jsonb(w) as r`, this.params)
                : this.op === 'update' ? await send(`update public.${TABLE} w set (${columns}) = (select ${columns} ${of})${where} returning to_jsonb(w) as r`, this.params)
                    : await send(`delete from public.${TABLE} w${where} returning to_jsonb(w) as r`, this.params);
        if (this.op !== 'select') await copyOut();
        return rows.map(x => x.r as Row);
    }
    then(ok?: ((v: any) => any) | null, no?: ((e: any) => any) | null): Promise<any> {
        return answer(() => this.run()).then(({ data, error }) => ({ error, count: this.counted ? data?.length ?? null : null, data: error ? null : this.one ? data![0] ?? null : data })).then(ok ?? undefined, no ?? undefined);
    }
}
/** Functions of the orders work on the arrays of the test: here in a few words what the database does. */
const payPartner = async (a: Row) => {
    const orders = (db.wholesale_orders ?? []).filter(o => a.p_orders.includes(o.id) && o.partner === a.p_partner && o.status === 'done' && !o.payout);
    if (orders.length === 0 || orders.length !== a.p_orders.length) throw { code: '40001', message: 'These orders have changed' };
    const id = `dddddddd-0000-4000-8000-${String((db.wholesale_payouts ??= []).length + 1).padStart(12, '0')}`;
    for (const o of orders) o.payout = id;
    db.wholesale_payouts.push({ id, partner: a.p_partner, amount: a.p_amount, orders: a.p_detail, note: a.p_note, paid_by: a.p_by, created_at: new Date().toISOString() });
    return id;
};

export const wholesaleSupabase = {
    from: (table: string) => (table === TABLE ? new TableQuery() : new FakeQuery(table)) as any,
    rpc: (name: string, args: Row = {}) => answer(async () => {
        if (name === 'wholesale_pay_partner') return payPartner(args);
        await copyIn();
        const keys = Object.keys(args), values = keys.map(k => { const v = args[k]; return v !== null && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : k === 'p_rows' ? JSON.stringify(v) : v; });
        const [row] = await send(`select to_jsonb(public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')})) as r`, values);
        if (CHANGES.test(name)) await copyOut();
        return row?.r ?? null;
    }),
};
