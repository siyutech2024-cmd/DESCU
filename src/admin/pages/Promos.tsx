import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { ClipboardPaste, ExternalLink, Plus } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import type { PromoDesk } from '../types/admin';
import { Button, Field, Switch, inputClass } from '@/components/ui/primitives';
import { ConfirmSheet, Sheet } from '@/components/ui/Sheet';
import type { Promo } from '../../../api/_lib/domain/promo';
import { PromoInput } from '../../../api/_lib/schemas/promo';

const card = 'mt-4 rounded-3xl bg-white p-4 md:p-5';
/** What is wrong with a field, in words. */
const WRONG: Record<string, string> = {
    name: '商品名要填', shop: '商店名要填', url: '链接要用商店自己的', image: '图片要用商店自己的', price: '价格要填数字', was: '价格要填数字',
    ends: '日期不对', seen: '日期不对', goods: '商品编号不对',
};
const read = (raw: unknown): { promo?: PromoInput; wrong?: string } => { const r = PromoInput.safeParse(raw); return r.success ? { promo: r.data } : { wrong: WRONG[String(r.error.issues[0]?.path[0])] ?? '格式不对' }; };
const EXAMPLE = `[
  {
    "name": "Licuadora portátil Ninja Blast 18 oz",
    "shop": "Home Depot",
    "url": "https://www.homedepot.com.mx/p/...",
    "image": "https://cdn.homedepot.com.mx/...",
    "price": 799,
    "was": 1759,
    "ends": null,
    "goods": ["M-98802", "M-98799"],
    "q": "licuadora portatil"
  }
]`;

interface Draft { id?: string; name: string; shop: string; url: string; image: string; price: string; was: string; ends: string; seen: string; goods: string; q: string; over: boolean }
const EMPTY: Draft = { name: '', shop: '', url: '', image: '', price: '', was: '', ends: '', seen: '', goods: '', q: '', over: false };
const draftOf = (p: Promo): Draft => ({ id: p.id, name: p.name, shop: p.shop, url: p.url, image: p.image ?? '', price: String(p.price), was: p.was === null ? '' : String(p.was), ends: p.ends ?? '', seen: p.seen, goods: p.goods.join(' '), q: p.q ?? '', over: p.over });
const number = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(/[^\d.]/g, '') || 'x'));
const inputOf = (d: Draft) => ({ ...d, price: number(d.price), was: number(d.was) ?? null, ends: d.ends || null, seen: d.seen || null, goods: d.goods.split(/[\s,，]+/).filter(Boolean) });

const MANY = 10;
/** One list of the desk, ten lines at a time. */
const Lines: React.FC<{ title: string; promos: Promo[]; empty?: string; row: (p: Promo) => React.ReactNode }> = ({ title, promos, empty, row }) => {
    const [asked, setAsked] = useState(1), pages = Math.max(1, Math.ceil(promos.length / MANY)), page = Math.min(asked, pages);
    return (
        <section className={card}>
            <h2 className="text-base font-bold">{title} <span data-no-translate>{promos.length}</span></h2>
            {promos.length === 0 ? <p className="mt-3 text-[15px] text-gray-600">{empty}</p> : <ul className="mt-1 divide-y divide-gray-200">{promos.slice((page - 1) * MANY, page * MANY).map(row)}</ul>}
            {pages > 1 && (
                <div className="mt-2 flex items-center justify-between gap-3 border-t border-gray-200 pt-4">
                    <span className="text-sm text-gray-600">第 {page} 页，共 {pages} 页</span>
                    <span className="flex gap-2"><Button size="sm" variant="secondary" disabled={page === 1} onClick={() => setAsked(page - 1)}>上一页</Button><Button size="sm" variant="secondary" disabled={page === pages} onClick={() => setAsked(page + 1)}>下一页</Button></span>
                </div>
            )}
        </section>
    );
};

/** 促销页: promotions of other shops, one line each; written down one by one or several at once. */
export const Promos: React.FC = () => {
    const lang = getAdminLang(), [desk, setDesk] = useState<PromoDesk | null>(null), [failed, setFailed] = useState(''), [busy, setBusy] = useState(false);
    const [draft, setDraft] = useState<Draft | null>(null), [pasting, setPasting] = useState<string | null>(null), [removing, setRemoving] = useState<Promo | null>(null);
    const load = useCallback(() => { adminApi.getPromos().then(r => setDesk(r.data ?? null), err => setFailed(getAdminErrorMessage(err, '数据没加载出来'))); }, []);
    useEffect(load, [load]);

    const save = async (promos: PromoInput[]): Promise<boolean> => {
        setBusy(true);
        try {
            const r = await adminApi.savePromos(promos), { added, changed, ...now } = r.data!;
            setDesk(now);
            toast.success([...(added > 0 ? [`新加 ${added}`] : []), ...(changed > 0 ? [`改了 ${changed}`] : [])].join(' · '));
            return true;
        } catch (err) { toast.error(getAdminErrorMessage(err, '没有保存成功')); return false; } finally { setBusy(false); }
    };
    const saveDraft = async () => {
        const { promo, wrong } = read(inputOf(draft!));
        if (!promo) { toast.error(wrong!); return; }
        if (await save([promo])) setDraft(null);
    };
    const savePasted = async () => {
        let list: unknown;
        try { list = JSON.parse(pasting ?? ''); } catch { toast.error('格式不对'); return; }
        const all = (Array.isArray(list) ? list : [list]).map(read), bad = all.findIndex(x => !x.promo);
        if (bad >= 0) { toast.error(`第 ${bad + 1} 条: ${all[bad].wrong}`, { duration: 8000 }); return; }
        if (all.length > 0 && await save(all.map(x => x.promo!))) setPasting(null);
    };
    const remove = async () => {
        try { await adminApi.deletePromo(removing!.id); toast.success('已删除'); load(); } catch (err) { toast.error(getAdminErrorMessage(err, '没有删掉')); }
        setRemoving(null);
    };

    const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang === 'es' ? 'es-MX' : 'zh-CN', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const row = (p: Promo, over: boolean) => (
        <li key={p.id} className="flex flex-col gap-3 py-3.5 md:flex-row md:items-center">
            <span className="flex min-w-0 flex-1 items-center gap-3">
                <span className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-2xl border border-gray-200 bg-white">{p.image && <img src={p.image} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-full w-full object-contain p-1" />}</span>
                <span className="min-w-0">
                    <a data-no-translate href={p.url} target="_blank" rel="noopener noreferrer" className="line-clamp-2 text-[15px] font-bold leading-snug hover:underline">{p.name}</a>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-gray-600">
                        <span data-no-translate>${p.price.toLocaleString('en-US')} · {p.shop}</span>
                        <span>{p.ends ? '结束日' : '查价日'} <span data-no-translate>{day(p.ends ?? p.seen)}</span></span>
                        {p.goods.length === 0 && !p.q && <span className="text-red-700">没有选我们的商品</span>}
                    </span>
                </span>
            </span>
            <span className="flex flex-shrink-0 flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => setDraft(draftOf(p))}>修改</Button>
                {!over && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void save([{ ...p, over: true }])}>标成已结束</Button>}
                <Button size="sm" variant="subtle" onClick={() => setRemoving(p)}>删除</Button>
            </span>
        </li>
    );
    const field = (key: Exclude<keyof Draft, 'id' | 'over'>, label: string, { hint, wide, type = 'text' }: { hint?: string; wide?: boolean; type?: 'text' | 'date' | 'url' } = {}) => (
        <Field label={label} htmlFor={`promo-${key}`} hint={hint} className={wide ? 'md:col-span-2' : ''}>
            <input id={`promo-${key}`} type={type} inputMode={key === 'price' || key === 'was' ? 'decimal' : undefined} className={inputClass} value={draft![key]} onChange={e => setDraft({ ...draft!, [key]: e.target.value })} />
        </Field>
    );
    return (
        <div className="mx-auto max-w-4xl pb-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1"><h1 className="text-2xl font-bold text-gray-900">促销页</h1><a href="/promo" target="_blank" rel="noopener noreferrer" aria-label={lang === 'es' ? 'Abrir' : '打开网页'} className="grid h-11 w-11 place-items-center rounded-full hover:bg-gray-100"><ExternalLink size={18} /></a></div>
                <div className="flex gap-2"><Button variant="secondary" icon={<ClipboardPaste size={18} />} onClick={() => setPasting('')}>一次贴多条</Button><Button icon={<Plus size={18} />} onClick={() => setDraft(EMPTY)}>加一条</Button></div>
            </div>
            <p className="mt-2 max-w-2xl text-[15px] leading-[22px] text-gray-600">别家商店的促销，网页上每页五条，客人点了直接去那家店。快结束的排在前面，下面是我们的同类批发商品。</p>
            {failed ? <section className={card} role="alert"><p className="text-[15px]">{failed}</p></section> : !desk ? <div className="mt-4 h-64 animate-pulse rounded-3xl bg-white" role="status" aria-label="加载中" /> : (
                <>
                    <Lines title="正在显示" promos={desk.live} empty="现在一条也没有，页面是空的。" row={p => row(p, false)} />
                    {desk.over.length > 0 && <Lines title="已结束" promos={desk.over} row={p => row(p, true)} />}
                </>
            )}
            <Sheet open={!!draft} onClose={() => setDraft(null)} variant="bottom" size="lg" title={draft?.id ? '修改促销' : '加一条促销'} closeLabel="关闭">
                {draft && (
                    <div className="space-y-5">
                        <div className="grid gap-4 md:grid-cols-2">
                            {field('name', '商品名', { hint: '西语，写清楚是什么，自己写', wide: true })}
                            {field('shop', '哪家店')}{field('ends', '哪天结束', { hint: '商店没写就空着，查到价格后显示七天', type: 'date' })}
                            {field('url', '商店里的链接', { hint: '最终购买的那一页，不要放比价网站的', wide: true, type: 'url' })}
                            {field('image', '商店的图片', { hint: '商店页面上那张图的地址', wide: true, type: 'url' })}
                            {field('price', '现价', { hint: '免费就填零' })}{field('was', '原价', { hint: '没有就空着' })}
                            {field('goods', '我们的同类商品', { hint: '编号用空格分开，看过照片再选', wide: true })}
                            {field('q', '更多同类怎么搜', { hint: '西语，和客人搜的一样' })}{field('seen', '哪天查到的价格', { hint: '空着就是今天', type: 'date' })}
                        </div>
                        <div className="flex items-center justify-between gap-4"><span id="promo-over" className="text-[15px] font-semibold">已结束</span><Switch on={draft.over} onChange={over => setDraft({ ...draft, over })} labelledBy="promo-over" /></div>
                        <Button block loading={busy} onClick={saveDraft}>保存</Button>
                    </div>
                )}
            </Sheet>
            <Sheet open={pasting !== null} onClose={() => setPasting(null)} variant="bottom" size="lg" title="一次贴多条" closeLabel="关闭">
                <div className="space-y-4">
                    <p className="text-[15px] leading-[22px] text-gray-600">照着例子的格式贴，一次最多五十条。链接一样的会更新原来那条，不会重复。</p>
                    <textarea aria-label="一次贴多条" rows={14} className={`${inputClass} font-mono !text-sm leading-6`} placeholder={EXAMPLE} value={pasting ?? ''} onChange={e => setPasting(e.target.value)} />
                    <Button block loading={busy} disabled={!pasting?.trim()} onClick={savePasted}>保存</Button>
                </div>
            </Sheet>
            <ConfirmSheet open={!!removing} onClose={() => setRemoving(null)} onConfirm={remove} title="删除这条促销？" description="网页上马上就没有了，不能恢复。" confirmLabel="删除" cancelLabel="取消" />
        </div>
    );
};
