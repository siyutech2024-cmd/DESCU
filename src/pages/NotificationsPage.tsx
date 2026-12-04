import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Bell, Package, Tag, Zap, ShieldCheck, HandCoins } from 'lucide-react';
import { useLanguage } from '@/i18n';
import { useAuth } from '@/features/auth';
import { useMarkAllRead, useNotificationList, notificationTarget, notificationTitle, type AppNotification } from '@/features/notifications';
import { EmptyState, IconButton } from '@/components/ui/primitives';
import { SignedOutPlaceholder } from '@/components/SignedOutPlaceholder';
import { useBackNavigation } from '@/lib/useBackNavigation';

const ICONS: Record<string, React.ReactNode> = {
    order_event: <Package size={18} />,
    offer_event: <HandCoins size={18} />,
    listing_review: <Tag size={18} />,
    promotion_event: <Zap size={18} />,
    verification_result: <ShieldCheck size={18} />,
};

const timeAgo = (iso: string, language: string) => {
    const diff = (Date.now() - new Date(iso).getTime()) / 1000;
    const rtf = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
    if (diff < 3600) return rtf.format(-Math.max(1, Math.round(diff / 60)), 'minute');
    if (diff < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
    return rtf.format(-Math.round(diff / 86400), 'day');
};

/** The bell: everything that happened while you were away, newest first. */
export const NotificationsPage: React.FC = () => {
    const { t, language } = useLanguage();
    const { user } = useAuth();
    const navigate = useNavigate();
    const goBack = useBackNavigation('/');
    const { data, isLoading } = useNotificationList(!!user);
    const markAll = useMarkAllRead();

    // Opening the list counts as reading it (the unread dots stay for this visit).
    const unread = data?.unread ?? 0;
    useEffect(() => {
        if (unread > 0 && !markAll.isPending) markAll.mutate();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [unread]);

    if (!user) return <SignedOutPlaceholder hintKey="auth.signed_out_hint_profile" icon={Bell} />;

    const items = data?.notifications ?? [];
    const open = (n: AppNotification) => {
        const to = notificationTarget(n);
        if (to) navigate(to);
    };

    return (
        <div className="max-w-2xl mx-auto w-full px-4 pt-4 pb-10 animate-fade-in">
            <div className="flex items-center gap-2 mb-4">
                <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2"><ArrowLeft size={22} /></IconButton>
                <h1 className="text-2xl font-black text-gray-900 tracking-tight">{t('notif.title')}</h1>
            </div>

            {isLoading ? (
                <div className="space-y-2">{[0, 1, 2].map(i => <div key={i} className="h-[72px] rounded-2xl bg-white border border-gray-100 animate-pulse" />)}</div>
            ) : items.length === 0 ? (
                <EmptyState icon={<Bell size={26} />} title={t('notif.empty')} hint={t('notif.empty_hint')} className="bg-white rounded-2xl border border-gray-100" />
            ) : (
                <ul className="bg-white rounded-2xl border border-gray-100 shadow-sm divide-y divide-gray-100 overflow-hidden">
                    {items.map(n => (
                        <li key={n.id}>
                            <button type="button" onClick={() => open(n)} className="w-full min-h-[72px] flex items-start gap-3 p-4 text-left hover:bg-gray-50 focus:outline-none focus-visible:bg-brand-50 transition-colors">
                                <span className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${n.is_read ? 'bg-gray-100 text-gray-500' : 'bg-brand-50 text-brand-600'}`}>
                                    {ICONS[n.notification_type] ?? <Bell size={18} />}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="flex items-start gap-2">
                                        <span className={`flex-1 text-sm leading-snug ${n.is_read ? 'font-semibold text-gray-700' : 'font-bold text-gray-900'}`}>{notificationTitle(n, t)}</span>
                                        {!n.is_read && <span className="mt-1.5 w-2 h-2 rounded-full bg-brand-600 flex-shrink-0" aria-label={t('notif.unread')} />}
                                    </span>
                                    {(n.data?.productTitle || n.body) && <span className="block text-xs text-gray-500 mt-0.5 truncate">{n.data?.productTitle || n.body}</span>}
                                    <span className="block text-[11px] text-gray-400 mt-1">{timeAgo(n.created_at, language)}</span>
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};
