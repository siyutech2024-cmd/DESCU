import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { BellRing, Mail } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import { api } from '@/lib/api/client';
import { pushState, turnOnPush, type PushState } from '@/features/notifications/push';
import type { NoticeSettings } from '@/features/notifications/useNotices';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';

/**
 * Whether this browser makes itself heard when a customer writes, also with the page closed. Each device is switched on once.
 * Whoever is told at all also gets an e-mail when nobody has answered for some minutes.
 */
export const ChatNotices: React.FC<{ watching: boolean; /** The server can write e-mails. */ mail: boolean; onChange: (watching: boolean) => void }> = ({ watching, mail, onChange }) => {
    const [here, setHere] = useState<PushState | null>(null), [busy, setBusy] = useState(false);
    useEffect(() => { let alive = true; pushState().then(s => { if (alive) setHere(s); }, () => { if (alive) setHere('none'); }); return () => { alive = false; }; }, []);
    const on = async () => {
        setBusy(true);
        try {
            const settings = await api.get<NoticeSettings>('/api/notices/settings', { auth: 'required' });
            if (!settings.publicKey) { toast.error('服务器还没有开通浏览器提醒'); return; }
            const state = await turnOnPush(settings.publicKey);
            setHere(state);
            if (state !== 'on') return;
            if (!settings.push) await api.put('/api/notices/settings', { push: true }, { auth: 'required' });
            await adminApi.watchWholesaleChats(true, getAdminLang());
            onChange(true);
            toast.success('这台设备的提醒打开了');
        } catch (err) { toast.error(getAdminErrorMessage(err, '提醒没有打开')); } finally { setBusy(false); }
    };
    const watch = async (on: boolean) => {
        setBusy(true);
        try { await adminApi.watchWholesaleChats(on, getAdminLang()); onChange(on); } catch (err) { toast.error(getAdminErrorMessage(err, '没有改成功')); } finally { setBusy(false); }
    };
    if (!here) return null;
    const shows = here !== 'none' && here !== 'blocked';
    if (watching && (here === 'on' || (!shows && mail))) return <p className="flex min-h-11 items-center justify-between gap-2 px-1 text-[13px] text-gray-600"><span className="flex items-center gap-1.5">{here === 'on' ? <BellRing size={15} className="flex-shrink-0" aria-hidden="true" /> : <Mail size={15} className="flex-shrink-0" aria-hidden="true" />}<span>{here === 'on' ? '这台设备会提醒你' : '几分钟没人回，会发邮件给你'}</span></span><button type="button" disabled={busy} onClick={() => void watch(false)} className="min-h-11 flex-shrink-0 rounded-lg px-1 font-bold text-brand-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">关掉提醒</button></p>;
    return (
        <div className="rounded-3xl bg-blush p-4">
            <p className="text-[15px] font-bold leading-5">客人写信时提醒我</p>
            <p className="mt-1 text-[13px] leading-[19px] text-gray-700">{here === 'none' ? '这个浏览器弹不出提醒。电脑和安卓手机请用谷歌浏览器打开这个页面。' : here === 'blocked' ? '浏览器关掉了这个网站的通知。在浏览器的网站设置里允许通知，再回来打开。' : '有新消息或新订单，页面关着也会弹出来。手机和电脑各打开一次。'}{mail && <span>几分钟没人回，再发邮件给你。</span>}</p>
            {shows ? <Button size="sm" className="mt-3" loading={busy} icon={<BellRing size={16} />} onClick={() => void on()}>打开提醒</Button>
                : mail && <Button size="sm" className="mt-3" loading={busy} icon={<Mail size={16} />} onClick={() => void watch(true)}>发邮件提醒我</Button>}
        </div>
    );
};
