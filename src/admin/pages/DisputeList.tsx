import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ExternalLink, MessageSquare, RefreshCw, Shield } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { ErrorBanner } from '../components/ErrorBanner';
import type { AdminDispute, DealOrder, DealPerson, RefundProblem } from '../types/admin';
import { DISPUTE_REASON, STEP, moment, money, orderState, refundReason } from '../utils/deals';
import { sellerNetOfOrder } from '@/lib/pricing';

type Tab = 'open' | 'done';
const TABS: { key: Tab; label: string }[] = [{ key: 'open', label: '待处理' }, { key: 'done', label: '已处理' }];
const VERDICT: Record<string, string> = { resolved_refund: '支持了买家', resolved_release: '支持了卖家', resolving: '处理中' };
const button = 'inline-flex h-11 items-center gap-1.5 rounded-xl px-4 text-sm font-bold disabled:opacity-50';

const Person: React.FC<{ role: string; who: DealPerson | null; asked?: boolean }> = ({ role, who, asked }) => (
    <p className="min-w-0 text-sm">
        <span className="text-gray-500">{role}</span>{' '}
        {who ? <a href={`/user/${who.id}`} target="_blank" rel="noreferrer" className="font-bold text-gray-900 underline" data-no-translate>{who.name || who.email}</a> : <span className="text-gray-500">账号已注销</span>}
        {asked && <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-700">提出方</span>}
        {who?.email && <span className="block truncate text-xs text-gray-500" data-no-translate>{who.email}</span>}
    </p>
);

const Thing: React.FC<{ order: Pick<DealOrder, 'id' | 'product' | 'total_amount' | 'currency'>; children?: React.ReactNode }> = ({ order, children }) => (
    <div className="flex items-start gap-4">
        {order.product?.images?.[0] ? <img src={order.product.images[0]} alt="" className="h-16 w-16 flex-shrink-0 rounded-xl bg-gray-100 object-cover" /> : <span className="h-16 w-16 flex-shrink-0 rounded-xl bg-gray-100" />}
        <div className="min-w-0 flex-1">
            <p className="font-bold text-gray-900">{order.product ? <span data-no-translate>{order.product.title}</span> : '商品已删除'}</p>
            <p className="text-lg font-bold text-gray-900" data-no-translate>{money(order.total_amount, order.currency)}</p>
            {children}
        </div>
    </div>
);

/** What pressing the button does, said before it happens. */
const consequence = (order: DealOrder, action: 'refund' | 'release'): string => {
    if (order.payment_method === 'cash') return action === 'refund' ? '订单会关闭，支持买家。现金没有经过平台，由双方自己结清。' : '订单会算成交，支持卖家。现金没有经过平台，由双方自己结清。';
    return action === 'refund' ? '全部退回买家的银行卡，包括运费和服务费。商品会先暂停，由卖家决定要不要重新上架。' : '货款给卖家，已扣掉服务费。卖家没有自动收款时，会进入转账管理，等你打款。';
};

/** 交易纠纷: what the two said, what happened so far, and a decision; above it the refunds that got stuck. */
const DisputeList: React.FC = () => {
    const [tab, setTab] = useState<Tab>('open');
    const [disputes, setDisputes] = useState<AdminDispute[]>([]);
    const [refunds, setRefunds] = useState<RefundProblem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');
    const [deciding, setDeciding] = useState<{ dispute: AdminDispute; order: DealOrder; action: 'refund' | 'release' } | null>(null);
    const [note, setNote] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const [list, stuck] = await Promise.all([adminApi.getDisputes(tab), adminApi.getRefundProblems()]);
            setDisputes(list.data?.disputes ?? []);
            setRefunds(stuck.data?.orders ?? []);
        } catch (err) {
            setError(getAdminErrorMessage(err, '加载失败'));
        } finally {
            setLoading(false);
        }
    }, [tab]);
    useEffect(() => { void load(); }, [load]);

    const act = async (id: string, work: () => Promise<unknown>) => {
        setBusy(id);
        try {
            await work();
            await load();
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '操作失败'));
        } finally {
            setBusy('');
        }
    };
    const decide = () => {
        if (!deciding) return;
        const { dispute, action } = deciding;
        void act(dispute.id, async () => {
            const { data } = await adminApi.resolveDispute(dispute.id, action, note.trim());
            setDeciding(null);
            setNote('');
            if (data?.paidBack === false) toast.error('已裁决，但退款暂时没发出去，每小时会自动重试。', { duration: 8000 });
            else toast.success('已裁决，双方都会收到通知。');
        });
    };
    const again = (o: RefundProblem) => act(o.id, async () => {
        const { data } = await adminApi.refundAgain(o.id);
        if (data?.success) toast.success('退款已发出');
        else toast.error('还是没成功，请看下面的原因。');
    });
    const settled = (o: RefundProblem) => {
        if (confirm('已经手动退款了？这条提醒会消失，不会再自动退款。')) void act(o.id, async () => { await adminApi.refundSettled(o.id); toast.success('已记录'); });
    };
    const chat = (id: string | null) => id && <Link to={`/admin/messages?chat=${id}`} className={`${button} border border-gray-200 hover:bg-gray-50`}><MessageSquare className="h-4 w-4" />看聊天记录</Link>;

    return (
        <div className="space-y-6">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900"><Shield className="h-7 w-7 text-red-600" />交易纠纷</h1>
                    <p className="mt-1 text-gray-500">买卖双方请平台核实的订单，和没退成功的钱</p>
                </div>
                <button type="button" onClick={() => void load()} className="inline-flex h-11 flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-gray-200 bg-white px-4 text-sm font-medium hover:bg-gray-50">
                    <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />刷新
                </button>
            </div>

            {refunds.length > 0 && (
                <section className="rounded-2xl border border-red-200 bg-red-50 p-4 md:p-5">
                    <h2 className="font-bold text-red-800">没退成功的钱: <span data-no-translate>{refunds.length}</span></h2>
                    <ul className="mt-3 space-y-3">
                        {refunds.map(o => (
                            <li key={o.id} className="rounded-2xl bg-white p-4">
                                <Thing order={o}>
                                    <Person role="退给买家" who={o.buyer} />
                                    {refundReason(o.refund_error)
                                        ? <p className="mt-2 text-sm text-gray-700">{refundReason(o.refund_error)}</p>
                                        : <>
                                            <p className="mt-2 text-sm text-gray-700">原因: <span data-no-translate>{o.refund_error}</span></p>
                                            <p className="mt-1 text-sm text-gray-500">{o.retry ? '每小时自动重试一次。' : '不会自动重试，请核对后处理。'}</p>
                                        </>}
                                </Thing>
                                <div className="mt-4 flex flex-wrap gap-2">
                                    {o.retry && <button type="button" disabled={busy === o.id} onClick={() => void again(o)} className={`${button} bg-gray-900 text-white hover:bg-gray-800`}>现在重试</button>}
                                    {o.stripe_payment_intent_id && <a href={`https://dashboard.stripe.com/payments/${o.stripe_payment_intent_id}`} target="_blank" rel="noreferrer" className={`${button} border border-gray-200 hover:bg-gray-50`}><ExternalLink className="h-4 w-4" />查看这笔付款</a>}
                                    <button type="button" disabled={busy === o.id} onClick={() => settled(o)} className={`${button} border border-gray-200 hover:bg-gray-50`}>我已手动退款</button>
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <div className="flex gap-2">
                {TABS.map(t => <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-pressed={tab === t.key} className={`h-11 rounded-xl border px-4 text-sm font-bold ${tab === t.key ? 'border-pink-600 bg-pink-600 text-white' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}>{t.label}</button>)}
            </div>

            {error ? <ErrorBanner message={error} onRetry={() => void load()} />
                : loading && disputes.length === 0 ? <div className="py-16 text-center text-gray-400">加载中</div>
                : disputes.length === 0 ? <div className="rounded-2xl border border-gray-100 bg-white py-16 text-center text-gray-500">{tab === 'open' ? '没有待处理的纠纷' : '暂无数据'}</div>
                : (
                    <ul className="space-y-4">
                        {disputes.map(d => {
                            const o = d.order, state = o && orderState(o), online = o?.payment_method === 'online';
                            return (
                                <li key={d.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm md:p-5">
                                    <p className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                                        <span className="rounded-full bg-red-50 px-2.5 py-1 font-bold text-red-700">{DISPUTE_REASON[d.reason] ?? d.reason}</span>
                                        {state && <span className={`rounded-full px-2.5 py-1 font-bold ${state.color}`}>{state.name}</span>}
                                        {VERDICT[d.status] && <span className="rounded-full bg-green-50 px-2.5 py-1 font-bold text-green-800">{VERDICT[d.status]}</span>}
                                        <span className="text-gray-500" data-no-translate>{moment(d.created_at)}</span>
                                    </p>
                                    {o ? (
                                        <>
                                            <Thing order={o}>
                                                <p className="text-sm text-gray-600">{o.order_type === 'shipping' ? '快递' : '当面交易'}: {online ? '线上付款，钱在平台' : '现金，钱没有经过平台'}</p>
                                                {o.tracking_number && <p className="text-sm text-gray-600" data-no-translate>{[o.shipping_carrier, o.tracking_number].filter(Boolean).join(' ')}</p>}
                                                {o.meetup_location && <p className="text-sm text-gray-600" data-no-translate>{[o.meetup_location, moment(o.meetup_time)].filter(Boolean).join(', ')}</p>}
                                            </Thing>
                                            <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                                <Person role="买家" who={o.buyer} asked={!!d.created_by && d.created_by === o.buyer?.id} />
                                                <Person role="卖家" who={o.seller} asked={!!d.created_by && d.created_by === o.seller?.id} />
                                            </div>
                                        </>
                                    ) : <p className="text-sm text-gray-500">订单已删除</p>}
                                    {!d.created_by && <p className="mt-3 text-sm text-gray-500">系统自动提交的，双方都没有申请。</p>}
                                    {d.description && <p className="mt-3 whitespace-pre-wrap break-words rounded-xl bg-gray-50 p-3 text-sm text-gray-900" data-no-translate>{d.description}</p>}
                                    {(d.photos?.length ?? 0) > 0 && (
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            {d.photos!.map((src, i) => <a key={src} href={src} target="_blank" rel="noreferrer" aria-label={`照片 ${i + 1}`}><img src={src} alt="" className="h-24 w-24 rounded-xl border border-gray-100 object-cover" /></a>)}
                                        </div>
                                    )}
                                    {d.steps.length > 0 && (
                                        <details className="mt-3 text-sm">
                                            <summary className="cursor-pointer font-bold text-gray-700">订单经过 ({d.steps.length})</summary>
                                            <ol className="mt-2 space-y-1.5 border-l-2 border-gray-100 pl-3">
                                                {d.steps.map((s, i) => <li key={i}><span className="mr-2 text-xs text-gray-500" data-no-translate>{moment(s.created_at)}</span>{STEP[s.event_type] ?? <span data-no-translate>{s.event_type}</span>}</li>)}
                                            </ol>
                                        </details>
                                    )}
                                    {d.admin_note && <p className="mt-3 text-sm text-gray-500">裁决备注: <span data-no-translate>{d.admin_note}</span></p>}
                                    <div className="mt-4 flex flex-wrap gap-2">
                                        {chat(o?.conversationId ?? null)}
                                        {o?.product && <a href={`/product/${o.product.id}`} target="_blank" rel="noreferrer" className={`${button} border border-gray-200 hover:bg-gray-50`}><ExternalLink className="h-4 w-4" />查看商品</a>}
                                        {d.status === 'open' && o && (
                                            <>
                                                <button type="button" disabled={busy === d.id} onClick={() => setDeciding({ dispute: d, order: o, action: 'refund' })} className={`${button} bg-gray-900 text-white hover:bg-gray-800`}>{online ? <>退给买家 <span data-no-translate>{money(o.total_amount, o.currency)}</span></> : '支持买家'}</button>
                                                <button type="button" disabled={busy === d.id} onClick={() => setDeciding({ dispute: d, order: o, action: 'release' })} className={`${button} border border-gray-900 hover:bg-gray-50`}>{online ? <>付给卖家 <span data-no-translate>{money(sellerNetOfOrder(o).net, o.currency)}</span></> : '支持卖家'}</button>
                                            </>
                                        )}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}

            {deciding && (
                <div className="fixed inset-0 z-50 !mt-0 flex items-center justify-center bg-black/50 p-4" onClick={() => !busy && setDeciding(null)}>
                    <div role="dialog" aria-modal="true" aria-label="裁决" className="w-full max-w-lg rounded-2xl bg-white p-6" onClick={e => e.stopPropagation()}>
                        <h2 className="text-lg font-bold text-gray-900">{deciding.action === 'refund' ? '支持买家？' : '支持卖家？'}</h2>
                        <p className="mt-2 text-sm leading-6 text-gray-700">{consequence(deciding.order, deciding.action)}</p>
                        <p className="mt-1 text-sm text-gray-500">裁决后不能撤回，双方都会收到通知。</p>
                        <label htmlFor="verdict" className="mt-4 block text-sm font-bold text-gray-700">备注（只有后台能看到）</label>
                        <textarea id="verdict" rows={3} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-pink-500" />
                        <div className="mt-5 flex justify-end gap-2">
                            <button type="button" disabled={!!busy} onClick={() => setDeciding(null)} className={`${button} border border-gray-200 hover:bg-gray-50`}>取消</button>
                            <button type="button" disabled={!!busy} onClick={decide} className={`${button} bg-gray-900 text-white hover:bg-gray-800`}>{busy ? '处理中' : '确定裁决'}</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default DisputeList;
