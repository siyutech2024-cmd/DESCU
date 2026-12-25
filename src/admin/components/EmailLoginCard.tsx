import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { KeyRound } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { Switch } from '@/components/ui/primitives';

const KEY = 'email_login';
/** The sign-in by a code: switched on once Supabase can send mail (docs/setup/EMAIL_LOGIN.md). */
export const EmailLoginCard: React.FC = () => {
    const [on, setOn] = useState<boolean | null>(null);
    useEffect(() => { adminApi.getSettings().then(r => setOn(r.data?.settings.find(s => s.setting_key === KEY)?.setting_value === 'true'), () => setOn(false)); }, []);
    const change = async (next: boolean) => {
        setOn(next);
        try { await adminApi.batchUpdateSettings([{ setting_key: KEY, setting_value: String(next), description: '邮箱验证码登录' }]); toast.success('已保存'); } catch (err) { setOn(!next); toast.error(getAdminErrorMessage(err, '没有保存成功')); }
    };
    return (
        <section className="flex items-start justify-between gap-4 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
            <div className="min-w-0"><h2 id="email-login" className="flex items-center gap-2 text-lg font-bold text-gray-900"><KeyRound className="h-5 w-5 text-pink-600" />邮箱验证码登录</h2><p className="mt-1 max-w-xl text-sm text-gray-600">从脸书里点进来的人不能用谷歌登录，验证码可以。和上面的邮件用同一家发信服务，接好再打开。</p></div>
            <Switch on={!!on} disabled={on === null} onChange={change} labelledBy="email-login" />
        </section>
    );
};
