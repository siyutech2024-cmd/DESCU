import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Check, ChevronRight, Copy, ExternalLink } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import type { WholesaleOrder, WholesaleOrderChange, WholesaleProduct } from '../types/admin';
import { buyingList, customerReply, orderSum, packs, phoneIn } from '@/features/mayoreo/reply';
import { Button, Chip, ChoiceChip, EmptyState, Field, IconButton, Switch, buttonClass, inputClass, type ChipTone } from '@/components/ui/primitives';
import { ConfirmSheet } from '@/components/ui/Sheet';
import { copyText } from '@/lib/clipboard';
import { timeAgo } from '@/lib/timeAgo';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { shopName } from '@/features/mayoreo/shops';
import { newOrderNumber, readPasted, type OrderStatus } from '../../../api/_lib/domain/wholesaleOrders';
import { WHOLESALE_SHIPPING, readList } from '../../../api/_lib/domain/wholesaleOrder';

const pesos = (n: number) => `MX$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

const STATUS: Record<OrderStatus, { name: string; tone: ChipTone }> = {
    new: { name: '新订单', tone: 'brand' }, confirmed: { name: '等付款', tone: 'warning' }, paid: { name: '待发货', tone: 'info' }, shipped: { name: '已发货', tone: 'info' },
    done: { name: '已完成', tone: 'success' }, cancelled: { name: '已取消', tone: 'neutral' }, replaced: { name: '客户改单了', tone: 'neutral' },
};
/** The one thing to do next. */
const NEXT: Partial<Record<OrderStatus, { to: Exclude<OrderStatus, 'replaced'>; action: string; hint: string }>> = {
    new: { to: 'confirmed', action: '货和运费都确认了', hint: '先把采购单发给供应商问有没有货，没货的在下面关掉。再填运费，把回复发给客户。' },
    confirmed: { to: 'paid', action: '收到付款了', hint: '客户答应后，你自己把收款账号发给他。' },
    paid: { to: 'shipped', action: '已经发货', hint: '备货发出后，填上快递单号，把回复发给客户。' },
    shipped: { to: 'done', action: '客户收到了', hint: '客户说收到了，就可以结束这个订单。' },
};
type Tab = 'new' | 'open' | 'done' | 'off' | 'all';
const TABS: { id: Tab; name: string; has: (o: WholesaleOrder) => boolean }[] = [
    { id: 'new', name: '新订单', has: o => o.status === 'new' },
    { id: 'open', name: '处理中', has: o => ['confirmed', 'paid', 'shipped'].includes(o.status) },
    { id: 'done', name: '已完成', has: o => o.status === 'done' },
    { id: 'off', name: '取消和改单', has: o => ['cancelled', 'replaced'].includes(o.status) },
    { id: 'all', name: '全部', has: () => true },
];

const about = (o: WholesaleOrder, lang: 'es' | 'zh') => [o.shop && shopName(o.shop, lang), o.city].filter(Boolean).join(' · ');

const CopyButton: React.FC<{ text: string; children: string; variant?: 'primary' | 'secondary' }> = ({ text, children, variant = 'secondary' }) => {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        if (!(await copyText(text))) { toast.error('没有复制成功'); return; }
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
    };
    return <Button variant={variant} icon={copied ? <Check size={17} /> : <Copy size={17} />} onClick={copy}>{copied ? '已复制' : children}</Button>;
};

/** One order from top to bottom: who, what, how much, and the next thing to do. */
const Detail: React.FC<{ order: WholesaleOrder; products: Map<string, WholesaleProduct>; onChanged: (o: WholesaleOrder) => void; onStock: (p: WholesaleProduct, in_stock: boolean) => void; onDeleted: (id: string) => void; onBack: () => void }> = ({ order: o, products, onChanged, onStock, onDeleted, onBack }) => {
    const lang = getAdminLang();
    const [draft, setDraft] = useState({ customer: o.customer, shipping: o.shipping === null ? '' : String(o.shipping), tracking: o.tracking, note: o.note });
    const [busy, setBusy] = useState(false);
    const [asking, setAsking] = useState<'cancel' | 'delete' | null>(null);
    const save = async (change: WholesaleOrderChange) => {
        setBusy(true);
        try {
            const { data } = await adminApi.updateWholesaleOrder(o.id, change);
            if (data) onChanged(data);
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '没有保存成功'));
        } finally {
            setBusy(false);
        }
    };
    const field = (name: 'customer' | 'tracking' | 'note') => ({
        value: draft[name],
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(d => ({ ...d, [name]: e.target.value })),
        onBlur: () => { if (draft[name].trim() !== o[name]) void save({ [name]: draft[name] }); },
    });
    const shipping = draft.shipping === '' ? null : Number(draft.shipping);
    const next = NEXT[o.status];
    const go = () => {
        if (!next) return;
        if (next.to === 'confirmed' && shipping === null) { toast.error('先填运费，包邮就填零'); return; }
        void save({ status: next.to, shipping });
    };
    const has = (code: string, there: boolean) => {
        const missing = o.items.filter(l => (l.code === code ? !there : l.missing)).map(l => l.code);
        void save({ missing });
        const p = products.get(code);
        if (p && p.in_stock !== there) onStock(p, there);
    };
    const { goods, total } = orderSum({ items: o.items, shipping });
    const pieces = o.items.reduce((n, l) => n + (l.missing ? 0 : l.pieces), 0);
    const phone = phoneIn(o.customer);
    /** Each warehouse sends its own parcel. */
    const depots = [...new Set(o.items.filter(l => !l.missing).map(l => l.depot ?? ''))];
    const lines = [...o.items].sort((a, b) => depots.indexOf(a.depot ?? '') - depots.indexOf(b.depot ?? ''));
    const working = !['done', 'cancelled', 'replaced'].includes(o.status);
    const reply = customerReply({ ...o, shipping });

    return (
        <div className="mx-auto max-w-3xl pb-10">
            <div className="flex items-center gap-1">
                <IconButton onClick={onBack} aria-label="返回" className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
                <h1 className="min-w-0 flex-1 text-2xl font-bold text-gray-900">订单 <span data-no-translate>{o.number}</span></h1>
                <Chip tone={STATUS[o.status].tone}>{STATUS[o.status].name}</Chip>
            </div>
            <p className="mt-1 text-[15px] text-gray-600"><span data-no-translate>{[about(o, lang), new Date(o.created_at).toLocaleString(lang === 'es' ? 'es-MX' : 'zh-CN', { dateStyle: 'medium', timeStyle: 'short' })].filter(Boolean).join(' · ')}</span></p>
            {o.replaced_by && <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-[15px] font-semibold text-amber-900">客户后来改了清单，以新的为准：<Link data-no-translate className="underline" to="/admin/mayoreo-orders" state={{ find: o.replaced_by }}>{o.replaced_by}</Link></p>}

            {next && (
                <section className="mt-4 space-y-3.5 rounded-3xl bg-white p-4 md:p-5">
                    <p className="text-[15px] leading-[22px]">{next.hint}</p>
                    {o.status !== 'shipped' && <CopyButton text={buyingList(o, products)}>复制采购单</CopyButton>}
                    {o.status === 'new' || o.status === 'confirmed' ? (
                        <Field label="运费" htmlFor="o-shipping" hint={`至少 ${depots.length} 个包裹，每个仓库一个。包邮填零。`}><input id="o-shipping" inputMode="decimal" autoComplete="off" placeholder={pesos(depots.length * WHOLESALE_SHIPPING.parcelMxn)} value={draft.shipping} onChange={e => { const v = e.target.value.replace(/[^\d.]/g, '').slice(0, 9); setDraft(d => ({ ...d, shipping: v })); }} onBlur={() => { if (shipping !== o.shipping && !Number.isNaN(shipping)) void save({ shipping }); }} className={inputClass} /></Field>
                    ) : (
                        <Field label="快递公司和单号" htmlFor="o-tracking"><input id="o-tracking" autoComplete="off" maxLength={120} {...field('tracking')} className={inputClass} /></Field>
                    )}
                    <div className="flex flex-wrap gap-2.5">
                        <CopyButton text={reply}>复制给客户的回复</CopyButton>
                        {phone && <a href={`https://wa.me/${phone}?text=${encodeURIComponent(reply)}`} target="_blank" rel="noreferrer" className={buttonClass('whatsapp', 'md')}>打开对话回复</a>}
                    </div>
                    <details className="text-[15px]"><summary className="min-h-11 cursor-pointer content-center font-semibold text-brand-700">看看回复写了什么</summary><p data-no-translate className="whitespace-pre-wrap rounded-2xl bg-gray-100 px-4 py-3 leading-[22px]">{reply}</p></details>
                    <Button size="lg" block loading={busy} onClick={go}>{next.action}</Button>
                </section>
            )}

            <section className="mt-4 rounded-3xl bg-white px-4 py-2 md:px-5">
                <ul className="divide-y divide-gray-200">
                    {lines.map(l => {
                        const p = products.get(l.code);
                        return (
                            <li key={l.code} className="flex gap-3.5 py-3.5">
                                {p?.images[0] ? <img src={getOptimizedImageUrl(p.images[0], 'thumbnail')} alt="" loading="lazy" className={`h-[72px] w-[72px] flex-shrink-0 rounded-2xl bg-gray-100 object-cover ${l.missing ? 'opacity-40' : ''}`} /> : <span className="h-[72px] w-[72px] flex-shrink-0 rounded-2xl bg-gray-100" />}
                                <div className="min-w-0 flex-1">
                                    <p data-no-translate className={`text-[15px] font-bold leading-5 ${l.missing ? 'text-gray-500 line-through' : ''}`}>{lang === 'es' ? l.title_es : l.title_zh || l.title_es}</p>
                                    {depots.length > 1 && l.depot && <p className="mt-0.5 text-[13px] font-semibold text-brand-700">仓库 <span>{l.depot}</span></p>}
                                    <p className="mt-0.5 text-sm font-semibold">{packs(l.pieces, p?.step ?? 1)} × <span>{pesos(l.unit_price)}</span> = <span>{pesos(l.total)}</span></p>
                                    <details data-no-translate className="group mt-0.5 text-[13px] text-gray-500"><summary className="cursor-pointer list-none truncate group-open:hidden">{l.code}{p?.note_zh ? ` · ${p.note_zh}` : ''}</summary><p className="break-words">{l.code}{p?.note_zh ? ` · ${p.note_zh}` : ''}</p></details>
                                </div>
                                {working && <span className="flex w-14 flex-shrink-0 flex-col items-center gap-1"><Switch on={!l.missing} disabled={busy} onChange={on => has(l.code, on)} label="有货" /><span className="text-center text-[12px] leading-4 text-gray-500">{l.missing ? '缺货' : '有货'}</span></span>}
                            </li>
                        );
                    })}
                </ul>
                <dl className="border-t border-gray-200 py-3 text-[15px]">
                    <div className="flex justify-between py-1"><dt className="text-gray-600">商品，共 <span>{pieces}</span> 件</dt><dd className="font-semibold">{pesos(goods)}</dd></div>
                    <div className="flex justify-between py-1"><dt className="text-gray-600">运费</dt><dd className="font-semibold">{shipping === null ? '待确认' : pesos(shipping)}</dd></div>
                    <div className="flex justify-between py-1 text-lg font-bold"><dt>客户要付</dt><dd>{pesos(total)}</dd></div>
                </dl>
                {working && <p className="pb-3 text-[13px] text-gray-500">关掉的商品不算进总价，目录里也会同时标成缺货。</p>}
            </section>

            <section className="mt-4 space-y-4 rounded-3xl bg-white p-4 md:p-5">
                <Field label="客户" htmlFor="o-customer" hint="写上名字和电话，下次能搜到，也能直接打开和他的对话。"><input id="o-customer" autoComplete="off" maxLength={120} placeholder="Laura 55 1234 5678" {...field('customer')} className={inputClass} /></Field>
                <Field label="备注" htmlFor="o-note"><textarea id="o-note" rows={2} maxLength={1000} {...field('note')} className={`${inputClass} resize-none`} /></Field>
                <div>
                    <p className="text-sm font-semibold">进度</p>
                    <ul className="mt-1.5 space-y-1 text-sm text-gray-600">{o.history.map((h, i) => <li key={i}>{STATUS[h.status]?.name} · <span data-no-translate>{new Date(h.at).toLocaleString(lang === 'es' ? 'es-MX' : 'zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></li>)}</ul>
                </div>
            </section>

            <div className="mt-4 flex flex-wrap gap-2">
                {o.status !== 'new' && o.status !== 'replaced' && <Button variant="ghost" onClick={() => void save({ status: 'new' })}>退回到新订单</Button>}
                {working && <Button variant="ghost" className="!text-red-700" onClick={() => setAsking('cancel')}>取消订单</Button>}
                {['cancelled', 'replaced'].includes(o.status) && <Button variant="ghost" className="!text-red-700" onClick={() => setAsking('delete')}>删除记录</Button>}
            </div>
            <ConfirmSheet open={asking === 'cancel'} onClose={() => setAsking(null)} onConfirm={async () => { await save({ status: 'cancelled' }); setAsking(null); }} busy={busy} destructive title="取消这个订单？" description="记录会留着，之后还能退回到新订单。请自己告诉客户。" confirmLabel="取消订单" cancelLabel="返回" />
            <ConfirmSheet open={asking === 'delete'} onClose={() => setAsking(null)} onConfirm={async () => { try { await adminApi.deleteWholesaleOrder(o.id); onDeleted(o.id); } catch (err) { toast.error(getAdminErrorMessage(err, '删除失败')); setAsking(null); } }} destructive title="删除这条记录？" description="删除后不能恢复。" confirmLabel="删除" cancelLabel="返回" />
        </div>
    );
};

/** 批发订单: every list a customer sent by WhatsApp, recorded by itself, from new to delivered. */
export const WholesaleOrders: React.FC = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const lang = getAdminLang();
    const [orders, setOrders] = useState<WholesaleOrder[]>([]);
    const [products, setProducts] = useState<Map<string, WholesaleProduct>>(new Map());
    const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
    const [tab, setTab] = useState<Tab>('new');
    const [query, setQuery] = useState(() => (location.state as { find?: string } | null)?.find ?? '');
    const [placing, setPlacing] = useState(false);

    const load = useCallback(async (quiet = false) => {
        try {
            const [list, goods] = await Promise.all([adminApi.getWholesaleOrders(), adminApi.getWholesale()]);
            const found = list.data?.orders ?? [];
            setOrders(found);
            setProducts(new Map((goods.data?.products ?? []).map(p => [p.code, p])));
            setState(list.data?.ready === false ? 'missing' : 'ready');
            if (!quiet && !found.some(o => o.status === 'new')) setTab(found.some(TABS[1].has) ? 'open' : 'all');
        } catch (err) {
            if (quiet) return;
            toast.error(getAdminErrorMessage(err, '加载失败'));
            setState('failed');
        }
    }, []);
    useEffect(() => {
        void load();
        // New orders arrive while the page is open.
        const again = () => { if (document.visibilityState === 'visible') void load(true); };
        const timer = setInterval(again, 60_000);
        document.addEventListener('visibilitychange', again);
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange', again); };
    }, [load]);
    useEffect(() => { const find = (location.state as { find?: string } | null)?.find; if (find) { setQuery(find); setTab('all'); } }, [location.state]);

    const put = (o: WholesaleOrder) => setOrders(list => (list.some(x => x.id === o.id) ? list.map(x => (x.id === o.id ? o : x)) : [o, ...list]));
    const stock = async (p: WholesaleProduct, in_stock: boolean) => {
        const set = (value: boolean) => setProducts(now => new Map(now).set(p.code, { ...p, in_stock: value }));
        set(in_stock);
        try { await adminApi.switchWholesale(p.id, { in_stock }); } catch (err) { set(p.in_stock); toast.error(getAdminErrorMessage(err, '目录里没有改成功')); }
    };

    const pasted = useMemo(() => readPasted(query), [query]);
    const items = useMemo(() => readList(pasted.list), [pasted.list]);
    const known = pasted.number ? orders.find(o => o.number === pasted.number) : undefined;
    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (known) return [known];
        if (!q || items.length > 0) return orders.filter(TABS.find(t => t.id === tab)!.has);
        return orders.filter(o => `${o.number} ${o.customer} ${o.city} ${o.shop ? `${shopName(o.shop, 'zh')} ${shopName(o.shop, 'es')}` : ''} ${o.tracking} ${o.note} ${o.items.map(l => `${l.code} ${l.title_zh}`).join(' ')}`.toLowerCase().includes(q));
    }, [orders, query, tab, known, items.length]);

    const place = async () => {
        setPlacing(true);
        try {
            const { data } = await adminApi.placeWholesaleOrder({ number: pasted.number ?? newOrderNumber(), list: pasted.list, shop: /tienda=([a-z]+)/.exec(query)?.[1] ?? null, city: '' });
            if (data) { put(data); setQuery(''); navigate(`/admin/mayoreo-orders/${data.id}`); }
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '没有建成功：清单里的商品可能已经下架或缺货'));
        } finally {
            setPlacing(false);
        }
    };

    const open = id ? orders.find(o => o.id === id) : undefined;
    if (open) return <Detail key={open.id} order={open} products={products} onChanged={put} onStock={stock} onDeleted={gone => { setOrders(list => list.filter(o => o.id !== gone)); navigate('/admin/mayoreo-orders', { replace: true }); }} onBack={() => navigate('/admin/mayoreo-orders')} />;

    return (
        <div className="mx-auto max-w-3xl pb-10">
            <h1 className="text-2xl font-bold text-gray-900">批发订单</h1>
            <p className="mt-1 text-[15px] leading-[22px] text-gray-600">客户下单后，这里会自动多一条，订单号和他发来的消息里的一样。</p>
            {state === 'loading' ? (
                <div className="mt-4 animate-pulse space-y-3" role="status" aria-label="加载中">{[0, 1, 2].map(i => <div key={i} className="h-24 rounded-3xl bg-gray-200/60" />)}</div>
            ) : state === 'missing' ? (
                <p className="mt-4 rounded-3xl bg-amber-50 p-5 text-[15px] font-medium leading-6 text-amber-900">订单的数据表还没有建好，现在订单不会自动记录。</p>
            ) : state === 'failed' ? (
                <Button variant="secondary" className="mt-4" onClick={() => { setState('loading'); void load(); }}>重试</Button>
            ) : (
                <>
                    <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="搜订单号、客户、城市，或粘贴客户发来的消息" aria-label="搜订单号、客户、城市，或粘贴客户发来的消息" className={`${inputClass} mt-3`} />
                    {!known && items.length > 0 && (
                        <div className="mt-3 rounded-3xl bg-white p-4">
                            <p className="text-[15px] leading-[22px]">这份清单有 <span className="font-bold">{items.length}</span> 种商品，还没有记录。</p>
                            <Button className="mt-3" loading={placing} onClick={place}>建成订单</Button>
                        </div>
                    )}
                    {(!query.trim() || items.length > 0) && (
                        <div className="mt-3 flex flex-wrap gap-2">
                            {TABS.map(t => <ChoiceChip key={t.id} selected={tab === t.id} onClick={() => setTab(t.id)}>{t.name} <span className="tabular-nums">{orders.filter(t.has).length}</span></ChoiceChip>)}
                        </div>
                    )}
                    {orders.length === 0 && !query ? (
                        <div className="mt-4 rounded-3xl bg-white p-2"><EmptyState title="还没有订单" hint="有客户从批发页面下单，会自动出现在这里。" /></div>
                    ) : (
                        <ul className="mt-3 divide-y divide-gray-200 rounded-3xl bg-white px-4">
                            {shown.map(o => {
                                const { goods, total } = orderSum(o);
                                return (
                                    <li key={o.id}>
                                        <button type="button" onClick={() => navigate(`/admin/mayoreo-orders/${o.id}`)} className="flex w-full items-center gap-3 rounded-2xl py-3.5 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                            <span className="min-w-0 flex-1">
                                                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><span data-no-translate className="text-base font-bold">{o.number}</span><Chip tone={STATUS[o.status].tone}>{STATUS[o.status].name}</Chip></span>
                                                <span data-no-translate className="mt-0.5 block truncate text-[15px]">{[o.customer, about(o, lang)].filter(Boolean).join(' · ') || '—'}</span>
                                                <span className="block text-[13px] text-gray-500"><span data-no-translate>{timeAgo(o.created_at, lang)}</span> · {o.items.length} 种商品，{o.items.reduce((n, l) => n + l.pieces, 0)} 件</span>
                                            </span>
                                            <span className="flex-shrink-0 text-base font-bold">{pesos(o.shipping === null ? goods : total)}</span>
                                            <ChevronRight size={18} className="flex-shrink-0 text-gray-400" aria-hidden="true" />
                                        </button>
                                    </li>
                                );
                            })}
                            {shown.length === 0 && <li className="py-8 text-center text-[15px] leading-[22px] text-gray-500">{query.trim() && items.length === 0 ? (/^\S{25,}$/.test(query.trim()) ? '这段文字里没有订单号，也没有商品清单。请复制客户的整条消息。' : '没有找到') : '这里没有订单'}</li>}
                        </ul>
                    )}
                    <a href="https://wa.me/525545854886" target="_blank" rel="noreferrer" className={buttonClass('ghost', 'sm', 'mt-3 !px-0')}>打开 WhatsApp<ExternalLink size={14} aria-hidden="true" /></a>
                </>
            )}
        </div>
    );
};
