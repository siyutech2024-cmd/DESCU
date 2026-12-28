import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { slugOf } from '../domain/pageText.js';
import { PER_PAGE, dayInMexico, inOrder, offOf, stillKept, stillShown, type Promo, type PromoCard, type PromoView } from '../domain/promo.js';
import { presentable } from '../domain/wholesaleChecks.js';
import { minimum, unitPrice, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { PromoInput } from '../schemas/promo.js';
import { WHOLESALE_PATH, wholesalePath } from '../seo/site.js';
import { goodsBy, lookAt, orNothing } from './wholesaleCatalogue.js';

/** The promotions of other shops (/promo). A few hundred short lines, kept as one list. */
const KEY = 'promos';
const Kept = PromoInput.extend({ id: z.string(), seen: z.string() });

/** The list as it is now. A line that makes no sense any more does not cost the others. */
export const readPromos = async (): Promise<Promo[]> => {
    const { data, error } = await supabase.from('system_settings').select('setting_value').eq('setting_key', KEY).maybeSingle();
    if (error) throw error;
    let list: unknown;
    try { list = JSON.parse(data?.setting_value || '[]'); } catch { list = []; }
    return (Array.isArray(list) ? list : []).flatMap(p => { const read = Kept.safeParse(p); return read.success ? [read.data] : []; });
};
const write = async (promos: Promo[]): Promise<void> => {
    const { error } = await supabase.from('system_settings').upsert({ setting_key: KEY, setting_value: JSON.stringify(promos), description: 'Promociones de otras tiendas (/promo)', updated_at: new Date().toISOString() }, { onConflict: 'setting_key' });
    if (error) throw error;
    kept = null;
};

const freeId = (name: string, taken: Promo[]): string => {
    const words = slugOf(name), base = (words.length <= 48 ? words : words.slice(0, 49).replace(/-[^-]*$/, '')) || 'promo';
    for (let n = 1; ; n++) { const id = n === 1 ? base : `${base}-${n}`; if (!taken.some(p => p.id === id)) return id; }
};
/** Adds promotions, or changes those with the same id or the same link: whoever sees one again only writes it down again. */
export const savePromos = async (inputs: PromoInput[], today = dayInMexico()): Promise<{ added: number; changed: number; promos: Promo[] }> => {
    const promos = await readPromos();
    let added = 0, changed = 0;
    for (const input of inputs) {
        const same = promos.findIndex(p => p.id === input.id), at = same >= 0 ? same : promos.findIndex(p => p.url === input.url);
        const now = { ...input, seen: input.seen ?? today, ends: input.over && !(input.ends && input.ends < today) ? today : input.ends };
        if (at >= 0) { promos[at] = { ...now, id: promos[at].id }; changed++; } else { promos.push({ ...now, id: freeId(input.name, promos) }); added++; }
    }
    const left = promos.filter(p => stillKept(p, today));
    await write(left);
    return { added, changed, promos: left };
};
export const dropPromo = async (id: string): Promise<boolean> => {
    const promos = await readPromos(), left = promos.filter(p => p.id !== id);
    if (left.length === promos.length) return false;
    await write(left);
    return true;
};

/** Read by everybody who opens the page: kept for a moment. */
const MEMORY_MS = Number(process.env.PAGES_MEMORY_MS ?? 10_000);
let kept: { until: number; promos: Promise<Promo[]> } | null = null;
const known = (): Promise<Promo[]> => {
    if (!kept || kept.until <= Date.now()) {
        const promos = readPromos();
        kept = { until: Date.now() + MEMORY_MS, promos };
        promos.catch(() => { kept = null; });
    }
    return kept.promos;
};
/** Since when the page says what it says; null while there is nothing to read. */
export const promosSince = async (today = dayInMexico()): Promise<string | null> => inOrder(await known(), today).live.reduce<string | null>((day, p) => (day === null || p.seen > day ? p.seen : day), null);

const ENDED = 5, OWN = 8, ASKED = 6;
/** Something that cannot be read leaves a gap, never a broken page. */
const quietly = async <T, N>(work: Promise<T>, nothing: N): Promise<T | N> => { try { return await work; } catch (err) { console.error('[promo]', (err as Error).message); return nothing; } };
const byWords = async (q: string): Promise<WholesaleProduct[]> => ((await orNothing(lookAt({ q }), null))?.cards ?? []).map(c => c[0]).filter(p => p.in_stock && !!p.images?.[0] && presentable(p)).slice(0, OWN);
/** One of each promotion in turn, so that the first does not fill the rows alone. */
const inTurn = (lists: WholesaleProduct[][]): WholesaleProduct[] => {
    const goods = new Map<string, WholesaleProduct>();
    for (let i = 0; goods.size < OWN && lists.some(l => l.length > i); i++) for (const l of lists) if (l[i] && goods.size < OWN) goods.set(l[i].code, l[i]);
    return [...goods.values()];
};

/** One page as it is today: what can still be had, on the last page what has just ended, and our own goods of the kind. Beyond the last page stands the last one. */
export const promoView = async (asked = 1, today = dayInMexico()): Promise<PromoView> => {
    const { live, over } = inOrder(await known(), today), pages = Math.max(1, Math.ceil(live.length / PER_PAGE)), page = Math.min(Math.max(1, asked), pages);
    const shown = live.slice((page - 1) * PER_PAGE, page * PER_PAGE), ended = page === pages ? over.filter(p => stillShown(p, today)).slice(0, ENDED) : [], all = [...shown, ...ended];
    const codes = [...new Set(all.flatMap(p => p.goods))], there = new Map((codes.length > 0 ? await quietly(goodsBy(codes), []) : []).filter(p => p.in_stock && p.images?.[0]).map(p => [p.code, p]));
    const chosen = all.map(p => p.goods.flatMap(code => there.get(code) ?? []));
    // Where nobody chose goods, or they have sold out: what our own search finds.
    await Promise.all(all.map((p, i) => ({ p, i })).filter(({ p, i }) => chosen[i].length === 0 && p.q).slice(0, ASKED).map(async ({ p, i }) => { chosen[i] = await quietly(byWords(p.q!), []); }));
    const cards = all.map((p, i): PromoCard => ({
        id: p.id, name: p.name, shop: p.shop, url: p.url, image: p.image, price: p.price, was: p.was, ends: p.ends, seen: p.seen, off: offOf(p),
        own: chosen[i].length > 0 ? { from: Math.min(...chosen[i].map(g => unitPrice(g, minimum(g)))), path: p.q ? `${WHOLESALE_PATH}?q=${encodeURIComponent(p.q)}` : wholesalePath(chosen[i][0].code) } : null,
    }));
    return { today, page, pages, promos: cards.slice(0, shown.length), over: cards.slice(shown.length), goods: inTurn(chosen.slice(0, shown.length)) };
};
