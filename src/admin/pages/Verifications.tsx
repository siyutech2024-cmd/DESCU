import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { BadgeCheck, Check, ExternalLink, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import type { IdentityVerification } from '../types/admin';

type Tab = 'pending' | 'approved' | 'rejected';
const TABS: { key: Tab; label: string }[] = [
    { key: 'pending', label: '待审核' },
    { key: 'approved', label: '已通过' },
    { key: 'rejected', label: '已拒绝' },
];
const DOC_LABEL: Record<string, string> = { ine: 'INE', passport: '护照', other: '其他' };
const REJECT_REASONS = ['照片不清晰', '证件与自拍不符', '证件已过期', '缺少证件背面'];

const Photo: React.FC<{ url: string | null; label: string }> = ({ url, label }) => (
    <figure className="flex-1 min-w-[140px]">
        {url ? (
            <a href={url} target="_blank" rel="noreferrer" className="block aspect-[4/3] rounded-xl overflow-hidden bg-gray-100 border border-gray-200 relative group">
                <img src={url} alt={label} className="w-full h-full object-cover" />
                <ExternalLink className="w-4 h-4 absolute top-2 right-2 text-white drop-shadow opacity-0 group-hover:opacity-100" />
            </a>
        ) : (
            <div className="aspect-[4/3] rounded-xl bg-gray-50 border border-dashed border-gray-200 flex items-center justify-center text-xs text-gray-400">已删除</div>
        )}
        <figcaption className="mt-1 text-xs font-medium text-gray-500">{label}</figcaption>
    </figure>
);

/** Identity verification queue: compare ID and selfie, approve or reject with a reason. */
export const Verifications: React.FC = () => {
    const [tab, setTab] = useState<Tab>('pending');
    const [items, setItems] = useState<IdentityVerification[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<string | null>(null);
    const [reasons, setReasons] = useState<Record<string, string>>({});

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await adminApi.getVerifications(tab);
            setItems(res.data?.items ?? []);
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '加载失败'));
        } finally {
            setLoading(false);
        }
    }, [tab]);

    useEffect(() => { load(); }, [load]);

    const decide = async (item: IdentityVerification, decision: 'approved' | 'rejected') => {
        const reason = reasons[item.id]?.trim();
        if (decision === 'rejected' && !reason) { toast.error('请选择或填写拒绝原因'); return; }
        setBusy(item.id);
        try {
            await adminApi.decideVerification(item.id, decision, reason);
            toast.success(decision === 'approved' ? '认证成功' : '已拒绝');
            setItems(list => list.filter(i => i.id !== item.id));
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '操作失败'));
        } finally {
            setBusy(null);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><ShieldCheck className="w-7 h-7 text-blue-600" />实名认证</h1>
                    <p className="text-gray-500 mt-1">核对证件与自拍，通过后卖家显示认证徽章；照片在审核 30 天后自动删除</p>
                </div>
                <button onClick={load} className="h-11 px-4 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 inline-flex items-center gap-2 text-sm font-medium">
                    <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />刷新
                </button>
            </div>

            <div className="flex gap-2">
                {TABS.map(t => (
                    <button key={t.key} onClick={() => setTab(t.key)} className={`h-11 px-4 rounded-xl text-sm font-bold border ${tab === t.key ? 'bg-pink-600 text-white border-pink-600' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}>
                        {t.label}
                    </button>
                ))}
            </div>

            {loading ? (
                <div className="py-16 text-center text-gray-400">加载中</div>
            ) : items.length === 0 ? (
                <div className="py-16 text-center bg-white rounded-2xl border border-gray-100">
                    <BadgeCheck className="w-10 h-10 mx-auto text-gray-300" />
                    <p className="mt-2 text-gray-500">暂无数据</p>
                </div>
            ) : (
                <div className="space-y-4">
                    {items.map(item => (
                        <div key={item.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                            <div className="flex flex-wrap items-center gap-3 mb-4">
                                {item.user?.avatar_url && <img src={item.user.avatar_url} alt="" className="w-10 h-10 rounded-full object-cover" />}
                                <div className="min-w-0">
                                    <p className="font-bold text-gray-900" data-no-translate>{item.user?.name || item.user?.email || item.user_id}</p>
                                    <p className="text-xs text-gray-500" data-no-translate>{item.user?.email}</p>
                                </div>
                                <span className="ml-auto px-2.5 py-1 rounded-full bg-gray-100 text-xs font-bold text-gray-700">{DOC_LABEL[item.doc_type] ?? item.doc_type}</span>
                                <span className="text-xs text-gray-400">{new Date(item.submitted_at).toLocaleString()}</span>
                            </div>
                            <div className="flex flex-wrap gap-3">
                                <Photo url={item.frontUrl} label="证件正面" />
                                {(item.backUrl || item.doc_type === 'ine') && <Photo url={item.backUrl} label="证件背面" />}
                                <Photo url={item.selfieUrl} label="手持证件自拍" />
                            </div>

                            {item.status === 'rejected' && item.reject_reason && <p className="mt-3 text-sm text-red-600">原因: {item.reject_reason}</p>}

                            {tab === 'pending' && (
                                <div className="mt-4 flex flex-wrap items-center gap-2">
                                    {REJECT_REASONS.map(r => (
                                        <button key={r} onClick={() => setReasons(s => ({ ...s, [item.id]: r }))} className={`h-9 px-3 rounded-lg text-xs font-medium border ${reasons[item.id] === r ? 'border-red-300 bg-red-50 text-red-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>{r}</button>
                                    ))}
                                    <input
                                        value={reasons[item.id] ?? ''}
                                        onChange={e => setReasons(s => ({ ...s, [item.id]: e.target.value }))}
                                        placeholder="拒绝原因（用户可见）"
                                        className="flex-1 min-w-[180px] h-11 rounded-xl border border-gray-200 px-3 text-sm"
                                    />
                                    <button disabled={busy === item.id} onClick={() => decide(item, 'rejected')} className="h-11 px-4 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 inline-flex items-center gap-1.5 text-sm font-bold disabled:opacity-50"><X className="w-4 h-4" />拒绝</button>
                                    <button disabled={busy === item.id} onClick={() => decide(item, 'approved')} className="h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 text-sm font-bold disabled:opacity-50"><Check className="w-4 h-4" />通过认证</button>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};
