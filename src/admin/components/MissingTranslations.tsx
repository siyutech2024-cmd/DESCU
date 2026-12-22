import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Languages } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';

/** Shows up only when live listings are missing a language, and fills them in batch by batch. */
export const MissingTranslations: React.FC<{ onDone: () => void }> = ({ onDone }) => {
    const [remaining, setRemaining] = useState(0);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        adminApi.getMissingTranslations().then(r => setRemaining(r.data?.remaining ?? 0)).catch(() => setRemaining(0));
    }, []);

    const fill = async () => {
        setBusy(true);
        try {
            for (let left = remaining; left > 0;) {
                const r = (await adminApi.translateMissing()).data;
                if (!r || r.translated === 0) throw new Error('这次没有翻译成功，请稍后再试');
                left = r.remaining;
                setRemaining(left);
            }
            toast.success('翻译完成');
            onDone();
        } catch (err) {
            toast.error(getAdminErrorMessage(err, '操作失败'));
        } finally {
            setBusy(false);
        }
    };

    if (remaining === 0) return null;
    return (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4">
            <Languages className="h-5 w-5 flex-shrink-0 text-pink-600" />
            <p className="min-w-0 flex-1 text-sm text-gray-900"><b data-no-translate>{remaining}</b> 件在售商品还缺语言版本，其他语言的顾客看到的是原文。</p>
            <button type="button" disabled={busy} onClick={() => void fill()} className="h-11 rounded-xl bg-gray-900 px-5 text-sm font-bold text-white hover:bg-gray-800 disabled:opacity-60">{busy ? '正在翻译' : '补全翻译'}</button>
        </div>
    );
};
