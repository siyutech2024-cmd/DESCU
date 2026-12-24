import type { WholesaleInput, WholesaleProduct } from '../types/admin';
import type { ShopType } from '../../../api/_lib/domain/shops';

/** The form as typed; everything numeric stays text until it is saved. */
export interface WholesaleForm {
    images: string[];
    note: string;
    title_es: string;
    title_zh: string;
    description_es: string;
    /** Chosen by hand; '' leaves it to the name. */
    grp: string;
    depot: string;
    shops: ShopType[];
    tiers: { min: string; price: string }[];
    floor: string;
    step: string;
    box_units: string;
    box_weight: string;
    /** Pieces inside one unit, when a set is sold as one. */
    pack: string;
    /** Internal: what one unit costs, at whom, and what it is called there. */
    cost: string;
    supplier: string;
    sku: string;
    /** Why somebody has to decide before customers see it; showing it is the decision. */
    doubt: string;
    in_stock: boolean;
    shown: boolean;
}

const TIERS = 3;
const blank = () => ({ min: '', price: '' });
const typed = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));
const three = (list: { min: string; price: string }[]) => [...list, ...Array.from({ length: Math.max(0, TIERS - list.length) }, blank)];

export const EMPTY_FORM: WholesaleForm = {
    images: [], note: '', title_es: '', title_zh: '', description_es: '', grp: '', depot: '', shops: [], tiers: three([]),
    floor: '', step: '', box_units: '', box_weight: '', pack: '', cost: '', supplier: '', sku: '', doubt: '', in_stock: true, shown: true,
};

export const formOf = (p: WholesaleProduct): WholesaleForm => ({
    images: p.images ?? [], note: p.note_zh ?? '', title_es: p.title_es, title_zh: p.title_zh ?? '', description_es: p.description_es ?? '',
    grp: p.grp ?? '', depot: p.depot ?? '', shops: (p.shops ?? []) as ShopType[], tiers: three((p.tiers ?? []).map(t => ({ min: typed(t.min), price: typed(t.price) }))),
    floor: typed(p.floor_price), step: p.step > 1 ? typed(p.step) : '', box_units: typed(p.box_units), box_weight: typed(p.box_weight_kg), pack: typed(p.pack), cost: typed(p.cost), supplier: p.supplier ?? '', sku: p.supplier_sku ?? '', doubt: p.doubt ?? '',
    in_stock: p.in_stock, shown: p.status === 'active',
});

const used = (form: WholesaleForm) => form.tiers.filter(t => t.min || t.price).map(t => ({ min: Number(t.min), price: Number(t.price) }));

/** What still keeps it from being saved, or ''. The server applies the same rules. */
export const checkForm = (form: WholesaleForm): string => {
    if (form.title_es.trim().length < 2) return '还没有西语名称';
    const tiers = used(form);
    if (form.depot.trim() && !/^[A-Za-z0-9-]{1,12}$/.test(form.depot.trim())) return '仓库只填编号，比如 11';
    if (tiers.length === 0) return '至少填一档批发价';
    if (tiers.some(t => !(t.min > 0) || !(t.price > 0))) return '每一档都要有件数和价格';
    const sorted = [...tiers].sort((a, b) => a.min - b.min);
    if (sorted.some((t, i) => i > 0 && t.min === sorted[i - 1].min)) return '两档的件数不能一样';
    if (sorted.some((t, i) => i > 0 && t.price > sorted[i - 1].price)) return '买得多的那一档不能更贵';
    return '';
};

/** `ref`: what tells the product in the supplier's file; it is not typed. */
export const inputOf = (form: WholesaleForm, ref: string | null = null): WholesaleInput => ({
    ref,
    title_es: form.title_es.trim(), title_zh: form.title_zh.trim(), description_es: form.description_es.trim(), note_zh: form.note.trim(),
    grp: form.grp || null, depot: form.depot.trim() || null, shops: form.shops, images: form.images,
    tiers: used(form).sort((a, b) => a.min - b.min),
    step: Number(form.step) || 1,
    box_units: Number(form.box_units) || null,
    box_weight_kg: Number(form.box_weight) || null,
    floor_price: Number(form.floor) || null,
    pack: Number(form.pack) > 1 ? Number(form.pack) : null, cost: Number(form.cost) || null, supplier: form.supplier.trim(), supplier_sku: form.sku.trim(), doubt: form.shown ? '' : form.doubt,
    in_stock: form.in_stock,
    status: form.shown ? 'active' : 'hidden',
});
