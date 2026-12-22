import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, ExternalLink, Flag, RefreshCw, RotateCcw, X } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import type { UserReport } from '../types/admin';

type Tab = 'open' | 'closed';
const TABS: { key: Tab; label: string }[] = [{ key: 'open', label: '待处理' }, { key: 'closed', label: '已处理' }];
const REASON: Record<string, string> = {
    scam: '欺诈', prohibited: '违禁品', harassment: '骚扰或威胁', hate: '仇恨言论', misinfo: '政治虚假信息', sensitive: '政治虚假信息', spam: '垃圾信息', other: '其他',
};
const TARGET: Record<string, string> = { product: '商品', user: '用户', conversation: '对话', message: '消息' };
const PRODUCT_STATE: Record<string, string> = { active: '在售', sold: '已售出', pending_review: '待审核', inactive: '已下架', rejected: '已拒绝' };

/** What people reported from listings, profiles and chats: look at it, act on it, close it. */
export const UserReports: React.FC = () => {
    const [tab, setTab] = useState<Tab>('open');
    const [items, setItems] = useState<UserReport[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setItems((await adminApi.getUserReports(tab)).data?.reports ?? []);
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '加载失败'));
        } finally {
            setLoading(false);
        }
    }, [tab]);
    useEffect(() => { void load(); }, [load]);

    const act = async (id: string, work: () => Promise<unknown>, done: string) => {
        setBusy(id);
        try {
            await work();
            toast.success(done);
            await load();
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '操作失败'));
        } finally {
            setBusy(null);
        }
    };
    const close = (r: UserReport, status: 'resolved' | 'dismissed' | 'open') =>
        act(r.id, () => adminApi.decideUserReport(r.id, status), status === 'open' ? '已重新打开' : status === 'resolved' ? '已处理' : '已忽略');
    const takeDown = (r: UserReport) => {
        if (!r.product || !confirm('下架这件商品？卖家会看到商品已下架。')) return;
        void act(r.id, async () => {
            await adminApi.updateProductStatus(r.product!.id, 'inactive');
            await adminApi.decideUserReport(r.id, 'resolved', '已下架商品');
        }, '已下架并处理');
    };

    return (
        <div className="space-y-6">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900"><Flag className="h-7 w-7 text-red-600" />用户举报</h1>
                    <p className="mt-1 text-gray-500">用户在商品、主页和聊天里提交的举报</p>
                </div>
                <button type="button" onClick={() => void load()} className="inline-flex h-11 flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-gray-200 bg-white px-4 text-sm font-medium hover:bg-gray-50">
                    <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />刷新
                </button>
            </div>

            <div className="flex gap-2">
                {TABS.map(t => (
                    <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-pressed={tab === t.key} className={`h-11 rounded-xl border px-4 text-sm font-bold ${tab === t.key ? 'border-pink-600 bg-pink-600 text-white' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}>{t.label}</button>
                ))}
            </div>

            {loading && items.length === 0 ? (
                <div className="py-16 text-center text-gray-400">加载中</div>
            ) : items.length === 0 ? (
                <div className="rounded-2xl border border-gray-100 bg-white py-16 text-center text-gray-500">{tab === 'open' ? '没有待处理的举报' : '暂无数据'}</div>
            ) : (
                <ul className="space-y-4">
                    {items.map(r => (
                        <li key={r.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm md:p-5">
                            <div className="flex items-start gap-4">
                                {r.product?.image ? <img src={r.product.image} alt="" className="h-16 w-16 flex-shrink-0 rounded-xl bg-gray-100 object-cover" /> : r.reported?.avatar_url ? <img src={r.reported.avatar_url} alt="" className="h-16 w-16 flex-shrink-0 rounded-full bg-gray-100 object-cover" /> : null}
                                <div className="min-w-0 flex-1 space-y-1 text-sm">
                                    <p className="flex flex-wrap items-center gap-2">
                                        <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-bold text-red-700">{REASON[r.reason] ?? r.reason}</span>
                                        <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-bold text-gray-700">{TARGET[r.target_type] ?? r.target_type}</span>
                                        {r.product && r.product.times > 1 && <span className="text-xs font-bold text-red-700">被举报 {r.product.times} 次</span>}
                                        <span className="text-xs text-gray-400" data-no-translate>{new Date(r.created_at).toLocaleString()}</span>
                                    </p>
                                    {r.product && <p className="font-bold text-gray-900"><span data-no-translate>{r.product.title}</span> <span className="font-medium text-gray-500">{PRODUCT_STATE[r.product.status] ?? r.product.status}</span></p>}
                                    {r.reported && <p className="text-gray-700">被举报人: <a href={`/user/${r.reported.id}`} target="_blank" rel="noreferrer" className="font-bold underline" data-no-translate>{r.reported.name || r.reported.email}</a></p>}
                                    <p className="text-gray-700">举报人: <span data-no-translate>{r.reporter?.name || r.reporter?.email || '—'}</span></p>
                                    {r.description && <p className="whitespace-pre-wrap break-words rounded-xl bg-gray-50 p-3 text-gray-900" data-no-translate>{r.description}</p>}
                                    {r.status !== 'open' && tab === 'closed' && <p className="text-gray-500">{r.status === 'dismissed' ? '已忽略' : '已处理'}{r.admin_notes ? <>: {r.admin_notes}</> : null}</p>}
                                </div>
                            </div>
                            <div className="mt-4 flex flex-wrap gap-2">
                                {r.product && <a href={`/product/${r.product.id}`} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-gray-200 px-4 text-sm font-bold hover:bg-gray-50"><ExternalLink className="h-4 w-4" />查看商品</a>}
                                {tab === 'open' ? (
                                    <>
                                        {r.product?.status === 'active' && <button type="button" disabled={busy === r.id} onClick={() => takeDown(r)} className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-red-200 px-4 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">下架商品</button>}
                                        <button type="button" disabled={busy === r.id} onClick={() => void close(r, 'dismissed')} className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-gray-200 px-4 text-sm font-bold hover:bg-gray-50 disabled:opacity-50"><X className="h-4 w-4" />忽略</button>
                                        <button type="button" disabled={busy === r.id} onClick={() => void close(r, 'resolved')} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-gray-900 px-5 text-sm font-bold text-white hover:bg-gray-800 disabled:opacity-50"><Check className="h-4 w-4" />标记为已处理</button>
                                    </>
                                ) : (
                                    <button type="button" disabled={busy === r.id} onClick={() => void close(r, 'open')} className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-gray-200 px-4 text-sm font-bold hover:bg-gray-50 disabled:opacity-50"><RotateCcw className="h-4 w-4" />重新打开</button>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};
