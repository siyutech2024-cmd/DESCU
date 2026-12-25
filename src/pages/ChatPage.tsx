import React from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type { User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { useConversation, type useConversations } from '@/features/chat';
import { ChatList } from '@/features/chat/components/ChatList';
import { ChatWindow } from '@/features/chat/components/ChatWindow';
import { LoadFailed } from '@/components/LoadFailed';
import { SignedOutPlaceholder } from '@/components/SignedOutPlaceholder';
import { Button, EmptyState, IconButton } from '@/components/ui/primitives';

interface ChatPageProps {
    chat: ReturnType<typeof useConversations>;
    user: User | null;
}

/** Phones: the list or a thread. Desktop: the list on the left, the thread on the right. */
export const ChatPage: React.FC<ChatPageProps> = ({ chat, user }) => {
    const { id } = useParams<{ id: string }>();
    const { conversations } = chat;
    const { conversation: open, missing, failed, isFetching, retry } = useConversation(id, conversations);
    const navigate = useNavigate();
    const { search } = useLocation();
    const c = useCopy();
    const { t } = useLanguage();
    const goBack = useBackNavigation('/chat');
    const wide = useMediaQuery('(min-width: 768px)');
    useSEO({ title: `${t('nav.chat')} | DESCU`, noindex: true });

    if (!user) return <SignedOutPlaceholder hintKey="auth.signed_out_hint_chat" />;

    // Side by side, the list stays as it is while another chat opens.
    const select = (conv: string) => navigate(`/chat/${conv}${wide ? search : ''}`);
    const waiting = (
        <div className="animate-pulse space-y-4 p-5" role="status" aria-label={t('common.loading')}>
            {[0, 1, 2, 3].map(i => <div key={i} className="flex gap-3.5"><div className="h-[60px] w-[60px] rounded-2xl bg-gray-100" /><div className="flex-1 space-y-2 pt-2"><div className="h-4 w-1/2 rounded-full bg-gray-100" /><div className="h-4 w-3/4 rounded-full bg-gray-100" /></div></div>)}
        </div>
    );
    const thread = (hideBack: boolean) => {
        if (open) return <ChatWindow key={open.id} conversation={open} chat={chat} currentUser={user} onBack={goBack} hideBack={hideBack} />;
        const state = missing ? (
            <EmptyState
                className="px-5 !pt-4"
                title={c('No encuentro esta conversación.', "I can't find this conversation.", '找不到这个对话。')}
                hint={c(`Quizá se borró, o es de otra cuenta. Ahora estás en ${user.email}.`, `It may have been deleted, or it belongs to another account. You are signed in as ${user.email}.`, `它可能已被删除，或者属于另一个账号。您现在登录的是 ${user.email}。`)}
                action={<Button onClick={() => navigate('/chat', { replace: true })}>{c('Ver mis tratos', 'See my deals', '查看我的交易')}</Button>}
            />
        ) : failed ? <LoadFailed className="px-5 !pt-4" title={c('No pude abrir esta conversación.', "I couldn't open this conversation.", '这个对话没加载出来。')} retry={retry} busy={isFetching} /> : waiting;
        // The shared top bar is hidden on thread addresses, so the notch and the way back need their own room here.
        return hideBack ? state : (
            <div className="pt-safe">
                <IconButton onClick={goBack} aria-label={t('detail.back')} className="ml-2 mt-1"><ArrowLeft size={22} /></IconButton>
                {state}
            </div>
        );
    };
    const list = (selectedId?: string) => chat.isLoading ? waiting
        : chat.failed ? <LoadFailed className="px-5" title={c('No pude cargar tus chats.', "I couldn't load your chats.", '聊天列表没加载出来。')} retry={chat.refresh} busy={chat.isFetching} />
        : <ChatList chat={chat} currentUser={user} onSelectConversation={select} selectedId={selectedId} compact={wide} />;

    if (!wide) return id ? thread(false) : list();
    return (
        <div className="mx-auto flex h-[calc(100dvh-4rem)] min-h-[480px] w-full max-w-6xl border-x border-gray-200">
            <aside className="modern-scrollbar w-[360px] flex-shrink-0 overflow-y-auto border-r border-gray-200 lg:w-[400px]">
                {list(open?.id)}
            </aside>
            <section className="flex min-w-0 flex-1 flex-col">
                {id ? thread(true)
                    : conversations.length > 0 ? <p className="m-auto text-[15px] text-gray-500">{c('Elige una conversación.', 'Choose a conversation.', '选择一个对话。')}</p> : null}
            </section>
        </div>
    );
};
