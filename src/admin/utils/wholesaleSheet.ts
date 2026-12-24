import type { ImportProduct } from '../types/admin';
import { file } from '../../../api/_lib/domain/wholesaleGroups';
import columns from './wholesaleColumns.json';

/**
 * A supplier's list as a table (.csv) with a folder of pictures next to it. The columns are found by their names, so their order
 * does not matter and others may stand between them; the same table can be chosen again after a price change.
 */
export interface SheetRow {
    /** The warehouse as the table calls it: "WH-07". */
    house: string;
    /** "WH-07/123.jpg", below the folder 图片. */
    picture: string;
    product: ImportProduct;
}
export interface SheetFile { rows: SheetRow[]; refused: { ref: string; why: string }[] }

/** Commas, quotes and line breaks inside quotes, as spreadsheets write them. */
export const parseCsv = (text: string): string[][] => {
    const rows: string[][] = [];
    let row: string[] = [], field = '', quoted = false, i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
    for (; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c !== '"') { field += c; continue; }
            if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
        } else if (c === '"') quoted = true;
        else if (c === ',') { row.push(field); field = ''; }
        else if (c === '\n' || c === '\r') {
            if (c === '\r' && text[i + 1] === '\n') i++;
            row.push(field);
            if (row.length > 1 || row[0] !== '') rows.push(row);
            row = []; field = '';
        } else field += c;
    }
    if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
    return rows;
};

/** Column names of the table, the one that counts first (wholesaleColumns.json). */
const COLUMNS: Record<keyof typeof columns, string[]> = columns;
type Column = keyof typeof columns;
/** Without these there is no product. A picture is a file next to the table or an address: one of the two will do. */
const NEEDED: Column[][] = [['title_es'], ['house'], ['min'], ['price'], ['picture', 'address']];

export const isSheet = (firstLine: string): boolean => { const [head = []] = parseCsv(firstLine); return NEEDED.every(any => any.some(c => COLUMNS[c].some(name => head.includes(name)))); };

const number = (s: string) => { const n = Number(s.replace(/,/g, '')); return s !== '' && Number.isFinite(n) ? n : null; };
const whole = (s: string) => { const n = number(s); return n !== null && Number.isInteger(n) && n > 0 ? n : null; };

export const readSheet = (text: string): SheetFile => {
    const [head = [], ...lines] = parseCsv(text), at = {} as Record<Column, number[]>;
    for (const c of Object.keys(COLUMNS) as Column[]) at[c] = COLUMNS[c].map(name => head.indexOf(name)).filter(i => i >= 0);
    const absent = NEEDED.filter(any => any.every(c => at[c].length === 0));
    if (absent.length > 0) throw new Error(`表里缺少这些列：${absent.map(([c]) => COLUMNS[c][0]).join('、')}`);
    const rows: SheetRow[] = [], refused: SheetFile['refused'] = [], seen = new Set<string>();
    lines.forEach((line, i) => {
        // The column that counts first may be empty in a line; then the next one says it.
        const say = (c: Column): string => { for (const i of at[c]) { const v = line[i]?.trim(); if (v) return v; } return ''; };
        const house = say('house').toUpperCase(), ref = (say('ref') || (say('id') ? `${house}-${say('id')}` : '')).slice(0, 60);
        const title_es = say('title_es').slice(0, 120), min = whole(say('min')), price = number(say('price')), pack = whole(say('pack')), box = whole(say('box')), cost = number(say('cost')), weight = number(say('weight'));
        const why = !ref ? '没有编号' : seen.has(ref) ? '编号重复' : title_es.length < 2 ? '没有西语名称' : !min ? '起订数不是整数' : !price || price <= 0 ? '没有卖价' : '';
        if (why) { refused.push({ ref: ref || `第 ${i + 2} 行`, why }); return; }
        seen.add(ref);
        const doubt = say('doubt').slice(0, 300), address = say('address');
        rows.push({
            house, picture: say('picture'),
            product: {
                ref, title_es, title_zh: say('title_zh').slice(0, 120), description_es: say('description_es').slice(0, 600), depot: house.replace(/^WH-?0*/, '').slice(0, 12) || null,
                tiers: [{ min: min!, price: price! }], step: min!, box_units: box, box_weight_kg: weight && weight > 0 ? weight : null, pack: pack && pack > 1 ? pack : null,
                filed: file(say('group'), say('filed')).slice(0, 300), family: say('family').slice(0, 60) || null, doubt, status: doubt ? 'hidden' : 'active',
                cost: cost !== null && cost > 0 ? Math.round(cost * 100) / 100 : null, supplier: say('supplier').slice(0, 120), supplier_sku: say('sku').slice(0, 120),
                in_stock: !/^(0|无|没有|缺货|no|false)$/i.test(say('stock')), ...(/^https:\/\//.test(address) ? { images: [address], retouch: say('retouch') } : {}),
            },
        });
    });
    return { rows, refused };
};

/** All warehouses at the same pace: what is new comes first on the page, and it should not be a thousand products of the last supplier. */
export const mixed = (rows: SheetRow[]): SheetRow[] => {
    const size = new Map<string, number>(), seen = new Map<string, number>();
    for (const r of rows) size.set(r.house, (size.get(r.house) ?? 0) + 1);
    return rows.map(row => { const n = seen.get(row.house) ?? 0; seen.set(row.house, n + 1); return { row, at: (n + 0.5) / size.get(row.house)! }; }).sort((a, b) => a.at - b.at).map(x => x.row);
};

/** The name of a picture in the storage: the same picture has the same name, so an interrupted import never stores it twice. */
export const storedName = async (ref: string, bytes: ArrayBuffer, size: { width: number; height: number }): Promise<string> => {
    const own = new TextEncoder().encode(`${ref}|`), all = new Uint8Array(own.length + bytes.byteLength);
    all.set(own);
    all.set(new Uint8Array(bytes), own.length);
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', all))].slice(0, 10).map(b => b.toString(16).padStart(2, '0')).join('');
    return `m-${hash}_${size.width}x${size.height}.jpg`;
};
