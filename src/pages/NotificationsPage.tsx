import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useAuth } from '@/features/auth';
import { timeAgo } from '@/lib/timeAgo';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { NoticeOffer, useMarkAllRead, useNotificationList, notificationTarget, notificationWords } from '@/features/notifications';
import { SignedOutPlaceholder } from '@/components/SignedOutPlaceholder';
import { Button, EmptyState, IconButton } from '@/components/ui/primitives';

/** Everything that happened while you were away, newest first. */
export const NotificationsPage: React.FC = () => {
    const c = useCopy();
    const { t, language } = useLanguage();
    const { user } = useAuth();
    const navigate = useNavigate();
    const goBack = useBackNavigation('/');
    const { data, isLoading, isError, refetch } = useNotificationList(!!user);
    const markAll = useMarkAllRead();
    const fresh = useRef(new Set<string>());
    useSEO({ title: `${t('notif.title')} | DESCU`, noindex: true });

    // Opening the list counts as reading it.
    const unread = data?.unread ?? 0;
    useEffect(() => {
        if (unread > 0 && !markAll.isPending) markAll.mutate();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [unread]);

    if (!user) return <SignedOutPlaceholder hintKey="auth.signed_out_hint_profile" />;

    const items = data?.notifications ?? [];
    // Opening the page marks everything as read; what was new stays marked until the person leaves.
    for (const n of items) if (!n.is_read) fresh.current.add(n.id);

    return (
        <main className="mx-auto w-full min-w-0 max-w-2xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            {isLoading ? (
                <div className="mt-4 animate-pulse space-y-4" role="status" aria-label={t('common.loading')}>{[0, 1, 2, 3].map(i => <div key={i} className="h-12 rounded-2xl bg-gray-100" />)}</div>
            ) : isError ? (
                <EmptyState title={c('No pude cargar tus avisos.', "I couldn't load your notices.", '通知没加载出来。')} action={<Button onClick={() => refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>} />
            ) : items.length === 0 ? (
                <EmptyState className="!pt-4" title={c('Nada nuevo por ahora.', 'Nothing new for now.', '暂时没有新通知。')} hint={t('notif.empty_hint')} />
            ) : (
                <>
                    <h1 className="mt-1 text-[27px] font-semibold leading-9 tracking-[-0.015em] md:text-[34px] md:leading-[44px]">{c('Mientras no estabas.', 'While you were away.', '你不在的时候。')}</h1>
                    <NoticeOffer className="mt-4" />
                    <ul className="mt-4 border-b border-gray-200">
                        {items.map(n => {
                            const { title, text } = notificationWords(n, language), thing = n.data?.productTitle || n.body;
                            return (
                            <li key={n.id} className="border-t border-gray-200">
                                <button type="button" onClick={() => navigate(notificationTarget(n))} className="flex w-full items-start gap-3 py-3.5 text-left transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                    <span className="min-w-0 flex-1">
                                        <span className={`block text-[15px] leading-[21px] ${fresh.current.has(n.id) ? 'font-bold' : 'font-medium'}`}>{title}{fresh.current.has(n.id) && <span className="sr-only"> ({t('notif.unread')})</span>}</span>
                                        {(n.data?.question || text) && <span className="mt-0.5 block text-sm leading-5 text-gray-700">{n.data?.question ? `“${n.data.question}”` : text}</span>}
                                        <span className="mt-0.5 block truncate text-[13px] text-gray-500">{[thing, timeAgo(n.created_at, language)].filter(Boolean).join(' · ')}</span>
                                    </span>
                                    {fresh.current.has(n.id) && <span aria-hidden="true" className="mr-1 mt-[7px] h-2 w-2 flex-shrink-0 rounded-full bg-brand-600" />}
                                </button>
                            </li>
                            );
                        })}
                    </ul>
                </>
            )}
        </main>
    );
};
