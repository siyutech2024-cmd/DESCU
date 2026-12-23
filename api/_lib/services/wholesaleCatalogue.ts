import { supabase } from '../db/supabase.js';
import { publicWholesale, type StoredWholesale } from '../domain/wholesale.js';
import type { WholesaleProduct } from '../domain/wholesaleOrder.js';
import { isMissingTable } from './sellerAssistantService.js';

const TABLE = 'wholesale_products';
const PAGE = 1000;
const MAX_ROWS = 50_000;

type Failure = { code?: string; message?: string };
type Page<T> = PromiseLike<{ data: T[] | unknown; error: Failure | null }>;

/** Every row of a query, page by page: the database answers with a thousand at most. */
export const allRows = async <T>(page: (from: number, to: number) => Page<T>): Promise<{ rows: T[]; error: Failure | null }> => {
    const rows: T[] = [];
    while (rows.length < MAX_ROWS) {
        const { data, error } = await page(rows.length, rows.length + PAGE - 1);
        if (error) return { rows, error };
        const got = (data ?? []) as T[];
        rows.push(...got);
        if (got.length < PAGE) break;
    }
    return { rows, error: null };
};

/**
 * The whole wholesale catalogue, kept in the memory of the server: thousands of products are searched and counted
 * there, and the database is only asked what changed since the last look. Everything that writes sets `updated_at`.
 */
export interface Catalogue {
    /** false: the tables are not installed yet. */
    ready: boolean;
    /** Everything, also what is hidden, with internal columns: only for the back office. */
    rows: StoredWholesale[];
    /** What is on sale, public columns only. What is in stock comes first, then the newest. */
    products: WholesaleProduct[];
    byCode: ReadonlyMap<string, WholesaleProduct>;
}
interface Kept { rows: Map<string, StoredWholesale>; at: number; since: number; catalogue: Catalogue }

/** How old the memory may be for customers, in milliseconds; 0 reads everything every time (tests). */
const fresh = () => Number(process.env.WHOLESALE_MEMORY_MS ?? 20_000);
/** Somebody may have changed a row by hand, without its date: now and then everything is read again. */
const WHOLE = 30 * 60_000;
/** Pages of the table asked for at the same time. */
const AT_ONCE = 8;
/** Clocks differ a little, and a row can be written a moment after its date was taken. */
const OVERLAP = 60_000;

const NOTHING: Catalogue = { ready: false, rows: [], products: [], byCode: new Map() };
let kept: Kept | null = null;
let reading: Promise<Catalogue> | null = null;

const shown = new WeakMap<StoredWholesale, WholesaleProduct>();
const arrange = (rows: Map<string, StoredWholesale>): Catalogue => {
    const sorted = [...rows.values()].sort((a, b) => Number(b.in_stock) - Number(a.in_stock) || (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0) || (a.code < b.code ? -1 : 1));
    // The same row stays the same object, so what was worked out about it is kept as well.
    const products = sorted.filter(r => r.status === 'active').map(r => {
        const known = shown.get(r);
        if (known) return known;
        const p = publicWholesale(r as unknown as Record<string, unknown>);
        shown.set(r, p);
        return p;
    });
    return { ready: true, rows: sorted, products, byCode: new Map(products.map(p => [p.code.toUpperCase(), p])) };
};

const count = async (): Promise<number> => {
    const { count: n, error } = await supabase.from(TABLE).select('id', { count: 'exact', head: true });
    if (error) throw error;
    return n ?? 0;
};

const readWhole = async (): Promise<Catalogue> => {
    const at = Date.now(), total = Math.min(MAX_ROWS, await count());
    const rows = new Map<string, StoredWholesale>();
    for (let from = 0; from < Math.max(1, total); from += AT_ONCE * PAGE) {
        const parts = await Promise.all(Array.from({ length: Math.min(AT_ONCE, Math.ceil((Math.max(1, total) - from) / PAGE)) }, (_, i) =>
            supabase.from(TABLE).select('*').order('created_at', { ascending: true }).order('id').range(from + i * PAGE, from + (i + 1) * PAGE - 1)));
        const failed = parts.find(p => p.error);
        if (failed) throw failed.error;
        for (const r of parts.flatMap(p => p.data ?? []) as StoredWholesale[]) rows.set(r.id, { ...r });
    }
    const catalogue = arrange(rows);
    kept = { rows, at, since: at, catalogue };
    return catalogue;
};

const readChanges = async (from: Kept): Promise<Catalogue> => {
    const at = Date.now();
    const [{ rows: changed, error }, total] = await Promise.all([
        allRows<StoredWholesale>((a, b) => supabase.from(TABLE).select('*').gt('updated_at', new Date(from.at - OVERLAP).toISOString()).order('updated_at').order('id').range(a, b)),
        count(),
    ]);
    if (error) throw error;
    const rows = new Map(from.rows);
    let different = false;
    for (const r of changed) {
        const old = rows.get(r.id);
        if (old && old.updated_at === r.updated_at) continue;
        rows.set(r.id, { ...r });
        different = true;
    }
    // Something was deleted: which one only the whole table says.
    if (rows.size !== Math.min(MAX_ROWS, total)) return readWhole();
    kept = { rows, at, since: from.since, catalogue: different ? arrange(rows) : from.catalogue };
    return kept.catalogue;
};

/** `now`: with every change up to this moment, for the back office. */
export const readAll = async ({ now = false }: { now?: boolean } = {}): Promise<Catalogue> => {
    const age = kept ? Date.now() - kept.at : Infinity;
    if (kept && !now && age < fresh()) return kept.catalogue;
    if (!reading) {
        const from = kept && fresh() > 0 && Date.now() - kept.since < WHOLE ? kept : null;
        reading = (from ? readChanges(from) : readWhole()).finally(() => { reading = null; });
    } else if (now) {
        // A look already under way may have started before the change.
        await reading.catch(() => undefined);
        return readAll({ now });
    }
    try {
        return await reading;
    } catch (err) {
        if (isMissingTable(err as Failure)) return NOTHING;
        // Yesterday's catalogue is better than none, for customers.
        if (kept && !now) { console.error('[wholesale] could not refresh the catalogue:', (err as Failure).message); return kept.catalogue; }
        throw err;
    }
};

/** Starts from nothing at the next look. */
export const forgetCatalogue = () => { kept = null; reading = null; };

/** What Mayoreo has on sale, public columns only. Without the table there is simply nothing on sale. */
export const readCatalogue = async (): Promise<WholesaleProduct[]> => (await readAll()).products;
