import type { WholesaleInput, WholesaleProduct } from '../types/admin';
import { SHOP_TYPES, WHOLESALE_CATEGORIES, type ShopType, type WholesaleCategory } from '../../../api/_lib/domain/shops';

/**
 * A file with many products: { products: [{ local_id, image_file, form: {…} }] }, the format in which the
 * supplier's data is prepared. `local_id` ends up in the internal note, so the same file can be chosen again:
 * what is in the catalogue already is recognised by it.
 */
export interface ImportItem { ref: string; picture: string; input: WholesaleInput }
export interface ImportFile { items: ImportItem[]; refused: { ref: string; why: string }[] }

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const count = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const amount = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const fileName = (path: unknown) => (typeof path === 'string' ? path.split('/').pop() ?? '' : '');

/** The same rules as the server, said in words. */
const readItem = (raw: Record<string, unknown>): ImportItem | string => {
    const form = (raw.form ?? raw) as Record<string, unknown>;
    const ref = str(raw.local_id ?? raw.ref, 60);
    if (!ref) return '没有编号';
    const title_es = str(form.title_es, 120);
    if (title_es.length < 2) return '没有西语名称';
    const tiers = (Array.isArray(form.tiers) ? form.tiers : []).map(t => ({ min: count(t?.min), price: amount(t?.price) }));
    if (tiers.length === 0 || tiers.some(t => !t.min || !t.price)) return '批发价不完整';
    const sorted = (tiers as { min: number; price: number }[]).sort((a, b) => a.min - b.min);
    if (sorted.length > 5 || sorted.some((t, i) => i > 0 && (t.min === sorted[i - 1].min || t.price > sorted[i - 1].price))) return '阶梯价不对';
    const note = str(form.note_zh, 600);
    return {
        ref,
        picture: fileName(raw.image_file),
        input: {
            title_es, title_zh: str(form.title_zh, 120), description_es: str(form.description_es, 600),
            note_zh: note.includes(ref) ? note : [ref, note].filter(Boolean).join(' | ').slice(0, 600).trim(),
            category: WHOLESALE_CATEGORIES.includes(form.category as WholesaleCategory) ? form.category as WholesaleCategory : 'otros',
            shops: SHOP_TYPES.filter(s => Array.isArray(form.shops) && form.shops.includes(s)) as ShopType[],
            images: (Array.isArray(form.images) ? form.images : []).filter((u): u is string => typeof u === 'string' && /^https:\/\//.test(u)).slice(0, 6),
            tiers: sorted, step: count(form.step) ?? 1, box_units: count(form.box_units), box_weight_kg: amount(form.box_weight_kg), floor_price: amount(form.floor_price),
            in_stock: form.in_stock !== false, status: form.status === 'hidden' ? 'hidden' : 'active',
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
        if (typeof got === 'string') refused.push({ ref: str((raw as { local_id?: unknown })?.local_id, 60) || `第 ${i + 1} 条`, why: got });
        else if (items.has(got.ref)) refused.push({ ref: got.ref, why: '编号重复' });
        else items.set(got.ref, got);
    });
    return { items: [...items.values()], refused };
};

/** Which products of the file are in the catalogue already, by the number in the internal note. */
export const known = (items: ImportItem[], products: WholesaleProduct[]): Map<string, WholesaleProduct> => {
    const found = new Map<string, WholesaleProduct>();
    const notes = products.map(p => ({ p, words: new Set((p.note_zh ?? '').split(/[\s|]+/)) }));
    for (const i of items) { const hit = notes.find(n => n.words.has(i.ref)); if (hit) found.set(i.ref, hit.p); }
    return found;
};

/** Runs `work` over the list, a few at a time, in order of arrival; stops handing out work once `stopped()` says so. */
export const inParallel = async <T>(list: T[], at_once: number, work: (item: T) => Promise<void>, stopped: () => boolean = () => false): Promise<void> => {
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(at_once, list.length) }, async () => {
        while (next < list.length && !stopped()) await work(list[next++]);
    }));
};
