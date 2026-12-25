import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, RefreshCw, XCircle } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import type { StripeStatus } from '../types/admin';

/** What each check means, in plain words (pass / fail). */
const LABELS: Record<string, { pass: string; fail: string }> = {
    secret_key: { pass: '服务端密钥有效', fail: '服务端密钥未配置或无效' },
    same_account: { pass: '前端公钥和服务端密钥属于同一个账户', fail: '前端公钥和服务端密钥属于不同账户，付款表单会打不开' },
    live_mode: { pass: '正式环境密钥', fail: '当前不是正式环境密钥' },
    charges: { pass: '账户可以收款', fail: '账户暂不能收款' },
    payouts: { pass: '账户可以提现到银行', fail: '账户暂不能提现' },
    webhook_secret: { pass: '已配置回调签名密钥', fail: '未配置回调签名密钥' },
    payment_webhook: { pass: '付款成功会实时通知本站', fail: '没有付款成功回调，目前靠每半小时对账补记' },
};

/** Settings mistakes the server can name outright, with what to do about each. */
const PROBLEMS: Record<string, string> = {
    secret_key_missing: '没有配置服务端密钥，无法收款',
    secret_key_is_webhook_secret: '服务端密钥一栏填成了回调签名密钥，现在无法收款，请换回服务端密钥',
    secret_key_is_publishable_key: '服务端密钥一栏填成了前端公钥，现在无法收款，请换回服务端密钥',
    secret_key_unrecognized: '服务端密钥的格式不对，现在很可能无法收款',
    webhook_secret_missing: '没有配置回调签名密钥',
    webhook_secret_is_api_key: '回调签名密钥一栏填成了接口密钥，请换成回调签名密钥',
    webhook_secret_unrecognized: '回调签名密钥的格式不对',
};

/**
 * Payments health: which Stripe account the site charges, whether the app and the server
 * agree on it, and whether Stripe is set up to notify us. Read-only.
 */
export const StripeStatusCard: React.FC = () => {
    const [status, setStatus] = useState<StripeStatus | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const res = await adminApi.getStripeStatus();
            setStatus(res.data ?? null);
        } catch (err) {
            setError(getAdminErrorMessage(err, '加载失败'));
        } finally {
            setLoading(false);
        }
    }, []);
    useEffect(() => { load(); }, [load]);

    const ourEndpoints = status?.webhook.endpoints.filter(e => e.pointsHere) ?? [];

    return (
        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                    <CreditCard className="w-5 h-5 text-pink-600" />支付状态
                    {status && (
                        <span className={`ml-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${status.ok ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>
                            {status.ok ? '全部正常' : '需要处理'}
                        </span>
                    )}
                </h2>
                <button onClick={load} className="h-10 px-3 rounded-xl border border-gray-200 hover:bg-gray-50 inline-flex items-center gap-2 text-sm font-medium">
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />刷新
                </button>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}
            {!status && loading && <p className="text-sm text-gray-400">加载中</p>}

            {status && (
                <div className="space-y-4">
                    {(status.problems ?? []).filter(p => PROBLEMS[p]).map(p => (
                        <p key={p} className="flex items-start gap-2 rounded-xl bg-red-50 text-red-800 px-3 py-2.5 text-sm font-medium">
                            <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" /><span>{PROBLEMS[p]}</span>
                        </p>
                    ))}
                    <ul className="grid sm:grid-cols-2 gap-2">
                        {status.checks.map(c => (
                            <li key={c.id} className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ${c.ok ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-900'}`}>
                                {c.ok ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
                                <span>{(LABELS[c.id] ?? { pass: c.id, fail: c.id })[c.ok ? 'pass' : 'fail']}</span>
                            </li>
                        ))}
                    </ul>

                    <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
                        <div className="flex justify-between gap-3"><dt className="text-gray-500">收款账户</dt><dd className="font-mono text-gray-900" data-no-translate>{status.account?.id ?? '—'}{status.account?.country ? ` · ${status.account.country}` : ''}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-gray-500">前端公钥所属账户</dt><dd className="font-mono text-gray-900" data-no-translate>{status.publishableKeyAccount ?? '—'}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-gray-500">账户余额</dt><dd className="text-gray-900 tabular-nums" data-no-translate>{status.balance.length ? status.balance.map(b => `${b.currency} ${b.available.toFixed(2)} (+${b.pending.toFixed(2)})`).join(' · ') : '—'}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-gray-500">已处理的回调事件</dt><dd className="text-gray-900 tabular-nums" data-no-translate>{status.webhook.eventsProcessed}{status.webhook.lastEvent ? ` · ${new Date(status.webhook.lastEvent.created_at).toLocaleDateString()}` : ''}</dd></div>
                    </dl>
                    {status.balance.some(b => b.available < 0) && <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900">余额是负数：退款会先排队，有新的付款到账或充值以后才退得出去。</p>}

                    <div className="text-sm">
                        <p className="text-gray-500 mb-1">指向本站的回调地址</p>
                        {ourEndpoints.length === 0 ? (
                            <p className="text-amber-700">该账户下没有指向本站的回调地址</p>
                        ) : (
                            <ul className="space-y-1">
                                {ourEndpoints.map(e => (
                                    <li key={e.url + e.events.join()} className="rounded-lg bg-gray-50 px-3 py-2">
                                        <span className="font-mono text-xs text-gray-800" data-no-translate>{e.url}</span>
                                        <span className={`ml-2 text-xs font-bold ${e.coversPayments && !e.connect ? 'text-green-700' : 'text-amber-700'}`}>{e.coversPayments && !e.connect ? '包含付款事件' : '不包含付款事件'}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {status.webhook.error && <p className="text-xs text-gray-400 mt-1" data-no-translate>{status.webhook.error}</p>}
                        {status.accountError && <p className="text-xs text-gray-400 mt-1" data-no-translate>{status.accountError}</p>}
                    </div>
                </div>
            )}
        </section>
    );
};
