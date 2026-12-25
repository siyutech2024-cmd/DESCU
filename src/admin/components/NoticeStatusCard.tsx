import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCircle2, MinusCircle, RefreshCw } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import type { NoticeStatus } from '../types/admin';

/** How people hear about messages and orders when DESCU is closed: which ways are open, and a mail to try it. */
export const NoticeStatusCard: React.FC = () => {
    const [status, setStatus] = useState<NoticeStatus | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [test, setTest] = useState<{ ok: boolean; text: string; detail?: string } | null>(null);
    const [sending, setSending] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try { setStatus((await adminApi.getNoticeStatus()).data ?? null); } catch (err) { setError(getAdminErrorMessage(err, '加载失败')); } finally { setLoading(false); }
    }, []);
    useEffect(() => { void load(); }, [load]);
    const send = async () => {
        setSending(true);
        try {
            const { data } = await adminApi.testNotice();
            setTest(data?.success ? { ok: true, text: '已发出，请看收件箱（也看一下垃圾邮件）。', detail: data.to } : { ok: false, text: '没有发出去:', detail: data?.why ?? '' });
        } catch (err) {
            setTest({ ok: false, text: getAdminErrorMessage(err, '没有发出去') });
        } finally {
            setSending(false);
            void load();
        }
    };
    const row = (ok: boolean, name: string, text: React.ReactNode) => (
        <li className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ${ok ? 'bg-green-50 text-green-800' : 'bg-gray-50 text-gray-700'}`}>
            {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0" /> : <MinusCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />}
            <span className="min-w-0"><b>{name}</b><span className="block break-words">{text}</span></span>
        </li>
    );
    return (
        <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900"><Bell className="h-5 w-5 text-pink-600" />通知状态</h2>
                <button type="button" onClick={() => void load()} className="inline-flex h-10 items-center gap-2 rounded-xl border border-gray-200 px-3 text-sm font-medium hover:bg-gray-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />刷新</button>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            {status && (
                <>
                    <ul className="grid gap-2 sm:grid-cols-3">
                        {row(status.mail.ready, '邮件', status.mail.ready
                            ? <>发件人: <span data-no-translate>{status.mail.from}</span><br />今天的邮件: <span data-no-translate>{status.mail.today} / {status.mail.max}</span></>
                            : <>还没开通，缺少环境变量: <span data-no-translate>RESEND_API_KEY</span></>)}
                        {row(status.web.ready, '浏览器', status.web.ready ? <>已开通知的浏览器: <span data-no-translate>{status.web.devices}</span></> : '还没开通')}
                        {row(status.app.ready, '手机应用', status.app.ready ? <>已开通知的手机: <span data-no-translate>{status.app.devices}</span></> : '还没开通，要等下一个应用版本。')}
                    </ul>
                    <p className="mt-3 text-sm text-gray-500">最近一天推送的通知: <span data-no-translate>{status.pushed}</span></p>
                    {status.mail.ready && <button type="button" disabled={sending} onClick={() => void send()} className="mt-4 h-11 rounded-xl border border-gray-900 px-5 text-sm font-bold hover:bg-gray-50 disabled:opacity-50">{sending ? '发送中...' : '给我发一封测试邮件'}</button>}
                    {test && <p role="status" className={`mt-3 text-sm ${test.ok ? 'text-green-700' : 'text-red-700'}`}>{test.text} {test.detail && <span className="break-words" data-no-translate>{test.detail}</span>}</p>}
                </>
            )}
        </section>
    );
};
