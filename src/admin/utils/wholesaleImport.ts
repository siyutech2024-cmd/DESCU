import type { WholesaleInput } from '../types/admin';
import { SHOP_TYPES, type ShopType } from '../../../api/_lib/domain/shops';
import { classify, groupById } from '../../../api/_lib/domain/wholesaleGroups';
import { branded, forbidden } from '../../../api/_lib/domain/wholesaleChecks';

/**
 * A file with many products: { products: [{ local_id, image_file, form: {…} }] }, the format in which the
 * supplier's data is prepared. `local_id` is kept with the product, so the same file can be chosen again:
 * what is in the catalogue already is recognised by it.
 */
export interface ImportItem { ref: string; picture: string; input: WholesaleInput; /** Why somebody should look at it before customers do. */ doubt: string }
export interface ImportFile { items: ImportItem[]; refused: { ref: string; why: string }[] }

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const count = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const amount = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const fileName = (path: unknown) => (typeof path === 'string' ? path.split('/').pop() ?? '' : '');
/** "WH-11", "11" and 11 are the same warehouse. */
const warehouse = (v: unknown, note: string): string | null => {
    const said = /^(?:WH-?)?0*([A-Za-z0-9-]{1,12})$/i.exec(String(v ?? '').trim())?.[1] ?? /\bWH-0*(\d{1,3})\b/i.exec(note)?.[1];
    return said || null;
};

/** The same rules as the server, said in words. */
const readItem = (raw: Record<string, unknown>): ImportItem | string => {
    const form = (raw.form ?? raw) as Record<string, unknown>;
    const ref = str(raw.local_id ?? raw.ref, 60);
    if (!ref) return '没有编号';
    const title_es = str(form.title_es, 120), title_zh = str(form.title_zh, 120);
    if (title_es.length < 2) return '没有西语名称';
    const tiers = (Array.isArray(form.tiers) ? form.tiers : []).map(t => ({ min: count(t?.min), price: amount(t?.price) }));
    if (tiers.length === 0 || tiers.some(t => !t.min || !t.price)) return '批发价不完整';
    const sorted = (tiers as { min: number; price: number }[]).sort((a, b) => a.min - b.min);
    if (sorted.length > 5 || sorted.some((t, i) => i > 0 && (t.min === sorted[i - 1].min || t.price > sorted[i - 1].price))) return '阶梯价不对';
    const note = str(form.note_zh, 600), filed = str(form.supplier_category ?? raw.supplier_category ?? raw.category_path, 300);
    // What it is filed under may be all that says what it is, for the checks as well.
    const names = `${title_es} ${title_zh} ${filed}`;
    const never = forbidden(names);
    if (never) return `不能卖：${never.name}（${never.word}）`;
    const brand = branded(`${title_es} ${title_zh}`);
    return {
        ref,
        picture: fileName(raw.image_file),
        doubt: brand ? `${brand.name}（${brand.word}）` : '',
        input: {
            title_es, title_zh, description_es: str(form.description_es, 600),
            note_zh: note.includes(ref) ? note : [ref, note].filter(Boolean).join(' | ').slice(0, 600).trim(),
            // Chosen in the file, or read from the names and from where the supplier keeps it. Unknown: the assistant sorts it later.
            grp: groupById(str(form.grp ?? form.group, 60))?.id ?? classify([title_es, title_zh], `${filed} ${note.split('|').filter(x => x.includes('›')).join(' ')}`),
            depot: warehouse(form.depot ?? raw.depot ?? raw.warehouse, note), ref,
            shops: SHOP_TYPES.filter(s => Array.isArray(form.shops) && form.shops.includes(s)) as ShopType[],
            images: (Array.isArray(form.images) ? form.images : []).filter((u): u is string => typeof u === 'string' && /^https:\/\//.test(u)).slice(0, 6),
            tiers: sorted, step: count(form.step) ?? 1, box_units: count(form.box_units), box_weight_kg: amount(form.box_weight_kg), floor_price: amount(form.floor_price),
            in_stock: form.in_stock !== false, status: form.status === 'hidden' || brand ? 'hidden' : 'active',
        },
    };
};

export const readImport = (json: string): ImportFile => {
    let data: unknown;
    try { data = JSON.parse(json); } catch { throw new Error('这个数据文件读不出来'); }
    const list = Array.isArray(data) ? data : (data as { products?: unknown })?.products;
    if (!Array.isArray(list) || list.length === 0) throw new Error('数据文件里没有商品');
    const items = new Map<string, ImportItem>();
    const refused: ImportFile['refused'] = [];
    list.forEach((raw, i) => {
        const got = raw && typeof raw === 'object' ? readItem(raw as Record<string, unknown>) : '格式不对';
        const name = str((raw as { local_id?: unknown })?.local_id, 60) || `第 ${i + 1} 条`;
        if (typeof got === 'string') refused.push({ ref: name, why: got });
        else if (items.has(got.ref)) refused.push({ ref: got.ref, why: '编号重复' });
        else items.set(got.ref, got);
    });
    return { items: [...items.values()], refused };
};

/** Several files make one: a supplier's data may come in parts. A later file corrects an earlier one. */
export const joinFiles = (a: ImportFile | null, b: ImportFile): ImportFile => {
    if (!a) return b;
    const items = new Map([...a.items, ...b.items].map(i => [i.ref, i]));
    const refused = new Map([...a.refused, ...b.refused].filter(r => !items.has(r.ref)).map(r => [r.ref, r]));
    return { items: [...items.values()], refused: [...refused.values()] };
};

/** Runs `work` over the list, a few at a time, in order of arrival; stops handing out work once `stopped()` says so. */
export const inParallel = async <T>(list: T[], at_once: number, work: (item: T) => Promise<void>, stopped: () => boolean = () => false): Promise<void> => {
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(at_once, list.length) }, async () => {
        while (next < list.length && !stopped()) await work(list[next++]);
    }));
};

/**
 * The same, but customers come first, who are served by the same database: how many are on the way at once follows how fast
 * they get through. It begins with three; quick ones make room for one more up to `most`, slow ones for half as many.
 */
export const atPace = <T>(list: T[], most: number, work: (item: T) => Promise<void>, stopped: () => boolean = () => false, { quick = 10_000, slow = 20_000 } = {}): Promise<void> => new Promise((done, failed) => {
    let next = 0, busy = 0, room = Math.min(3, most), slower = 0;
    const go = () => {
        while (busy < Math.floor(room) && next < list.length && !stopped()) {
            const since = Date.now();
            busy++;
            work(list[next++]).then(() => {
                const now = Date.now(), took = now - since;
                // Those that were already on their way when it went slower say nothing new.
                if (took >= slow) { if (since >= slower) { room = Math.max(1, room / 2); slower = now; } } else if (took <= quick) room = Math.min(most, room + 1 / room);
                busy--;
                go();
            }, failed);
        }
        if (busy === 0) done();
    };
    go();
});
