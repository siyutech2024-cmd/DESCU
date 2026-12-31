import type { Rows } from './postgres';

type Sql = (text: string, params?: unknown[]) => Promise<Rows>;

/**
 * As much of the Supabase client as the conversations need, on a real PostgreSQL with the migrations of this repository: what the tables
 * refuse, count and number by themselves, the tests get to see. Files are kept in `files`, people in `people`.
 *
 *   let real: ReturnType<typeof pgSupabase>;
 *   jest.mock('../db/supabase', () => ({ get supabase() { return real; } }));
 */
class Query {
    private op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    private values: Record<string, unknown> = {};
    private where: string[] = [];
    private params: unknown[] = [];
    private sort: string[] = [];
    private most = '';
    private conflict = '';
    private head = false;
    private one: 'single' | 'maybe' | null = null;
    constructor(private sql: Sql, private table: string) {}
    private p(v: unknown) { this.params.push(v); return `$${this.params.length}`; }
    private test(column: string, how: string, v: unknown) { this.where.push(`w."${column}"::text ${how} ${this.p(String(v))}`); return this; }
    private than(column: string, how: string, v: unknown) { this.where.push(`to_jsonb(w."${column}") ${how} to_jsonb(${typeof v === 'number' ? `${this.p(v)}::bigint` : `${this.p(v)}::timestamptz`})`); return this; }
    select(_columns?: string, options?: { count?: string; head?: boolean }) { this.head = !!options?.head; return this; }
    insert(row: Record<string, unknown>) { this.op = 'insert'; this.values = row; return this; }
    upsert(row: Record<string, unknown>, { onConflict }: { onConflict: string }) { this.conflict = onConflict; return this.insert(row); }
    update(row: Record<string, unknown>) { this.op = 'update'; this.values = row; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(column: string, v: unknown) {
        if (/_at$/.test(column)) { this.where.push(`w."${column}" = ${this.p(v)}::timestamptz`); return this; }
        return this.test(column, '=', v);
    }
    in(column: string, v: unknown[]) { this.where.push(`w."${column}"::text = any (${this.p(v.map(String))}::text[])`); return this; }
    contains(column: string, v: unknown[]) { this.where.push(`w."${column}" @> ${this.p(v)}::text[]`); return this; }
    gt(column: string, v: unknown) { return this.than(column, '>', v); }
    lt(column: string, v: unknown) { return this.than(column, '<', v); }
    is(column: string, _null: null) { this.where.push(`w."${column}" is null`); return this; }
    not(column: string, _is: 'is', _null: null) { this.where.push(`w."${column}" is not null`); return this; }
    /** "name.ilike.%word%,city.ilike.%word%" */
    or(any: string) { this.where.push(`(${any.split(',').map(x => { const [, column, word] = /^(\w+)\.ilike\.(.*)$/.exec(x)!; return `w."${column}" ilike ${this.p(word)}`; }).join(' or ')})`); return this; }
    order(column: string, options?: { ascending?: boolean }) { this.sort.push(`w."${column}"${options?.ascending === false ? ' desc' : ''}`); return this; }
    limit(n: number) { this.most = ` limit ${n}`; return this; }
    single() { this.one = 'single'; return this; }
    maybeSingle() { this.one = 'maybe'; return this; }
    private async run(): Promise<{ data: any; count: number | null }> {
        const name = `public.${this.table}`, where = this.where.length > 0 ? ` where ${this.where.join(' and ')}` : '';
        if (this.head) return { data: null, count: Number((await this.sql(`select count(*) as n from ${name} w${where}`, this.params))[0].n) };
        const keys = Object.keys(this.values).filter(k => this.values[k] !== undefined), columns = keys.map(k => `"${k}"`).join(', ');
        const record = () => `(select ${columns} from jsonb_populate_record(null::${name}, ${this.p(JSON.stringify(this.values))}::jsonb))`;
        const text = this.op === 'select' ? `select to_jsonb(w) as r from ${name} w${where}${this.sort.length > 0 ? ` order by ${this.sort.join(', ')}` : ''}${this.most}`
            : this.op === 'insert' ? `insert into ${name} as w ${keys.length > 0 ? `(${columns}) ${record()}` : 'default values'}${this.conflict ? ` on conflict (${this.conflict}) do update set ${keys.map(k => `"${k}" = excluded."${k}"`).join(', ')}` : ''} returning to_jsonb(w) as r`
                : this.op === 'update' ? `update ${name} w set (${columns}) = ${record()}${where} returning to_jsonb(w) as r`
                    : `delete from ${name} w${where} returning to_jsonb(w) as r`;
        const rows = (await this.sql(text.replace(/set \(("\w+")\) = \(select/, 'set $1 = (select'), this.params)).map(x => x.r);
        if (this.one === 'single' && rows.length !== 1) throw { code: 'PGRST116', message: `Expected one row, got ${rows.length}` };
        return { data: this.one ? rows[0] ?? null : rows, count: null };
    }
    then(ok?: ((v: any) => any) | null, no?: ((e: any) => any) | null): Promise<any> {
        return this.run().then(({ data, count }) => ({ data, count, error: null }), error => ({ data: null, count: null, error })).then(ok ?? undefined, no ?? undefined);
    }
}

export const pgSupabase = (sql: Sql) => {
    const files = new Map<string, Buffer>(), people = new Map<string, string>();
    return {
        files, /** Who is an administrator: user id to role. */ people,
        from: (table: string) => new Query(sql, table),
        storage: { from: (bucket: string) => ({
            upload: async (name: string, body: Buffer) => { files.set(`${bucket}/${name}`, body); return { error: null }; },
            createSignedUrls: async (names: string[]) => ({ error: null, data: names.map(path => ({ path, signedUrl: `https://files.test/${bucket}/${path}?token=x`, error: null })) }),
            list: async (folder: string) => ({ error: null, data: [...files.keys()].filter(k => k.startsWith(`${bucket}/${folder}/`)).map(k => ({ name: k.split('/').pop()! })) }),
            remove: async (names: string[]) => { names.forEach(n => files.delete(`${bucket}/${n}`)); return { error: null }; },
        }) },
        auth: { admin: { getUserById: async (id: string) => ({ error: null, data: { user: { id, app_metadata: { role: people.get(id) } } } }) } },
    };
};
