/**
 * In-memory stand-in for the Supabase query builder, just enough for service-level
 * tests: tables are arrays of plain rows; filters are applied when the query is awaited.
 *
 * Usage:
 *   jest.mock('../db/supabase', () => ({ supabase: fakeSupabase }));
 *   resetDb({ orders: [...] });
 *
 * Supported: select (column list ignored — rows are returned as stored), insert, update,
 * delete, eq, neq, in, is, or (`col.is.null,col.eq.value` alternatives), order, limit,
 * range, single, maybeSingle.
 */
// Tests change rows directly: the wholesale catalogue is read anew every time (services/wholesaleCatalogue.ts).
process.env.WHOLESALE_MEMORY_MS ??= '0';
process.env.PAGES_MEMORY_MS ??= '0';

export type Row = Record<string, any>;

export const db: Record<string, Row[]> = {};
/** Every executed query, handy when debugging a failing case. */
export const calls: { table: string; op: string; payload?: unknown }[] = [];

/**
 * `postgres.strict = true`: a value that is no uuid makes the whole query fail, as in the real database.
 * Off by default because many tests use short ids. TEXT_IDS are the id columns that really are text there
 * (docs/setup/DATABASE_SCHEMA.md) and may hold leftovers such as "mock-270".
 */
export const postgres = { strict: false, ids: false };
const TEXT_IDS = new Set([
    'conversations.product_id', 'conversations.user1_id', 'conversations.user2_id', 'messages.sender_id', 'reports.reporter_id', 'reports.target_id',
    'admin_users.id', 'admin_logs.admin_id', 'admin_logs.target_id', 'stripe_events.event_id', 'orders.payout_id', 'orders.payment_intent_id',
]);
let made = 0;
/** Columns that may hold a value only once. */
const UNIQUE: Record<string, string> = { stripe_events: 'event_id', wholesale_orders: 'number' };
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export class FakeQuery {
    private filters: ((r: Row) => boolean)[] = [];
    private op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    private payload: any;
    private wantSelect = false;
    private sort: { col: string; ascending: boolean }[] = [];
    private slice: { from: number; to: number } | null = null;
    constructor(private table: string) { db[table] ??= []; }
    private countOnly = false;
    private refused: { code: string; message: string } | null = null;
    private check(col: string, values: readonly any[]) {
        if (!postgres.strict || !/(^|_)id$/.test(col) || /stripe/.test(col) || TEXT_IDS.has(`${this.table}.${col}`)) return;
        const bad = values.find(v => v !== null && !UUID.test(String(v)));
        if (bad !== undefined) this.refused ??= { code: '22P02', message: `invalid input syntax for type uuid: "${bad}"` };
    }
    select(_cols?: string, opts?: { count?: string; head?: boolean }) { this.wantSelect = true; if (opts?.head) this.countOnly = true; return this; }
    insert(rows: Row | Row[]) { this.op = 'insert'; this.payload = Array.isArray(rows) ? rows : [rows]; return this; }
    /** Replaces the row with the same conflict columns, or inserts it; a list only says whether it worked. */
    upsert(row: Row | Row[], opts?: { onConflict?: string }): FakeQuery {
        if (Array.isArray(row)) { row.forEach(r => { new FakeQuery(this.table).upsert(r, opts).exec(); }); this.op = 'insert'; this.payload = []; return this; }
        const keys = (opts?.onConflict ?? 'id').split(',');
        if (Array.isArray(row)) {
            for (const one of row) { const old = db[this.table].find(r => keys.every(k => r[k] === one[k])); if (old) Object.assign(old, one); else db[this.table].push({ ...one }); }
            return this;
        }
        const old = db[this.table].findIndex(r => keys.every(k => r[k] === row[k]));
        if (old >= 0) { this.op = 'update'; this.payload = row; this.filters = [r => keys.every(k => r[k] === row[k])]; return this; }
        return this.insert(row);
    }
    update(patch: Row) { this.op = 'update'; this.payload = patch; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(col: string, v: any) { this.check(col, [v]); this.filters.push(r => col.split('->>').reduce((obj, key) => obj?.[key],r) === v); return this; }
    ilike(col: string, pattern: string) {
        if (!/^%[^%]*%$/.test(pattern)) throw new Error('FakeQuery supports contains only');
        this.filters.push(r => String(r[col]).toLowerCase().includes(pattern.slice(1, -1).toLowerCase()));
        return this;
    }
    like(col: string, pattern: string) {
        if (!/^%[^%]*%$/.test(pattern)) throw new Error('FakeQuery supports contains only');
        this.filters.push(r => String(r[col] ?? '').includes(pattern.slice(1, -1)));
        return this;
    }
    neq(col: string, v: any) { this.check(col, [v]); this.filters.push(r => r[col] !== v); return this; }
    is(col: string, v: any) { this.filters.push(r => (v === null ? r[col] == null : r[col] === v)); return this; }
    in(col: string, vs: readonly any[]) { this.check(col, vs); this.filters.push(r => vs.includes(r[col])); return this; }
    /** The forms the app uses: `.not(col, 'is', null)` and `.not(col, 'in', '(a,b)')`. */
    not(col: string, op: string, v: any) {
        if (op === 'is' && v === null) this.filters.push(r => r[col] != null);
        if (op === 'in') { const list = String(v).slice(1, -1).split(','); this.filters.push(r => !list.includes(String(r[col]))); }
        return this;
    }
    lt(col: string, v: any) { this.filters.push(r => r[col] != null && r[col] < v); return this; }
    lte(col: string, v: any) { this.filters.push(r => r[col] != null && r[col] <= v); return this; }
    gt(col: string, v: any) { this.filters.push(r => r[col] != null && r[col] > v); return this; }
    gte(col: string, v: any) { this.filters.push(r => r[col] != null && r[col] >= v); return this; }
    or(expr: string) {
        // supports "col.is.null,col.eq.false,col.neq.value,col.lt.2026-01-01T00:00:00.000Z"
        // (the value may itself contain dots, so only the first two are separators)
        // and groups of them: "and(col.eq.value,col.eq.value),and(…)"
        const one = (part: string): ((r: Row) => boolean) => {
            const group = /^and\((.*)\)$/.exec(part);
            if (group) { const all = group[1].split(',').map(one); return (r: Row) => all.every(f => f(r)); }
            const [col, op, ...rest] = part.split('.');
            const val = rest.join('.');
            if (op === 'not' && val === 'is.null') return (r: Row) => r[col] != null;
            if (op === 'eq' || op === 'neq') this.check(col, [val]);
            if (op === 'is') return (r: Row) => (val === 'null' ? r[col] == null : String(r[col]) === val);
            if (op === 'neq') return (r: Row) => r[col] != null && String(r[col]) !== val;
            if (op === 'lt') return (r: Row) => r[col] != null && String(r[col]) < val;
            if (op === 'gt') return (r: Row) => r[col] != null && String(r[col]) > val;
            return (r: Row) => String(r[col]) === val;
        };
        const alts = (expr.match(/and\([^)]*\)|[^,]+/g) ?? []).map(one);
        this.filters.push(r => alts.some(f => f(r)));
        return this;
    }
    order(col: string, opts?: { ascending?: boolean }) { this.sort.push({ col, ascending: opts?.ascending ?? true }); return this; }
    limit(n: number) { this.slice = { from: 0, to: n - 1 }; return this; }
    range(from: number, to: number) { this.slice = { from, to }; return this; }
    maybeSingle() { return this.then(res => ({ ...res, data: res.data?.[0] ?? null })); }
    single() {
        return this.then(res => {
            if (res.error) return res;
            if (!res.data || res.data.length !== 1) {
                return { data: null, error: { code: 'PGRST116', message: `Expected exactly one row, got ${res.data?.length ?? 0}` } };
            }
            return { ...res, data: res.data[0] };
        });
    }
    private exec() {
        calls.push({ table: this.table, op: this.op, payload: this.payload });
        if (this.refused) return { data: null, count: null, error: this.refused };
        const rows = db[this.table];
        const match = (r: Row) => this.filters.every(f => f(r));
        if (this.op === 'insert') {
            const unique = UNIQUE[this.table];
            if (unique && this.payload.some((p: Row) => rows.some(r => r[unique] === p[unique]))) return { data: null, error: { code: '23505', message: 'duplicate key' } };
            // `postgres.ids`: rows get the id and the time that the real tables give them.
            if (postgres.ids) this.payload = this.payload.map((p: Row) => ({ id: `00000000-0000-4000-9000-${String(++made).padStart(12, '0')}`, created_at: new Date().toISOString(), ...p }));
            rows.push(...this.payload);
            return { data: this.payload, error: null };
        }
        if (this.op === 'delete') {
            const keep = rows.filter(r => !match(r));
            rows.splice(0, rows.length, ...keep);
            return { data: null, error: null };
        }
        if (this.op === 'update') {
            const hit = rows.filter(match);
            hit.forEach(r => Object.assign(r, this.payload));
            return { data: this.wantSelect ? hit : null, error: null };
        }
        let out = rows.filter(match);
        if (this.sort.length > 0) {
            out = [...out].sort((a, b) => {
                for (const { col, ascending } of this.sort) {
                    const av = a[col] ?? '';
                    const bv = b[col] ?? '';
                    if (av !== bv) return (av < bv ? -1 : 1) * (ascending ? 1 : -1);
                }
                return 0;
            });
        }
        if (this.countOnly) return { data: null, count: out.length, error: null };
        if (this.slice) out = out.slice(this.slice.from, this.slice.to + 1);
        return { data: out, count: out.length, error: null };
    }
    then(onOk?: ((v: any) => any) | null, onErr?: ((e: any) => any) | null): Promise<any> {
        return Promise.resolve(this.exec()).then(onOk ?? undefined, onErr ?? undefined);
    }
}

export const fakeSupabase = { from: (table: string) => new FakeQuery(table) };

/** Clear every table and the call log, then seed the given tables. */
export const resetDb = (seed: Record<string, Row[]> = {}) => {
    for (const k of Object.keys(db)) delete db[k];
    calls.length = 0;
    for (const [table, rows] of Object.entries(seed)) db[table] = rows;
};
