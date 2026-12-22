import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { Conversation, User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { ChatList } from '@/features/chat/components/ChatList';
import { ChatWindow } from '@/features/chat/components/ChatWindow';
import { SignedOutPlaceholder } from '@/components/SignedOutPlaceholder';
import { Button, EmptyState } from '@/components/ui/primitives';

interface ChatPageProps {
    conversations: Conversation[];
    loading: boolean;
    user: User | null;
}

/** Phones: the list or a thread. Desktop: the list on the left, the thread on the right. */
export const ChatPage: React.FC<ChatPageProps> = ({ conversations, loading, user }) => {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const c = useCopy();
    const { t } = useLanguage();
    const goBack = useBackNavigation('/chat');
    const wide = useMediaQuery('(min-width: 768px)');
    useSEO({ title: `${t('nav.chat')} | DESCU`, noindex: true });

    if (!user) return <SignedOutPlaceholder hintKey="auth.signed_out_hint_chat" />;

    const open = id ? conversations.find(conv => conv.id === id) : undefined;
    const select = (conv: string) => navigate(`/chat/${conv}`);
    const waiting = (
        <div className="animate-pulse space-y-4 p-5" role="status" aria-label={t('common.loading')}>
            {[0, 1, 2, 3].map(i => <div key={i} className="flex gap-3.5"><div className="h-[60px] w-[60px] rounded-2xl bg-gray-100" /><div className="flex-1 space-y-2 pt-2"><div className="h-4 w-1/2 rounded-full bg-gray-100" /><div className="h-4 w-3/4 rounded-full bg-gray-100" /></div></div>)}
        </div>
    );
    const gone = <EmptyState className="px-5" title={c('No encuentro esta conversación.', "I can't find this conversation.", '找不到这个对话。')} action={<Button onClick={() => navigate('/chat', { replace: true })}>{c('Ver mis tratos', 'See my deals', '查看我的交易')}</Button>} />;

    if (!wide) {
        if (open) return <ChatWindow key={open.id} conversation={open} currentUser={user} onBack={goBack} />;
        if (loading) return waiting;
        // The shared top bar is hidden on thread addresses, so the notch needs its own room here.
        return id ? <div className="pt-safe">{gone}</div> : <ChatList conversations={conversations} currentUser={user} onSelectConversation={select} />;
    }
    return (
        <div className="mx-auto flex h-[calc(100dvh-4rem)] min-h-[480px] w-full max-w-6xl border-x border-gray-200">
            <aside className="modern-scrollbar w-[360px] flex-shrink-0 overflow-y-auto border-r border-gray-200 lg:w-[400px]">
                {loading ? waiting : <ChatList conversations={conversations} currentUser={user} onSelectConversation={select} selectedId={open?.id} compact />}
            </aside>
            <section className="flex min-w-0 flex-1 flex-col">
                {open ? <ChatWindow key={open.id} conversation={open} currentUser={user} onBack={goBack} hideBack />
                    : id && !loading ? gone
                    : conversations.length > 0 ? <p className="m-auto text-[15px] text-gray-500">{c('Elige una conversación.', 'Choose a conversation.', '选择一个对话。')}</p> : null}
            </section>
        </div>
    );
};
