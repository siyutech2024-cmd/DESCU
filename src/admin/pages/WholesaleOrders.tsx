import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ChevronRight, ExternalLink } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import { STATUS, WholesaleOrderDetail, about, deadline, openIssues } from '../components/WholesaleOrderDetail';
import type { WholesaleOrder, WholesaleProduct } from '../types/admin';
import { orderSum } from '@/features/mayoreo/reply';
import { Button, Chip, ChoiceChip, EmptyState, buttonClass, inputClass } from '@/components/ui/primitives';
import { timeAgo } from '@/lib/timeAgo';
import { shopName } from '@/features/mayoreo/shops';
import { newOrderNumber, readPasted } from '../../../api/_lib/domain/wholesaleOrders';
import { amount, readList } from '../../../api/_lib/domain/wholesaleOrder';

const pesos = (n: number) => `MX$${amount(n)}`;

type Tab = 'new' | 'confirmed' | 'paid' | 'shipped' | 'issues' | 'done' | 'off' | 'all';
const TABS: { id: Tab; name: string; has: (o: WholesaleOrder) => boolean }[] = [
    { id: 'new', name: '新订单', has: o => o.status === 'new' },
    { id: 'confirmed', name: '等付款', has: o => o.status === 'confirmed' },
    { id: 'paid', name: '待发货', has: o => o.status === 'paid' },
    { id: 'shipped', name: '已发货', has: o => o.status === 'shipped' },
    { id: 'issues', name: '售后', has: o => openIssues(o) > 0 },
    { id: 'done', name: '已完成', has: o => o.status === 'done' },
    { id: 'off', name: '取消和改单', has: o => ['cancelled', 'replaced'].includes(o.status) },
    { id: 'all', name: '全部', has: () => true },
];
/** What has to leave first stands first. */
const inTurn = (tab: Tab, orders: WholesaleOrder[]) => (tab === 'paid' ? [...orders].sort((a, b) => ((a.paid_at ?? '') < (b.paid_at ?? '') ? -1 : 1)) : orders);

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
    /** Closed orders older than those on the page. */
    const [older, setOlder] = useState(false);
    const [loadingOlder, setLoadingOlder] = useState(false);

    const load = useCallback(async (quiet = false) => {
        try {
            const list = await adminApi.getWholesaleOrders();
            const found = list.data?.orders ?? [];
            // What was looked up besides stays on the page.
            setOrders(now => { const there = new Set(found.map(o => o.id)); return [...found, ...now.filter(o => !there.has(o.id) && !['new', 'confirmed', 'paid', 'shipped'].includes(o.status))].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)); });
            setState(list.data?.ready === false ? 'missing' : 'ready');
            if (!quiet) { setOlder(!!list.data?.more); if (!found.some(o => o.status === 'new')) setTab(TABS.find(t => t.id !== 'new' && found.some(t.has))?.id ?? 'all'); }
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

    const more = async () => {
        const last = [...orders].reverse().find(o => ['done', 'cancelled', 'replaced'].includes(o.status));
        if (!last) return;
        setLoadingOlder(true);
        try {
            const { data } = await adminApi.getWholesaleOrders({ before: last.created_at });
            const there = new Set(orders.map(o => o.id));
            setOrders(now => [...now, ...(data?.orders ?? []).filter(o => !there.has(o.id))]);
            setOlder(!!data?.more);
        } catch (err) { toast.error(getAdminErrorMessage(err, '加载失败')); } finally { setLoadingOlder(false); }
    };

    const pasted = useMemo(() => readPasted(query), [query]);
    const items = useMemo(() => readList(pasted.list), [pasted.list]);
    const known = pasted.number ? orders.find(o => o.number === pasted.number) : undefined;
    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (known) return [known];
        if (!q || items.length > 0) return inTurn(tab, orders.filter(TABS.find(t => t.id === tab)!.has));
        return orders.filter(o => `${o.number} ${o.customer} ${o.city} ${o.address ?? ''} ${o.partner ?? ''} ${o.shop ? `${shopName(o.shop, 'zh')} ${shopName(o.shop, 'es')}` : ''} ${o.tracking} ${(o.parcels ?? []).map(p => p.tracking).join(' ')} ${o.note} ${o.items.map(l => `${l.code} ${l.title_zh} ${l.title_es} ${l.sku ?? ''}`).join(' ')}`.toLowerCase().includes(q));
    }, [orders, query, tab, known, items.length]);

    // An order from long ago is not on the page: the database finds it.
    useEffect(() => {
        const q = query.trim();
        if (q.length < 3 || items.length > 0) return;
        const wait = setTimeout(() => {
            adminApi.getWholesaleOrders({ q: pasted.number ?? q }).then(({ data }) => {
                const found = data?.orders ?? [];
                if (found.length > 0) setOrders(now => { const there = new Set(now.map(o => o.id)), fresh = found.filter(o => !there.has(o.id)); return fresh.length > 0 ? [...now, ...fresh].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)) : now; });
            }, () => { /* what is on the page is searched anyway */ });
        }, 400);
        return () => clearTimeout(wait);
    }, [query, items.length, pasted.number]);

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
    // The products of the order that is open, as they are now: picture, pack and where to buy it.
    const codes = open?.items.map(l => l.code).join() ?? '';
    useEffect(() => {
        if (!codes) return;
        adminApi.getWholesaleByCode(codes.split(',')).then(({ data }) => setProducts(now => new Map([...now, ...(data?.products ?? []).map(p => [p.code, p] as const)])), () => { /* the order itself says enough */ });
    }, [codes]);
    if (open) return <WholesaleOrderDetail key={`${open.id}`} order={open} products={products} onChanged={put} onReload={() => void load(true)} onStock={stock} onDeleted={gone => { setOrders(list => list.filter(o => o.id !== gone)); navigate('/admin/mayoreo-orders', { replace: true }); }} onBack={() => navigate('/admin/mayoreo-orders')} />;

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
                            {TABS.filter(t => ['new', 'all'].includes(t.id) || tab === t.id || orders.some(t.has)).map(t => <ChoiceChip key={t.id} selected={tab === t.id} onClick={() => setTab(t.id)}>{t.name} <span className="tabular-nums">{orders.filter(t.has).length}</span></ChoiceChip>)}
                        </div>
                    )}
                    {orders.length === 0 && !query ? (
                        <div className="mt-4 rounded-3xl bg-white p-2"><EmptyState title="还没有订单" hint="有客户从批发页面下单，会自动出现在这里。" /></div>
                    ) : (
                        <ul className="mt-3 divide-y divide-gray-200 rounded-3xl bg-white px-4">
                            {shown.map(o => {
                                const { goods, total } = orderSum(o), by = deadline(o);
                                return (
                                    <li key={o.id}>
                                        <button type="button" onClick={() => navigate(`/admin/mayoreo-orders/${o.id}`)} className="flex w-full items-center gap-3 rounded-2xl py-3.5 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                            <span className="min-w-0 flex-1">
                                                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><span data-no-translate className="text-base font-bold">{o.number}</span><Chip tone={STATUS[o.status].tone}>{STATUS[o.status].name}</Chip>{openIssues(o) > 0 && <Chip tone="warning">售后</Chip>}{by && <span className={`text-[13px] font-semibold ${by.late ? 'text-red-700' : 'text-gray-600'}`}>{by.late ? '该发货了：' : '最晚发货：'}<span data-no-translate>{by.day}</span></span>}</span>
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
                    {older && !query.trim() && ['done', 'off', 'all'].includes(tab) && <Button variant="secondary" className="mt-4" loading={loadingOlder} onClick={more}>看更早的订单</Button>}
                    <a href="https://wa.me/525545854886" target="_blank" rel="noreferrer" className={buttonClass('ghost', 'sm', 'mt-3 !px-0')}>打开 WhatsApp<ExternalLink size={14} aria-hidden="true" /></a>
                </>
            )}
        </div>
    );
};
