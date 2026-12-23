import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Camera, ExternalLink, FileUp, Images, Plus, X } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import type { WholesaleInput, WholesaleProduct } from '../types/admin';
import { AgentLine, Button, ChoiceChip, EmptyState, Field, IconButton, Switch, buttonClass, inputClass } from '@/components/ui/primitives';
import { ConfirmSheet, Sheet } from '@/components/ui/Sheet';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { compressImage, getFullDataUrl } from '@/services/utils';
import { uploadProductImage } from '@/services/supabase';
import { SHOPS, shopName, wholesaleCategoryName } from '@/features/mayoreo/shops';
import { EMPTY_FORM, checkForm, formOf, inputOf, type WholesaleForm } from '../utils/wholesaleForm';
import { WholesaleImport } from '../components/WholesaleImport';
import { readPasted } from '../../../api/_lib/domain/wholesaleOrders';
import { useNavigate } from 'react-router-dom';
import { WHOLESALE_CATEGORIES } from '../../../api/_lib/domain/shops';

const MAX_PHOTOS = 6;
const pesos = (n: number) => `MX$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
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
const Editor: React.FC<{ product: WholesaleProduct | null; onClose: () => void; onSaved: (p: WholesaleProduct) => void; onDeleted: (id: string) => void }> = ({ product, onClose, onSaved, onDeleted }) => {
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
                category: all || f.category === 'otros' ? data.category : f.category,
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
                const url = await uploadProductImage(small, size);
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
            const { data } = await adminApi.saveWholesale(product?.id ?? null, inputOf(form) as WholesaleInput);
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
                        <div className="mt-5"><Field label="底价" htmlFor="w-floor" hint="只有后台能看到，谈价时参考。">{number('w-floor', form.floor, v => set({ floor: v }), 'MX$', '底价', true)}</Field></div>
                        {below >= 0 && <p className="mt-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">有一档价格低于底价，请确认。</p>}
                    </section>

                    <section>
                        <h2 className="mb-3 text-base font-bold">包装</h2>
                        <div className="grid grid-cols-3 gap-2.5">
                            <Field label="每次加几件" htmlFor="w-step">{number('w-step', form.step, v => set({ step: v }), '1', '每次加几件')}</Field>
                            <Field label="一箱几件" htmlFor="w-box">{number('w-box', form.box_units, v => set({ box_units: v }), '', '一箱几件')}</Field>
                            <Field label="一箱几公斤" htmlFor="w-kg">{number('w-kg', form.box_weight, v => set({ box_weight: v }), '', '一箱几公斤', true)}</Field>
                        </div>
                    </section>

                    <section>
                        <h2 className="mb-2.5 text-base font-bold">分类</h2>
                        <div data-no-translate className="flex flex-wrap gap-2">{WHOLESALE_CATEGORIES.map(id => <ChoiceChip key={id} selected={form.category === id} onClick={() => set({ category: id })}>{wholesaleCategoryName(id, lang)}</ChoiceChip>)}</div>
                        <h2 className="mb-2.5 mt-6 text-base font-bold">适合哪些店</h2>
                        <div data-no-translate className="flex flex-wrap gap-2">{SHOPS.map(id => <ChoiceChip key={id} selected={form.shops.includes(id)} onClick={() => set({ shops: form.shops.includes(id) ? form.shops.filter(x => x !== id) : [...form.shops, id] })}>{shopName(id, lang)}</ChoiceChip>)}</div>
                    </section>

                    <section className="border-b border-gray-200">
                        <Toggle title="有货" note="关掉后显示已售完，不能下单" on={form.in_stock} onChange={in_stock => set({ in_stock })} />
                        <Toggle title="在网站显示" on={form.shown} onChange={shown => set({ shown })} />
                    </section>
                    {product && <Button block variant="ghost" className="!text-red-700" onClick={() => setAsking('delete')}>删除商品</Button>}
                </div>
            </Sheet>
            <ConfirmSheet open={asking === 'leave'} onClose={() => setAsking(null)} onConfirm={onClose} destructive title="不保存就离开？" description="这次填写的内容会丢失。" confirmLabel="不保存" cancelLabel="继续填写" />
            <ConfirmSheet open={asking === 'delete'} onClose={() => setAsking(null)} onConfirm={remove} busy={saving} destructive title="删除商品？" description="删除后不能恢复。只是缺货的话，关掉有货就行。" confirmLabel="删除" cancelLabel="取消" />
        </>
    );
};

type Show = 'all' | 'active' | 'hidden' | 'out';
const SHOWS: { id: Show; name: string; has: (p: WholesaleProduct) => boolean }[] = [
    { id: 'all', name: '全部', has: () => true },
    { id: 'active', name: '顾客能看到', has: p => p.status === 'active' },
    { id: 'hidden', name: '藏着的', has: p => p.status === 'hidden' },
    { id: 'out', name: '缺货', has: p => !p.in_stock },
];
type Change = { in_stock?: boolean; status?: 'active' | 'hidden' };
const CHANGES: { name: string; change: Change }[] = [
    { name: '都显示', change: { status: 'active' } }, { name: '都藏起来', change: { status: 'hidden' } },
    { name: '都有货', change: { in_stock: true } }, { name: '都缺货', change: { in_stock: false } },
];
const PAGE = 50;

/** 批发商品: what shops see at /mayoreo, managed from a phone. */
export const WholesaleProducts: React.FC = () => {
    const navigate = useNavigate();
    const [products, setProducts] = useState<WholesaleProduct[]>([]);
    const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
    const [editing, setEditing] = useState<WholesaleProduct | 'new' | null>(null);
    const [query, setQuery] = useState('');
    const [show, setShow] = useState<Show>('all');
    const [pages, setPages] = useState(1);
    const [importing, setImporting] = useState(false);
    const [asking, setAsking] = useState<(typeof CHANGES)[number] | null>(null);
    const [changing, setChanging] = useState(false);

    const load = useCallback(async () => {
        setState('loading');
        try {
            const { data } = await adminApi.getWholesale();
            setProducts(data?.products ?? []);
            setState(data?.ready === false ? 'missing' : 'ready');
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '加载失败'));
            setState('failed');
        }
    }, []);
    useEffect(() => { void load(); }, [load]);

    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        const has = SHOWS.find(s => s.id === show)!.has;
        return products.filter(p => has(p) && (!q || `${p.title_zh} ${p.title_es} ${p.code} ${p.note_zh ?? ''}`.toLowerCase().includes(q)));
    }, [products, query, show]);
    // A customer's message or link belongs to the orders.
    const pasted = useMemo(() => readPasted(query), [query]);
    const isOrder = !!pasted.number || pasted.list.includes('.');
    const putAll = useCallback((list: WholesaleProduct[]) => setProducts(now => {
        const next = new Map(list.map(p => [p.id, p]));
        const kept = now.map(p => { const n = next.get(p.id); next.delete(p.id); return n ?? p; });
        return [...next.values(), ...kept];
    }), []);
    const put = (p: WholesaleProduct) => putAll([p]);
    const changeAll = async () => {
        if (!asking) return;
        setChanging(true);
        const ids = shown.map(p => p.id);
        try {
            for (let i = 0; i < ids.length; i += 200) await adminApi.switchManyWholesale(ids.slice(i, i + 200), asking.change);
            const changed = new Set(ids);
            setProducts(list => list.map(p => (changed.has(p.id) ? { ...p, ...asking.change } : p)));
            toast.success('已经改好，顾客一分钟内能看到');
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '操作失败'));
            void load();
        } finally {
            setChanging(false);
            setAsking(null);
        }
    };
    const stock = async (p: WholesaleProduct, in_stock: boolean) => {
        put({ ...p, in_stock });
        try {
            await adminApi.switchWholesale(p.id, { in_stock });
        } catch (err) {
            put(p);
            toast.error(getAdminErrorMessage(err, '操作失败'));
        }
    };

    return (
        <div className="mx-auto max-w-3xl pb-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold text-gray-900">批发商品</h1>
                    <a href="/mayoreo" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-700">看顾客看到的页面<ExternalLink size={14} aria-hidden="true" /></a>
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
            ) : state === 'failed' ? (
                <Button variant="secondary" className="mt-4" onClick={load}>重试</Button>
            ) : products.length === 0 ? (
                <div className="mt-4 rounded-3xl bg-white p-2"><EmptyState title="还没有批发商品" hint="拍张照片，用中文说说是什么，AI 会写好西语。填上价格就能卖。" action={<Button onClick={() => setEditing('new')}>上第一件</Button>} /></div>
            ) : (
                <>
                    {products.length > 8 && <input type="search" value={query} onChange={e => { setQuery(e.target.value); setPages(1); }} placeholder="搜索名称、编号、货号" aria-label="搜索名称、编号、货号" className={`${inputClass} mt-3`} />}
                    {isOrder ? (
                        <div className="mt-3 rounded-3xl bg-white p-4">
                            <p className="text-[15px] leading-[22px]">这是客户的订单，请到批发订单里处理。</p>
                            <Button className="mt-3" onClick={() => navigate('/admin/mayoreo-orders', { state: { find: query } })}>打开订单</Button>
                        </div>
                    ) : <>
                    {products.length > 8 && (
                        <div className="mt-3 flex flex-wrap gap-2">
                            {SHOWS.map(s => <ChoiceChip key={s.id} selected={show === s.id} onClick={() => { setShow(s.id); setPages(1); }}>{s.name} <span className="tabular-nums">{products.filter(s.has).length}</span></ChoiceChip>)}
                        </div>
                    )}
                    {products.length > 8 && shown.length > 0 && (
                        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                            <span className="text-gray-500">这 {shown.length} 款一起：</span>
                            {CHANGES.map(x => <button key={x.name} type="button" className="min-h-11 font-bold text-brand-700" onClick={() => setAsking(x)}>{x.name}</button>)}
                        </div>
                    )}
                    <ul className="mt-2 divide-y divide-gray-200 rounded-3xl bg-white px-4">
                        {shown.slice(0, pages * PAGE).map(p => (
                            <li key={p.id} className="flex items-center gap-3 py-3.5">
                                <button type="button" onClick={() => setEditing(p)} className="flex min-w-0 flex-1 items-center gap-3.5 rounded-2xl text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                    {p.images[0] ? <img src={getOptimizedImageUrl(p.images[0], 'thumbnail')} alt="" loading="lazy" className={`h-[72px] w-[72px] flex-shrink-0 rounded-2xl bg-gray-100 object-cover ${p.in_stock && p.status === 'active' ? '' : 'opacity-50'}`} /> : <span className="h-[72px] w-[72px] flex-shrink-0 rounded-2xl bg-gray-100" />}
                                    <span className="min-w-0 flex-1">
                                        <span data-no-translate className="block truncate text-[15px] font-bold">{p.title_zh || p.title_es}</span>
                                        <span data-no-translate className="block truncate text-[13px] text-gray-500">{p.title_es} · {p.code}</span>
                                        <span className="mt-0.5 block text-sm font-semibold">{p.tiers.map(t => `${t.min}+ ${pesos(t.price)}`).join(' · ')}</span>
                                        <span className="block text-[13px] text-gray-500">
                                            {p.status === 'hidden' && <span className="font-semibold text-amber-800">顾客看不到 </span>}
                                            {p.floor_price ? <>底价 <span>{pesos(p.floor_price)}</span></> : null}
                                        </span>
                                    </span>
                                </button>
                                <span className="flex w-16 flex-shrink-0 flex-col items-center gap-1"><Switch on={p.in_stock} onChange={on => stock(p, on)} label="有货" /><span className="text-center text-[12px] leading-4 text-gray-500">{p.in_stock ? '有货' : '缺货'}</span></span>
                            </li>
                        ))}
                        {shown.length === 0 && <li className="py-8 text-center text-[15px] leading-[22px] text-gray-500">{/^\S{25,}$/.test(query.trim()) ? '这段文字不是商品名，也不是清单链接。客户的订单会自动出现在批发订单里。' : '没有找到'}</li>}
                    </ul>
                    {shown.length > pages * PAGE && <Button variant="secondary" className="mt-4" onClick={() => setPages(n => n + 1)}>{`再看 ${Math.min(PAGE, shown.length - pages * PAGE)} 款`}</Button>}
                    </>}
                    <p className="mt-3 text-[13px] text-gray-500">点商品可以修改。客户的订单在批发订单里。</p>
                </>
            )}
            <a href="https://wa.me/525545854886" target="_blank" rel="noreferrer" className={buttonClass('ghost', 'sm', 'mt-2 !px-0')}>打开 WhatsApp</a>

            {importing && <WholesaleImport products={products} onClose={() => setImporting(false)} onSaved={putAll} />}
            <ConfirmSheet open={!!asking} onClose={() => setAsking(null)} onConfirm={changeAll} busy={changing} title={asking ? `${shown.length} 款${asking.name}？` : ''} description="只改下面列出来的这些商品，之后随时可以改回来。" confirmLabel="确认" cancelLabel="取消" />
            {editing && (
                <Editor
                    product={editing === 'new' ? null : editing}
                    onClose={() => setEditing(null)}
                    onSaved={p => { put(p); setEditing(null); }}
                    onDeleted={id => { setProducts(list => list.filter(x => x.id !== id)); setEditing(null); }}
                />
            )}
        </div>
    );
};
