import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Camera, ExternalLink, FileUp, Images, Megaphone, Plus, X } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import type { WholesaleAsk, WholesaleChange, WholesaleInput, WholesaleProduct, WholesaleStock } from '../types/admin';
import { AgentLine, Button, ChoiceChip, EmptyState, Field, IconButton, Switch, buttonClass, inputClass } from '@/components/ui/primitives';
import { ConfirmSheet, Sheet } from '@/components/ui/Sheet';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { compressImage, getFullDataUrl } from '@/services/utils';
import { storeSmallCopy, uploadWholesalePicture } from '@/services/smallPicture';
import { smallCopy } from '@/services/imageOptimizer';
import { SHOPS, shopName } from '@/features/mayoreo/shops';
import { SmallPicture } from '@/features/mayoreo/ProductPicture';
import { EMPTY_FORM, checkForm, formOf, inputOf, type WholesaleForm } from '../utils/wholesaleForm';
import { WholesaleImport } from '../components/WholesaleImport';
import { GroupField, GroupSheet, groupName } from '../components/GroupPicker';
import { PromoSheet, type Promoted } from '../components/PromoSheet';
import { inParallel } from '../utils/wholesaleImport';
import { readPasted } from '../../../api/_lib/domain/wholesaleOrders';
import { categoryById, classify, groupById } from '../../../api/_lib/domain/wholesaleGroups';
import { branded, forbidden } from '../../../api/_lib/domain/wholesaleChecks';
import { amount, type WholesaleProduct as PublicProduct } from '../../../api/_lib/domain/wholesaleOrder';
import { useNavigate } from 'react-router-dom';

const MAX_PHOTOS = 6;
const pesos = (n: number) => `MX$${amount(n)}`;
const digits = (v: string, decimals = false) => v.replace(/,/g, '').replace(decimals ? /[^\d.]/g : /\D/g, '').slice(0, 9);

const Toggle: React.FC<{ title: string; note?: string; on: boolean; onChange: (on: boolean) => void }> = ({ title, note, on, onChange }) => {
    const id = useId();
    return (
        <div className="flex min-h-[58px] items-center gap-3 border-t border-gray-200 py-1.5">
            <span className="min-w-0 flex-1"><span id={id} className="block text-[15px] font-semibold">{title}</span>{note && <span className="block text-[13px] text-gray-500">{note}</span>}</span>
            <Switch on={on} onChange={onChange} labelledBy={id} />
        </div>
    );
};

/** 上新 / 修改: photos and a few words in Chinese; the AI writes the Spanish. */
const Editor: React.FC<{ product: WholesaleProduct | null; onClose: () => void; onSaved: (p: WholesaleProduct) => void; onDeleted: (id: string) => void; onPromote: (p: WholesaleProduct) => void }> = ({ product, onClose, onSaved, onDeleted, onPromote }) => {
    const [start] = useState<WholesaleForm>(() => (product ? formOf(product) : EMPTY_FORM));
    const [form, setForm] = useState(start);
    const [uploading, setUploading] = useState(false);
    const [writing, setWriting] = useState(false);
    const [saving, setSaving] = useState(false);
    const [asking, setAsking] = useState<'leave' | 'delete' | null>(null);
    const [tried, setTried] = useState(false);
    const gallery = useRef<HTMLInputElement>(null);
    const camera = useRef<HTMLInputElement>(null);
    /** The first photo as the AI needs it; only known for photos added in this visit. */
    const photo = useRef<string | undefined>(undefined);
    const latest = useRef(form);
    latest.current = form;
    const lang = getAdminLang();

    const set = (p: Partial<WholesaleForm>) => setForm(f => ({ ...f, ...p }));
    const problem = checkForm(form);
    const dirty = JSON.stringify(form) !== JSON.stringify(start);
    const floor = Number(form.floor) || 0;
    const below = floor > 0 ? form.tiers.findIndex(t => Number(t.price) > 0 && Number(t.price) < floor) : -1;
    const names = `${form.title_es} ${form.title_zh}`, never = forbidden(names), brand = never ? null : branded(names);

    const write = async (all: boolean) => {
        const note = latest.current.note.trim() || latest.current.title_zh.trim();
        if (note.length < 2 && !photo.current) { toast.error('先加一张照片，或写几个字'); return; }
        setWriting(true);
        try {
            const { data } = await adminApi.suggestWholesale({ note, image: photo.current });
            if (!data) return;
            // The first pass only fills what is empty; asking again rewrites the texts.
            setForm(f => ({
                ...f,
                title_es: all || !f.title_es.trim() ? data.title_es : f.title_es,
                title_zh: f.title_zh.trim() ? f.title_zh : data.title_zh,
                description_es: all || !f.description_es.trim() ? data.description_es : f.description_es,
                grp: all || !f.grp ? data.grp ?? f.grp : f.grp,
                shops: all || f.shops.length === 0 ? data.shops : f.shops,
            }));
        } catch (err) {
            toast.error(getAdminErrorMessage(err, 'AI 没写成功'));
        } finally {
            setWriting(false);
        }
    };

    const addPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? []).slice(0, MAX_PHOTOS - form.images.length);
        e.target.value = '';
        if (files.length === 0) return;
        setUploading(true);
        const first = form.images.length === 0;
        try {
            for (const f of files) {
                const small = await compressImage(f, 1200, 0.82, 220);
                const data = await getFullDataUrl(small);
                if (!photo.current && first) photo.current = data;
                const size = await new Promise<{ width: number; height: number } | undefined>(done => {
                    const img = new Image();
                    img.onload = () => done({ width: img.naturalWidth, height: img.naturalHeight });
                    img.onerror = () => done(undefined);
                    img.src = data;
                });
                const url = await uploadWholesalePicture(small, size);
                if (!url) throw new Error('照片没有上传成功');
                setForm(now => ({ ...now, images: [...now.images, url].slice(0, MAX_PHOTOS) }));
            }
            if (first && !latest.current.title_es.trim()) void write(false);
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '照片没有上传成功'));
        } finally {
            setUploading(false);
        }
    };

    const save = async () => {
        setTried(true);
        if (problem) { toast.error(problem); return; }
        setSaving(true);
        try {
            const { data } = await adminApi.saveWholesale(product?.id ?? null, inputOf(form, product?.ref ?? null) as WholesaleInput);
            toast.success(form.shown ? '已保存，顾客一分钟内能看到' : '已保存，顾客看不到');
            if (data) onSaved(data);
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '保存失败'));
        } finally {
            setSaving(false);
        }
    };
    const remove = async () => {
        if (!product) return;
        setSaving(true);
        try {
            await adminApi.deleteWholesale(product.id);
            toast.success('已删除');
            onDeleted(product.id);
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '删除失败'));
            setSaving(false);
            setAsking(null);
        }
    };
    const leave = () => (dirty ? setAsking('leave') : onClose());
    const number = (id: string, value: string, onChange: (v: string) => void, placeholder: string, label: string, decimals = false) => (
        <input id={id} inputMode={decimals ? 'decimal' : 'numeric'} autoComplete="off" aria-label={label} value={value} placeholder={placeholder} onChange={e => onChange(digits(e.target.value, decimals))} className={inputClass} />
    );

    return (
        <>
            <Sheet
                open
                variant="full"
                onClose={leave}
                dismissible={!saving}
                labelledBy="wholesale-title"
                bodyClassName="px-5 pb-10"
                header={
                    <div className="mx-auto flex h-14 w-full max-w-xl items-center gap-1 px-2 md:px-0">
                        <IconButton onClick={leave} disabled={saving} aria-label="关闭"><X size={22} /></IconButton>
                        <h1 id="wholesale-title" className="min-w-0 flex-1 truncate text-[17px] font-bold">{product ? '修改批发商品' : '批发上新'}</h1>
                        {product && <span data-no-translate className="pr-3 text-sm font-semibold text-gray-500">{product.code}</span>}
                    </div>
                }
                footer={
                    <div className="mx-auto w-full max-w-xl">
                        {tried && problem && <p role="alert" className="mb-2 text-center text-sm font-semibold text-red-700">{problem}</p>}
                        <Button block size="lg" loading={saving} disabled={uploading} onClick={save}>{uploading ? '照片上传中' : '保存'}</Button>
                    </div>
                }
            >
                <div className="mx-auto w-full max-w-xl space-y-7 pt-1">
                    <input ref={gallery} type="file" accept="image/*" multiple className="hidden" tabIndex={-1} aria-hidden="true" onChange={addPhotos} />
                    <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" tabIndex={-1} aria-hidden="true" onChange={addPhotos} />
                    <section>
                        {form.images.length > 0 && (
                            <ul className="mb-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                                {form.images.map((src, i) => (
                                    <li key={src} className="relative">
                                        <button type="button" aria-label={i === 0 ? '封面' : '设为封面'} onClick={() => set({ images: [src, ...form.images.filter(x => x !== src)] })} className={`block aspect-square w-full overflow-hidden rounded-2xl border-2 bg-gray-100 ${i === 0 ? 'border-gray-900' : 'border-transparent'}`}>
                                            <img src={getOptimizedImageUrl(src, 'thumbnail')} alt="" className="h-full w-full object-cover" />
                                        </button>
                                        <button type="button" aria-label="删除照片" onClick={() => set({ images: form.images.filter(x => x !== src) })} className="absolute -right-1.5 -top-1.5 grid h-9 w-9 place-items-center"><span className="grid h-6 w-6 place-items-center rounded-full bg-gray-900 text-white"><X size={14} strokeWidth={2.5} /></span></button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {form.images.length < MAX_PHOTOS && (
                            <div className="flex gap-2.5">
                                <Button variant={form.images.length ? 'secondary' : 'primary'} className="flex-1" loading={uploading} icon={<Camera size={18} />} onClick={() => camera.current?.click()}>拍照</Button>
                                <Button variant="secondary" className="flex-1" disabled={uploading} icon={<Images size={18} />} onClick={() => gallery.current?.click()}>选照片</Button>
                            </div>
                        )}
                        <p className="mt-2 text-[13px] text-gray-500">第一张是封面，最多 6 张。</p>
                    </section>

                    <section>
                        <Field label="用中文说说这是什么" htmlFor="w-note" hint="AI 用它和照片写西语，顾客看不到这段话。">
                            <textarea id="w-note" rows={2} maxLength={600} value={form.note} onChange={e => set({ note: e.target.value })} placeholder="F9 蓝牙耳机，带充电盒，黑白两色" className={`${inputClass} resize-none`} />
                        </Field>
                        {writing
                            ? <AgentLine className="mt-3 animate-pulse">AI 正在写西语</AgentLine>
                            : <Button size="sm" variant="agent" className="mt-3" onClick={() => write(true)}>{form.title_es ? '重新写西语' : '让 AI 写西语'}</Button>}
                    </section>

                    <section className="space-y-5">
                        <Field label="西语名称（顾客看到的）" htmlFor="w-es"><input id="w-es" value={form.title_es} maxLength={120} onChange={e => set({ title_es: e.target.value })} className={inputClass} /></Field>
                        <Field label="中文名称" htmlFor="w-zh"><input id="w-zh" value={form.title_zh} maxLength={120} onChange={e => set({ title_zh: e.target.value })} className={inputClass} /></Field>
                        <Field label="西语介绍" htmlFor="w-desc"><textarea id="w-desc" rows={3} maxLength={600} value={form.description_es} onChange={e => set({ description_es: e.target.value })} className={`${inputClass} resize-none`} /></Field>
                    </section>

                    <section>
                        <h2 className="text-base font-bold">批发价</h2>
                        <p className="mt-0.5 text-sm text-gray-600">买得越多越便宜，最多三档，不用的空着。</p>
                        <div className="mt-3 space-y-2.5">
                            {form.tiers.map((tier, i) => (
                                <div key={i} className="grid grid-cols-[1fr_1fr] gap-2.5">
                                    <label className="relative block"><span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-gray-500">满</span><input inputMode="numeric" autoComplete="off" aria-label="起订件数" value={tier.min} onChange={e => set({ tiers: form.tiers.map((t, j) => (j === i ? { ...t, min: digits(e.target.value) } : t)) })} className={`${inputClass} !pl-10 !pr-10 text-right font-semibold`} /><span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[15px] text-gray-500">件</span></label>
                                    <label className="relative block"><span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-gray-500">MX$</span><input inputMode="decimal" autoComplete="off" aria-label="每件价格" value={tier.price} onChange={e => set({ tiers: form.tiers.map((t, j) => (j === i ? { ...t, price: digits(e.target.value, true) } : t)) })} className={`${inputClass} !pl-14 !pr-14 text-right font-semibold`} /><span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[15px] text-gray-500">每件</span></label>
                                </div>
                            ))}
                        </div>
                        <div className="mt-5 grid grid-cols-2 gap-2.5">
                            <Field label="进价" htmlFor="w-cost" hint={Number(form.cost) > 0 && Number(form.tiers[0].price) > 0 ? `毛利 ${Math.round((1 - Number(form.cost) / Number(form.tiers[0].price)) * 100)}%` : '一件的进价，只有后台能看到'}>{number('w-cost', form.cost, v => set({ cost: v }), 'MX$', '进价', true)}</Field>
                            <Field label="底价" htmlFor="w-floor" hint="只有后台能看到，谈价时参考。">{number('w-floor', form.floor, v => set({ floor: v }), 'MX$', '底价', true)}</Field>
                        </div>
                        {below >= 0 && <p className="mt-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">有一档价格低于底价，请确认。</p>}
                    </section>

                    <section>
                        <h2 className="mb-3 text-base font-bold">包装</h2>
                        <div className="grid grid-cols-3 gap-2.5">
                            <Field label="每次加几件" htmlFor="w-step">{number('w-step', form.step, v => set({ step: v }), '1', '每次加几件')}</Field>
                            <Field label="一箱几件" htmlFor="w-box">{number('w-box', form.box_units, v => set({ box_units: v }), '', '一箱几件')}</Field>
                            <Field label="一箱几公斤" htmlFor="w-kg">{number('w-kg', form.box_weight, v => set({ box_weight: v }), '', '一箱几公斤', true)}</Field>
                        </div>
                        <Field className="mt-5" label="卖的是一套时，一套几件" htmlFor="w-pack" hint="比如一板四个发夹卖一个价，就填四。顾客会看到每包几件。单件卖就空着。">{number('w-pack', form.pack, v => set({ pack: v }), '', '一套几件')}</Field>
                    </section>

                    <section>
                        <h2 className="mb-2.5 text-base font-bold">分类</h2>
                        <GroupField value={form.grp} read={classify([form.title_es, form.title_zh], product?.filed)} onPick={grp => set({ grp })} />
                        <Field className="mt-5" label="从哪个仓库发" htmlFor="w-depot" hint="填仓库编号。不同仓库的商品分开发包裹，顾客看得到编号。"><input id="w-depot" value={form.depot} maxLength={12} autoComplete="off" onChange={e => set({ depot: e.target.value })} placeholder="11" className={inputClass} /></Field>
                        <div className="mt-5 grid grid-cols-2 gap-2.5">
                            <Field label="供应商" htmlFor="w-supplier" hint="顾客看不到"><input id="w-supplier" value={form.supplier} maxLength={120} autoComplete="off" onChange={e => set({ supplier: e.target.value })} className={inputClass} /></Field>
                            <Field label="供应商的货号" htmlFor="w-sku" hint="会写在采购单上"><input id="w-sku" value={form.sku} maxLength={120} autoComplete="off" onChange={e => set({ sku: e.target.value })} className={inputClass} /></Field>
                        </div>
                        <h2 className="mb-2.5 mt-6 text-base font-bold">适合哪些店</h2>
                        <div data-no-translate className="flex flex-wrap gap-2">{SHOPS.map(id => <ChoiceChip key={id} selected={form.shops.includes(id)} onClick={() => set({ shops: form.shops.includes(id) ? form.shops.filter(x => x !== id) : [...form.shops, id] })}>{shopName(id, lang)}</ChoiceChip>)}</div>
                    </section>

                    <section className="border-b border-gray-200">
                        <Toggle title="有货" note="关掉后显示已售完，不能下单" on={form.in_stock} onChange={in_stock => set({ in_stock })} />
                        <Toggle title="在网站显示" on={form.shown} onChange={shown => set({ shown })} />
                    </section>
                    {form.doubt && !form.shown && <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold leading-5 text-amber-900">要你先定：<span data-no-translate>{form.doubt}</span>。决定卖，就打开“在网站显示”再保存。</p>}
                    {(never || brand) && <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold leading-5 text-amber-900">{never ? '名称里有不能卖的东西：' : '名称里有别人的品牌或卡通形象，没有授权不要显示：'}<span data-no-translate>{(never ?? brand)!.word}</span></p>}
                    {product && (
                        <div className="space-y-2">
                            <Button block variant="secondary" icon={<Megaphone size={18} />} onClick={() => onPromote(product)}>推广这款</Button>
                            <Button block variant="ghost" className="!text-red-700" onClick={() => setAsking('delete')}>删除商品</Button>
                        </div>
                    )}
                </div>
            </Sheet>
            <ConfirmSheet open={asking === 'leave'} onClose={() => setAsking(null)} onConfirm={onClose} destructive title="不保存就离开？" description="这次填写的内容会丢失。" confirmLabel="不保存" cancelLabel="继续填写" />
            <ConfirmSheet open={asking === 'delete'} onClose={() => setAsking(null)} onConfirm={remove} busy={saving} destructive title="删除商品？" description="删除后不能恢复。只是缺货的话，关掉有货就行。" confirmLabel="删除" cancelLabel="取消" />
        </>
    );
};

type Show = NonNullable<WholesaleAsk['show']>;
const SHOWS: { id: Show; name: string }[] = [{ id: 'all', name: '全部' }, { id: 'active', name: '顾客能看到' }, { id: 'hidden', name: '藏着的' }, { id: 'doubt', name: '要先定的' }, { id: 'out', name: '缺货' }];
const CHANGES: { name: string; change: WholesaleChange }[] = [
    { name: '都显示', change: { status: 'active' } }, { name: '都藏起来', change: { status: 'hidden' } },
    { name: '都有货', change: { in_stock: true } }, { name: '都缺货', change: { in_stock: false } },
];
/** For what waits for a decision. */
const DECIDE: { name: string; change: WholesaleChange }[] = [
    { name: '都可以卖，显示出来', change: { status: 'active', settled: true } }, { name: '都不卖，继续藏着', change: { status: 'hidden', settled: true } },
];
/** Of the price: 0.88 leaves 12 %. */
const USUAL = '0.88';
const PAGE = 50;
const text = 'min-h-11 font-bold text-brand-700 rounded-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200';

/** Older pictures have no small copy yet: makes them, a few at a time, without touching the products. */
const useSmallCopies = () => {
    const [left, setLeft] = useState<number | null>(null);
    const run = async () => {
        setLeft(0);
        let made = 0;
        try {
            for (let page = 1, more = true; more; page++) {
                const { data } = await adminApi.getWholesale({}, page);
                const pictures = (data?.products ?? []).flatMap(p => p.images);
                more = page * PAGE < (data?.found ?? 0);
                setLeft((data?.found ?? 0) - Math.min(page * PAGE, data?.found ?? 0));
                await inParallel(pictures, 6, async src => {
                    // Imported pictures come with theirs.
                    const small = /\/m-[0-9a-f]{20}_/.test(src) ? null : smallCopy(src);
                    if (!small || (await fetch(small, { method: 'HEAD' }).catch(() => null))?.ok) return;
                    const blob = await (await fetch(src)).blob();
                    if (await storeSmallCopy(src, new File([blob], 'x', { type: blob.type }))) made++;
                });
            }
            toast.success(made > 0 ? `做好了 ${made} 张小图` : '小图都已经有了');
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '没有做完，再点一次会接着做'));
        } finally {
            setLeft(null);
        }
    };
    return { left, run };
};

/** 批发商品: what shops see at /mayoreo, managed from a phone. Thousands of products stay on the server; the page asks for fifty at a time. */
export const WholesaleProducts: React.FC = () => {
    const navigate = useNavigate();
    const lang = getAdminLang();
    const [stock, setStock] = useState<WholesaleStock | null>(null);
    const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
    const [products, setProducts] = useState<WholesaleProduct[]>([]);
    const [page, setPage] = useState(1);
    const [loadingMore, setLoadingMore] = useState(false);
    const [query, setQuery] = useState('');
    const [ask, setAsk] = useState<WholesaleAsk>({ show: 'all' });
    const [editing, setEditing] = useState<WholesaleProduct | 'new' | null>(null);
    const [importing, setImporting] = useState(false);
    const [asking, setAsking] = useState<{ name: string; change: WholesaleChange } | null>(null);
    const [filing, setFiling] = useState(false);
    const [changing, setChanging] = useState(false);
    const [promoting, setPromoting] = useState<Promoted | null>(null);
    const [pricing, setPricing] = useState<{ by: string; count: number | null; busy: boolean } | null>(null);
    const [sorting, setSorting] = useState<number | null>(null);
    const copies = useSmallCopies();

    // A customer's message or link belongs to the orders.
    const pasted = useMemo(() => readPasted(query), [query]);
    const isOrder = !!pasted.number || pasted.list.includes('.');
    useEffect(() => {
        const q = query.trim();
        if (isOrder || (ask.q ?? '') === q) return;
        const wait = setTimeout(() => setAsk(a => ({ ...a, q: q || undefined })), 300);
        return () => clearTimeout(wait);
    }, [query, isOrder, ask.q]);

    const latest = useRef(0);
    /** Everything anew from the top; `counts`: only the numbers, the list stays where one is. */
    const load = useCallback(async (by: WholesaleAsk, counts = false) => {
        const turn = ++latest.current;
        if (!counts) setState(s => (s === 'ready' ? s : 'loading'));
        try {
            const { data } = await adminApi.getWholesale(by);
            if (turn !== latest.current || !data) return;
            setStock(data);
            if (!counts) { setProducts(data.products); setPage(1); }
            setState(data.ready === false ? 'missing' : 'ready');
        } catch (err) {
            if (turn !== latest.current) return;
            toast.error(getAdminErrorMessage(err, '加载失败'));
            setState(s => (s === 'ready' ? s : 'failed'));
        }
    }, []);
    useEffect(() => { void load(ask); }, [load, ask]);
    const more = async () => {
        setLoadingMore(true);
        try {
            const { data } = await adminApi.getWholesale(ask, page + 1);
            const there = new Set(products.map(p => p.id));
            setProducts(list => [...list, ...(data?.products ?? []).filter(p => !there.has(p.id))]);
            setPage(n => n + 1);
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '加载失败'));
        } finally {
            setLoadingMore(false);
        }
    };

    const put = (p: WholesaleProduct) => setProducts(list => (list.some(x => x.id === p.id) ? list.map(x => (x.id === p.id ? p : x)) : [p, ...list]));
    const changeAll = async () => {
        if (!asking || !stock) return;
        setChanging(true);
        try {
            await adminApi.changeAllWholesale(ask, stock.found, asking.change);
            toast.success('已经改好，顾客一分钟内能看到');
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '操作失败'));
        } finally {
            setChanging(false);
            setAsking(null);
            void load(ask);
        }
    };
    /** New prices from the cost: how many it would change, then really. */
    const by = Number(pricing?.by) || 0, asked = pricing?.by;
    useEffect(() => {
        if (asked === undefined || !(by >= 0.3 && by <= 1)) return;
        let over = false;
        const wait = setTimeout(() => { adminApi.repriceWholesale(ask, by).then(({ data }) => { if (!over) setPricing(now => now && { ...now, count: data?.changed ?? null }); }, err => { if (!over) toast.error(getAdminErrorMessage(err, '没有算出来')); }); }, 350);
        return () => { over = true; clearTimeout(wait); };
    }, [asked, by, ask]);
    const reprice = async () => {
        setPricing(now => now && { ...now, busy: true });
        try {
            const { data } = await adminApi.repriceWholesale(ask, by, true);
            toast.success(`改好了 ${(data?.changed ?? 0).toLocaleString('en-US')} 款的价格`);
            setPricing(null);
            void load(ask);
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '操作失败'));
            setPricing(now => now && { ...now, busy: false });
        }
    };
    const setInStock = async (p: WholesaleProduct, in_stock: boolean) => {
        put({ ...p, in_stock });
        try {
            await adminApi.switchWholesale(p.id, { in_stock });
        } catch (err) {
            put(p);
            toast.error(getAdminErrorMessage(err, '操作失败'));
        }
    };
    /** The assistant files what the names do not say, sixty at a time, until nothing is left or it knows no better. */
    const sortAll = async () => {
        let done = 0;
        setSorting(0);
        try {
            for (;;) {
                const { data } = await adminApi.sortWholesale();
                if (!data || data.changed === 0) break;
                done += data.changed;
                setSorting(done);
                if (data.left === 0) break;
            }
            if (done > 0) toast.success(`归好了 ${done} 款`); else toast('剩下的 AI 也认不出来，请手动归类');
        } catch (err) {
            toast.error(getAdminErrorMessage(err, 'AI 没有归好'));
        } finally {
            setSorting(null);
            void load(ask);
        }
    };

    const slug = ask.slug ?? '', category = categoryById(groupById(slug)?.category ?? slug);
    const open = stock?.categories.find(x => x.id === category?.id);
    const strip = 'no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0';
    const chip = (id: string | undefined, name: string, count: number, on: boolean) => <ChoiceChip key={id ?? 'all'} selected={on} onClick={() => setAsk(a => ({ ...a, slug: id }))} className="flex-shrink-0">{name} <span className="font-normal">{count.toLocaleString('en-US')}</span></ChoiceChip>;
    const big = (stock?.total ?? 0) > 8, all = stock?.categories.reduce((n, x) => n + x.count, 0) ?? 0;

    return (
        <div className="mx-auto max-w-3xl pb-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold text-gray-900">批发商品</h1>
                    <a href={slug ? `/mayoreo/c/${slug}` : '/mayoreo'} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-700">看顾客看到的页面<ExternalLink size={14} aria-hidden="true" /></a>
                </div>
                <div className="flex gap-2.5">
                    <Button variant="secondary" icon={<FileUp size={18} />} disabled={state !== 'ready'} onClick={() => setImporting(true)}>批量导入</Button>
                    <Button icon={<Plus size={18} />} disabled={state !== 'ready'} onClick={() => setEditing('new')}>上新</Button>
                </div>
            </div>

            {state === 'loading' ? (
                <div className="mt-4 animate-pulse space-y-3" role="status" aria-label="加载中">{[0, 1, 2].map(i => <div key={i} className="h-24 rounded-3xl bg-gray-200/60" />)}</div>
            ) : state === 'missing' ? (
                <p className="mt-4 rounded-3xl bg-amber-50 p-5 text-[15px] font-medium leading-6 text-amber-900">批发的数据表还没有建好，现在不能上新。</p>
            ) : state === 'failed' || !stock ? (
                <Button variant="secondary" className="mt-4" onClick={() => load(ask)}>重试</Button>
            ) : stock.total === 0 && products.length === 0 ? (
                <div className="mt-4 rounded-3xl bg-white p-2"><EmptyState title="还没有批发商品" hint="拍张照片，用中文说说是什么，AI 会写好西语。填上价格就能卖。" action={<Button onClick={() => setEditing('new')}>上第一件</Button>} /></div>
            ) : (
                <>
                    {big && <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索名称、编号、货号" aria-label="搜索名称、编号、货号" className={`${inputClass} mt-3`} />}
                    {isOrder ? (
                        <div className="mt-3 rounded-3xl bg-white p-4">
                            <p className="text-[15px] leading-[22px]">这是客户的订单，请到批发订单里处理。</p>
                            <Button className="mt-3" onClick={() => navigate('/admin/mayoreo-orders', { state: { find: query } })}>打开订单</Button>
                        </div>
                    ) : <>
                    {big && (
                        <>
                            {stock.categories.length > 1 && <div data-no-translate role="group" aria-label="分类" className={strip}>
                                {chip(undefined, lang === 'es' ? 'Todas las categorías' : '全部分类', all, !slug)}
                                {stock.categories.map(x => chip(x.id, categoryById(x.id)!.name[lang], x.count, category?.id === x.id))}
                            </div>}
                            {open && open.groups.length > 1 && (
                                <div data-no-translate role="group" aria-label="小类" className={strip}>
                                    {chip(open.id, lang === 'es' ? 'Todo' : '全部', open.count, slug === open.id)}
                                    {open.groups.map(g => chip(g.id, groupById(g.id)!.name[lang], g.count, slug === g.id))}
                                </div>
                            )}
                            <div className="mt-3 flex flex-wrap gap-2">
                                {SHOWS.filter(s => s.id !== 'doubt' || stock.shows.doubt > 0 || ask.show === 'doubt').map(s => <ChoiceChip key={s.id} selected={ask.show === s.id} onClick={() => setAsk(a => ({ ...a, show: s.id }))}>{s.name} <span className="font-normal">{stock.shows[s.id].toLocaleString('en-US')}</span></ChoiceChip>)}
                                {stock.depots.length > 1 && (
                                    <select aria-label="仓库" value={ask.depot ?? '*'} onChange={e => { const v = e.target.value; setAsk(a => ({ ...a, depot: v === '*' ? undefined : v })); }} className="min-h-[44px] rounded-full border-[1.5px] border-gray-300 bg-white px-4 text-sm font-semibold focus:border-gray-900 focus:outline-none focus:ring-4 focus:ring-brand-100">
                                        <option value="*">全部仓库</option>
                                        {stock.depots.map(d => <option key={d.id} value={d.id}>{d.id ? `仓库 ${d.id}：${d.count} 款` : `没写仓库：${d.count} 款`}</option>)}
                                    </select>
                                )}
                            </div>
                            {stock.unsorted > 0 && (
                                <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-3xl bg-blush px-4 py-2.5">
                                    <AgentLine className={sorting !== null ? 'animate-pulse motion-reduce:animate-none' : ''}>{sorting !== null ? `AI 正在归类，已经归好 ${sorting} 款` : `${stock.unsorted.toLocaleString('en-US')} 款从名称认不出分类`}</AgentLine>
                                    {sorting === null && <button type="button" className={`${text} text-sm`} onClick={sortAll}>让 AI 归类</button>}
                                </div>
                            )}
                            {stock.found > 0 && (
                                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                                    <span className="text-gray-500">{`这 ${stock.found.toLocaleString('en-US')} 款一起：`}</span>
                                    {(ask.show === 'doubt' ? DECIDE : CHANGES).map(x => <button key={x.name} type="button" className={text} onClick={() => setAsking(x)}>{x.name}</button>)}
                                    <button type="button" className={text} onClick={() => setFiling(true)}>改分类</button>
                                    <button type="button" className={text} onClick={() => setPricing({ by: USUAL, count: null, busy: false })}>按进价定价</button>
                                    {slug && <button type="button" className={text} onClick={() => setPromoting({ slug })}>推广这一类</button>}
                                </div>
                            )}
                        </>
                    )}
                    <ul className="mt-2 divide-y divide-gray-200 rounded-3xl bg-white px-4">
                        {products.map(p => (
                            <li key={p.id} className="flex items-center gap-3 py-3.5">
                                <button type="button" onClick={() => setEditing(p)} className="flex min-w-0 flex-1 items-center gap-3.5 rounded-2xl text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                    <span className={`block h-[72px] w-[72px] flex-shrink-0 overflow-hidden rounded-2xl bg-gray-100 ${p.in_stock && p.status === 'active' ? '' : 'opacity-50'}`}>{p.images[0] && <SmallPicture src={p.images[0]} className="h-full w-full object-cover" />}</span>
                                    <span className="min-w-0 flex-1">
                                        <span data-no-translate className="block truncate text-[15px] font-bold">{lang === 'es' ? p.title_es : p.title_zh || p.title_es}</span>
                                        <span data-no-translate className="block truncate text-[13px] text-gray-500">{[lang === 'es' ? p.title_zh : p.title_es, p.code].filter(Boolean).join(' · ')}</span>
                                        <span className="mt-0.5 block text-sm font-semibold">{p.tiers.map(t => `${t.min}+ ${pesos(t.price)}`).join(' · ')}{p.pack ? <span className="font-normal text-gray-500">{` · 每包 ${p.pack} 件`}</span> : null}</span>
                                        <span className="block truncate text-[13px] text-gray-500">
                                            {p.status === 'hidden' && <span className="font-semibold text-amber-800">顾客看不到 </span>}
                                            <span data-no-translate>{groupName(p.group)}</span>{p.depot && <span data-no-translate>{lang === 'es' ? ` · bodega ${p.depot}` : ` · ${p.depot} 号仓`}</span>}{p.cost ? <span>{` · 进价 ${pesos(Number(p.cost))}`}</span> : null}{p.floor_price ? <span>{` · 底价 ${pesos(p.floor_price)}`}</span> : null}
                                        </span>
                                        {p.doubt && <span className="block truncate text-[13px] font-semibold text-amber-800">要先定：<span data-no-translate>{p.doubt}</span></span>}
                                    </span>
                                </button>
                                <span className="flex w-16 flex-shrink-0 flex-col items-center gap-1"><Switch on={p.in_stock} onChange={on => setInStock(p, on)} label="有货" /><span className="text-center text-[12px] leading-4 text-gray-500">{p.in_stock ? '有货' : '缺货'}</span></span>
                            </li>
                        ))}
                        {products.length === 0 && <li className="py-8 text-center text-[15px] leading-[22px] text-gray-500">{/^\S{25,}$/.test(query.trim()) ? '这段文字不是商品名，也不是清单链接。客户的订单会自动出现在批发订单里。' : '没有找到'}</li>}
                    </ul>
                    {stock.found > page * PAGE && <Button variant="secondary" className="mt-4" loading={loadingMore} onClick={more}>{`再看 ${Math.min(PAGE, stock.found - page * PAGE)} 款`}</Button>}
                    </>}
                    <p className="mt-3 text-[13px] text-gray-500">点商品可以修改。客户的订单在批发订单里。</p>
                </>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-x-5">
                <a href="https://wa.me/525545854886" target="_blank" rel="noreferrer" className={buttonClass('ghost', 'sm', '!px-0')}>打开 WhatsApp</a>
                {state === 'ready' && (copies.left === null ? <button type="button" className={buttonClass('ghost', 'sm', '!px-0')} onClick={copies.run}>给旧图片做小图，网页更快</button> : <span className="text-sm text-gray-500">{`正在做小图，还剩 ${copies.left} 款`}</span>)}
            </div>

            {importing && <WholesaleImport onClose={() => setImporting(false)} onChanged={() => load(ask)} />}
            <ConfirmSheet open={!!asking} onClose={() => setAsking(null)} onConfirm={changeAll} busy={changing} title={asking && stock ? `${stock.found.toLocaleString('en-US')} 款${asking.name}？` : ''} description="只改下面列出来的这些商品，之后随时可以改回来。" confirmLabel="确认" cancelLabel="取消" />
            <GroupSheet open={filing} title={stock ? `${stock.found} 款归到哪一类` : ''} value="" onPick={grp => { setFiling(false); setAsking({ name: `归到${groupName(grp)}`, change: { grp } }); }} onClose={() => setFiling(false)} />
            <Sheet open={!!pricing} variant="bottom" size="md" onClose={() => setPricing(null)} dismissible={!pricing?.busy} title="按进价定价" closeLabel="关闭" footer={<Button block size="lg" loading={pricing?.busy} disabled={!pricing?.count} onClick={reprice}>{pricing?.count ? `改 ${pricing.count.toLocaleString('en-US')} 款的价格` : '没有要改的'}</Button>}>
                <div className="space-y-4 pb-4">
                    <p className="text-[15px] leading-[22px] text-gray-600">卖价 = 进价 ÷ 这个数，往上取整到整比索。只改现在筛选出来的、有进价而且只有一档价格的商品，没有进价的不动。</p>
                    <Field label="进价除以" htmlFor="wp-by" hint={by > 0 && by < 1 ? `留 ${Math.round((1 - by) * 1000) / 10}% 毛利。进价 10 比索的卖 ${pesos(Math.ceil(10 / by))}。` : '请填零点三到一之间的数'}><input id="wp-by" inputMode="decimal" autoComplete="off" value={pricing?.by ?? ''} onChange={e => { const v = digits(e.target.value, true).slice(0, 5); setPricing(now => now && { ...now, by: v, count: null }); }} className={inputClass} /></Field>
                </div>
            </Sheet>
            <PromoSheet of={promoting} onClose={() => setPromoting(null)} />
            {editing && (
                <Editor
                    product={editing === 'new' ? null : editing}
                    onClose={() => setEditing(null)}
                    onSaved={p => { put(p); setEditing(null); void load(ask, true); }}
                    onDeleted={id => { setProducts(list => list.filter(x => x.id !== id)); setEditing(null); void load(ask, true); }}
                    onPromote={p => setPromoting({ product: p as unknown as PublicProduct })}
                />
            )}
        </div>
    );
};
