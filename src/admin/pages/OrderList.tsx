import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { ErrorBanner } from '../components/ErrorBanner';
import { showToast } from '../utils/toast';
import { CLOSE_REASON, ORDER_FILTER, moment, money, orderState, refundReason } from '../utils/deals';
import { sellerNetOfOrder } from '@/lib/pricing';
import { endingOf, type Ending } from '../../../api/_lib/domain/deadlines';
import {
    ShoppingBag,
    Search,
    Filter,
    ChevronLeft,
    ChevronRight,
    Search as SearchIcon,
    XCircle,
    Truck
} from 'lucide-react';

interface Person { name?: string | null; email: string | null }
interface Order {
    id: string;
    /** Legacy column; current rows carry `total_amount`. */
    amount: number | null;
    total_amount?: number | null;
    payment_method?: 'online' | 'cash' | null;
    order_type?: 'meetup' | 'shipping' | null;
    currency: string;
    status: string;
    created_at: string;
    updated_at: string;
    products: {
        title: string;
        images: string[];
    };
    buyer: Person | null;
    seller: Person | null;
    stripe_payment_intent_id?: string | null;
    shipping_carrier?: string | null;
    tracking_number?: string | null;
    product_amount?: number | null;
    shipping_fee?: number | null;
    platform_fee?: number | null;
    seller_fee?: number | null;
    meetup_location?: string | null;
    meetup_time?: string | null;
    closes_at?: string | null;
    cancel_asked_at?: string | null;
    buyer_confirmed_at?: string | null;
    seller_confirmed_at?: string | null;
    closed_reason?: string | null;
    refund_error?: string | null;
}

/** What happens at `closes_at` when nobody does anything. */
const ENDING: Record<Ending, string> = {
    unpaid: '关闭订单，没有扣款', not_shipped: '全额退款给买家', cancel_unanswered: '全额退款给买家', no_meetup: '关闭订单', to_support: '交给平台核实', release: '算成交，货款给卖家',
};

const Line: React.FC<{ name: string; children: React.ReactNode }> = ({ name, children }) => (
    <div className="flex items-baseline justify-between gap-4 border-t border-gray-100 py-2 text-sm"><dt className="flex-shrink-0 text-gray-500">{name}</dt><dd className="min-w-0 break-words text-right text-gray-900">{children}</dd></div>
);

const OrderDetail: React.FC<{ order: Order; onClose: () => void; onPaid: () => void }> = ({ order: o, onClose, onPaid }) => {
    const [busy, setBusy] = useState(false);
    const online = o.payment_method === 'online', sum = (n: number | null | undefined) => <span data-no-translate>{money(n, o.currency)}</span>;
    const state = orderState(o), ending = o.closes_at ? endingOf({ ...o, payment_method: o.payment_method ?? null }) : null;
    const who = (p: Person | null) => (p ? <span data-no-translate>{p.name || p.email}{p.name && p.email && <span className="block text-xs text-gray-500">{p.email}</span>}</span> : '账号已注销');
    const paid = async () => {
        if (!confirm('确认已经把钱打给卖家？订单会变成已完成。')) return;
        setBusy(true);
        try {
            await adminApi.markOrderAsPaid(o.id);
            showToast.success('操作成功');
            onPaid();
        } catch (e) {
            showToast.error(`操作失败: ${getAdminErrorMessage(e)}`);
        } finally {
            setBusy(false);
        }
    };
    return (
        <div className="fixed inset-0 z-50 !mt-0 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
            <div role="dialog" aria-modal="true" aria-label="订单详情" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6" onClick={e => e.stopPropagation()}>
                <div className="mb-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <h2 className="text-lg font-bold text-gray-900">{o.products ? <span data-no-translate>{o.products.title}</span> : '商品已删除'}</h2>
                        <span className={`mt-1.5 inline-block rounded-full px-2.5 py-1 text-xs font-bold ${state.color}`}>{state.name}</span>
                    </div>
                    <button type="button" aria-label="关闭" onClick={onClose} className="-mr-2 -mt-2 rounded-full p-2 hover:bg-gray-100"><XCircle size={24} className="text-gray-400" /></button>
                </div>
                {o.refund_error && <p className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{refundReason(o.refund_error) ?? <>退款没有成功: <span data-no-translate>{o.refund_error}</span></>} <Link to="/admin/disputes" className="font-bold underline">去处理</Link></p>}
                <dl>
                    <Line name="买家付">{sum(o.total_amount ?? o.amount)}</Line>
                    {online && <Line name="其中">{'商品'} {sum(o.product_amount)}{Number(o.shipping_fee) > 0 && <> + {'运费'} {sum(o.shipping_fee)}</>}{Number(o.platform_fee) > 0 && <> + {'服务费'} {sum(o.platform_fee)}</>}</Line>}
                    {online && <Line name="卖家收">{sum(sellerNetOfOrder(o).net)}</Line>}
                    <Line name="方式">{o.order_type === 'shipping' ? '快递' : '当面交易'}: {online ? '线上付款' : '现金'}</Line>
                    <Line name="买家">{who(o.buyer)}</Line>
                    <Line name="卖家">{who(o.seller)}</Line>
                    {o.tracking_number && <Line name="快递单号"><span data-no-translate>{[o.shipping_carrier, o.tracking_number].filter(Boolean).join(' ')}</span></Line>}
                    {o.meetup_location && <Line name="见面"><span data-no-translate>{[o.meetup_location, moment(o.meetup_time)].filter(Boolean).join(', ')}</span></Line>}
                    {(o.buyer_confirmed_at || o.seller_confirmed_at) && <Line name="已确认">{[o.buyer_confirmed_at && '买家', o.seller_confirmed_at && '卖家'].filter(Boolean).join('、')}</Line>}
                    {o.cancel_asked_at && <Line name="买家申请取消"><span data-no-translate>{moment(o.cancel_asked_at)}</span></Line>}
                    {o.closed_reason && <Line name="关闭原因">{CLOSE_REASON[o.closed_reason] ?? o.closed_reason}</Line>}
                    {ending && <Line name="没人处理的话"><span data-no-translate>{moment(o.closes_at)}</span> {ENDING[ending]}</Line>}
                    <Line name="下单时间"><span data-no-translate>{moment(o.created_at)}</span></Line>
                    <Line name="订单号"><span className="select-all font-mono text-xs" data-no-translate>{o.id}</span></Line>
                    {o.stripe_payment_intent_id && <Line name="Stripe"><a href={`https://dashboard.stripe.com/payments/${o.stripe_payment_intent_id}`} target="_blank" rel="noreferrer" className="break-all font-mono text-xs underline" data-no-translate>{o.stripe_payment_intent_id}</a></Line>}
                </dl>
                <div className="mt-5 flex flex-wrap justify-end gap-2">
                    {o.status === 'disputed' && <Link to="/admin/disputes" className="inline-flex h-11 items-center rounded-xl bg-gray-900 px-4 text-sm font-bold text-white hover:bg-gray-800">去裁决</Link>}
                    {o.status === 'completed_pending_payout' && <Link to="/admin/payouts" className="inline-flex h-11 items-center rounded-xl border border-gray-200 px-4 text-sm font-bold hover:bg-gray-50">看收款账户</Link>}
                    {o.status === 'completed_pending_payout' && <button type="button" disabled={busy} onClick={() => void paid()} className="h-11 rounded-xl bg-gray-900 px-4 text-sm font-bold text-white hover:bg-gray-800 disabled:opacity-50">确认已打款</button>}
                    <button type="button" onClick={onClose} className="h-11 rounded-xl px-4 text-sm font-bold text-gray-600 hover:bg-gray-100">关闭</button>
                </div>
            </div>
        </div>
    );
};

const OrderList: React.FC = () => {
    const [orders, setOrders] = useState<Order[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [statusFilter, setStatusFilter] = useState<string>('');
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

    const latest = React.useRef(0);
    const cancelPending = React.useCallback(() => { latest.current++; }, []);
    const fetchOrders = React.useCallback(async () => {
        const request = ++latest.current;
        setLoading(true);
        setLoadError(null);
        try {
            const res = await adminApi.getOrders({
                page,
                limit: 15,
                status: statusFilter || undefined
            });

            const data = (res.data ?? {}) as any;
            if (request !== latest.current) return;
            setOrders(data.orders || []);
            setTotalPages(data.totalPages || 1);
        } catch (err) {
            if (request !== latest.current) return;
            console.error("Fetch orders failed:", err);
            const message = getAdminErrorMessage(err, '加载订单失败');
            setLoadError(message);
            showToast.error(`加载订单失败: ${message}`);
        } finally {
            if (request === latest.current) setLoading(false);
        }
    }, [page, statusFilter]);

    useEffect(() => {
        fetchOrders();
        return cancelPending;
    }, [cancelPending, fetchOrders]);

    const getStatusBadge = (order: Order) => {
        const { name, color } = orderState(order);
        return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${color}`}>{name}</span>;
    };

    const displayedOrders = orders.filter(o => {
        if (!searchTerm) return true;
        const low = searchTerm.toLowerCase();
        return o.id.toLowerCase().includes(low) ||
            o.products?.title?.toLowerCase().includes(low) ||
            [o.buyer?.name, o.buyer?.email, o.seller?.name, o.seller?.email, o.tracking_number].some(v => v?.toLowerCase().includes(low));
    });

    return (
        <div className="space-y-6 animate-fade-in pb-12">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="p-3 bg-white rounded-xl shadow-sm border border-gray-100">
                        <ShoppingBag className="w-6 h-6 text-blue-600" />
                    </div>
                    <div>
                        <h1 className="text-2xl font-black text-gray-800">全量订单</h1>
                        <p className="text-sm text-gray-500 font-medium">查看并管理平台所有交易</p>
                    </div>
                </div>
            </div>

            {/* Filters */}
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-xl flex-1 max-w-sm">
                    <Search className="w-5 h-5 text-gray-400" />
                    <input
                        type="text"
                        placeholder="搜索本页的订单号、商品、买家、卖家或单号"
                        className="bg-transparent border-none outline-none text-sm w-full"
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                    />
                </div>

                <div className="flex items-center gap-2">
                    <Filter className="w-4 h-4 text-gray-400" />
                    <select
                        value={statusFilter}
                        onChange={e => { setPage(1); setStatusFilter(e.target.value); }}
                        className="bg-gray-50 border-none rounded-lg text-sm px-3 py-2 outline-none font-medium text-gray-700"
                    >
                        <option value="">所有状态</option>
                        {ORDER_FILTER.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                    </select>
                </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full">
                        <thead className="bg-gray-50/50 border-b border-gray-100">
                            <tr>
                                <th className="text-left py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-wider">订单信息</th>
                                <th className="text-left py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-wider">买家/卖家</th>
                                <th className="text-left py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-wider">金额</th>
                                <th className="text-left py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-wider">状态</th>
                                <th className="text-left py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-wider">时间</th>
                                <th className="text-right py-4 px-6 text-xs font-bold text-gray-400 uppercase tracking-wider">操作</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {loading ? (
                                <tr>
                                    <td colSpan={6} className="py-12 text-center text-gray-400">加载中</td>
                                </tr>
                            ) : loadError ? (
                                <tr>
                                    <td colSpan={6} className="py-8 px-6">
                                        <ErrorBanner message={loadError} onRetry={fetchOrders} />
                                    </td>
                                </tr>
                            ) : displayedOrders.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="py-12 text-center text-gray-400">无相关订单</td>
                                </tr>
                            ) : (
                                displayedOrders.map(order => (
                                    <tr key={order.id} className="hover:bg-gray-50/50 transition-colors group">
                                        <td className="py-4 px-6">
                                            <div className="flex items-center gap-3">
                                                <div className="w-10 h-10 bg-gray-100 rounded-lg overflow-hidden shrink-0">
                                                    {order.products?.images?.[0] ? (
                                                        <img src={order.products.images[0]} className="w-full h-full object-cover" />
                                                    ) : (
                                                        null
                                                    )}
                                                </div>
                                                <div>
                                                    <div className="font-bold text-gray-800 truncate max-w-[150px]">{order.products ? <span data-no-translate>{order.products.title}</span> : '商品已删除'}</div>
                                                    <div
                                                        className="text-xs text-gray-400 font-mono cursor-pointer hover:text-brand-600 flex items-center gap-1 group/id"
                                                        onClick={() => {
                                                            navigator.clipboard.writeText(order.id);
                                                            // Could show toast here
                                                        }}
                                                        title="点击复制完整ID"
                                                    >
                                                        {order.id.slice(0, 8)}...
                                                        <span className='opacity-0 group-hover/id:opacity-100 transition-opacity'>
                                                            <SearchIcon size={10} />
                                                        </span>
                                                    </div>
                                                    {order.shipping_carrier && (
                                                        <div className="text-[10px] text-gray-500 mt-0.5 flex items-center gap-1">
                                                            <Truck size={10} />
                                                            {order.shipping_carrier}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </td>
                                        <td className="py-4 px-6">
                                            <div className="text-sm">
                                                <div className="flex items-center gap-1.5 mb-1">
                                                    <span className="text-xs bg-blue-50 text-blue-600 px-1.5 rounded">买</span>
                                                    <div className="text-gray-700 truncate max-w-[120px]" title={order.buyer?.email ?? ''} data-no-translate>{order.buyer?.name || order.buyer?.email || '—'}</div>
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <span className="text-xs bg-orange-50 text-orange-600 px-1.5 rounded">卖</span>
                                                    <div className="text-gray-500 truncate max-w-[120px]" title={order.seller?.email ?? ''} data-no-translate>{order.seller?.name || order.seller?.email || '—'}</div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="py-4 px-6">
                                            <div className="font-bold text-gray-900">
                                                {new Intl.NumberFormat('es-MX', { style: 'currency', currency: order.currency || 'MXN' }).format(Number(order.total_amount ?? order.amount ?? 0))}
                                            </div>
                                        </td>
                                        <td className="py-4 px-6">
                                            {getStatusBadge(order)}
                                        </td>
                                        <td className="py-4 px-6 text-sm text-gray-500">
                                            {new Date(order.created_at).toLocaleDateString()}
                                        </td>
                                        <td className="py-4 px-6 text-right">
                                            <button
                                                className="text-gray-400 hover:text-blue-600 p-2 rounded-full hover:bg-blue-50 transition-colors"
                                                title="查看订单" aria-label="查看订单"
                                                onClick={() => setSelectedOrder(order)}
                                            >
                                                <ChevronRight size={18} />
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                <div className="py-4 px-6 border-t border-gray-100 flex items-center justify-between">
                    <span className="text-sm text-gray-500" data-no-translate>{page} / {totalPages}</span>
                    <div className="flex gap-2">
                        <button
                            onClick={() => setPage(p => Math.max(1, p - 1))}
                            disabled={page === 1}
                            className="p-2 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50"
                        >
                            <ChevronLeft size={16} />
                        </button>
                        <button
                            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                            disabled={page === totalPages}
                            className="p-2 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50"
                        >
                            <ChevronRight size={16} />
                        </button>
                    </div>
                </div>
            </div>

            {selectedOrder && <OrderDetail order={selectedOrder} onClose={() => setSelectedOrder(null)} onPaid={() => { setSelectedOrder(null); void fetchOrders(); }} />}
        </div>
    );
};

export default OrderList;
