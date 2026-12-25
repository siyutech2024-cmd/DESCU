import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Conversation, Product } from '@/types';
import { useLanguage } from '@/i18n';
import { supabase } from '@/services/supabase';
import {
    createOrGetConversation,
    deleteConversations,
    getConversation,
    hideConversations,
    listConversations,
    sendMessage as sendMessageApi,
    sendToMany,
    subscribeToConversations,
} from '@/services/chatService';
import { hasFailed, isSettled, persistent, queryKeys } from '@/lib/queryClient';
import { ApiError } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { about } from '@/lib/events';
import { useAuth } from '@/features/auth';
import { localTitle } from '@/lib/localTitle';
import { mapApiConversation, type ApiConversation } from './conversationMapper';

/** Chats that were hidden on this device only, before that was kept with the account. */
const OLD_HIDDEN = 'descu_hidden_chats';
const takeOldHidden = (): string[] => {
    try {
        const ids: unknown = JSON.parse(localStorage.getItem(OLD_HIDDEN) ?? '[]');
        return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [];
    } catch {
        return [];
    }
};

/**
 * The signed-in user's conversations, kept fresh through two realtime channels:
 *  - `conversations` table changes involving the user
 *  - new `messages` rows in any of the user's conversations
 */
export const useConversations = () => {
    const { user, openLoginModal } = useAuth();
    const { t, language } = useLanguage();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const userId = user?.id ?? '';
    const queryKey = useMemo(() => queryKeys.conversations(userId), [userId]);
    /** Where the chats older than the first page begin. */
    const [more, setMore] = useState<string | null>(null);
    const [older, setOlder] = useState<{ of: string; list: Conversation[]; next: string | null } | null>(null);

    const query = useQuery({
        queryKey,
        enabled: !!userId,
        queryFn: async () => {
            const { conversations: rows, next } = await listConversations();
            setMore(next);
            return (rows as ApiConversation[]).map(row => mapApiConversation(row, userId, language));
        },
        ...persistent,
        // Phones come back after hours: what they show then should be true.
        refetchOnWindowFocus: true,
    });

    // Names of things follow the language of the page.
    const shownIn = useRef(language);
    useEffect(() => {
        if (shownIn.current === language) return;
        shownIn.current = language;
        queryClient.invalidateQueries({ queryKey });
    }, [language, queryClient, queryKey]);

    const invalidate = useCallback(() => {
        queryClient.invalidateQueries({ queryKey });
    }, [queryClient, queryKey]);

    // Realtime: conversation rows
    useEffect(() => {
        if (!userId) return;
        return subscribeToConversations(userId, invalidate);
    }, [userId, invalidate]);

    const conversations = useMemo<Conversation[]>(() => {
        const first = userId ? query.data ?? [] : [];
        if (!older || older.of !== userId) return first;
        const known = new Set(first.map(c => c.id));
        return [...first, ...older.list.filter(c => !known.has(c.id))];
    }, [query.data, userId, older]);
    const next = older && older.of === userId ? older.next : more;
    const loadOlder = useCallback(async () => {
        if (!next) return;
        const page = await listConversations(next);
        const list = (page.conversations as ApiConversation[]).map(row => mapApiConversation(row, userId, language));
        setOlder(o => ({ of: userId, list: [...(o && o.of === userId ? o.list : []), ...list], next: page.next }));
    }, [next, userId, language]);

    /** Changes the chats on screen at once; what the server says comes after. */
    const patch = useCallback((change: (list: Conversation[]) => Conversation[]) => {
        queryClient.setQueryData<Conversation[]>(queryKey, list => list && change(list));
        setOlder(o => o && { ...o, list: change(o.list) });
    }, [queryClient, queryKey]);
    const hide = useCallback(async (ids: string[], hidden: boolean) => {
        const set = new Set(ids);
        patch(list => list.map(c => (set.has(c.id) ? { ...c, hidden } : c)));
        try { await hideConversations(ids, hidden); } finally { invalidate(); }
    }, [patch, invalidate]);
    const remove = useCallback(async (ids: string[]) => {
        await deleteConversations(ids);
        const gone = new Set(ids);
        patch(list => list.filter(c => !gone.has(c.id)));
        invalidate();
    }, [patch, invalidate]);
    /** Answers several people with the same words, each in their own chat. */
    const sendMany = useCallback(async (ids: string[], text: string) => {
        const { sent } = await sendToMany(ids, text);
        invalidate();
        return sent.length;
    }, [invalidate]);

    // What was hidden on this device before is hidden on all of them from now on.
    const loaded = !!query.data;
    useEffect(() => {
        if (!loaded) return;
        const ids = takeOldHidden(), mine = new Set((queryClient.getQueryData<Conversation[]>(queryKey) ?? []).map(c => c.id));
        const known = ids.filter(id => mine.has(id)).slice(0, 100);
        const forget = () => { try { localStorage.removeItem(OLD_HIDDEN); } catch { /* storage blocked */ } };
        if (known.length > 0) hide(known, true).then(forget).catch(() => undefined);
        else if (ids.length > 0) forget();
    }, [loaded, hide, queryClient, queryKey]);

    // Ids of the conversations we currently know about, readable from the realtime callback
    // without re-subscribing every time the list changes.
    const knownIdsRef = useRef<Set<string>>(new Set());
    useEffect(() => {
        knownIdsRef.current = new Set(conversations.map(c => c.id));
    }, [conversations]);

    // Realtime: new messages addressed to this user → refresh unread state.
    // The channel receives every `messages` INSERT, so we decide locally (no DB round-trip):
    //  - conversation id is one of ours → invalidate (badge / preview / ordering changed)
    //  - unknown id → invalidate at most once per conversation id, in case a brand-new
    //    conversation was just opened with us. If the refetch still doesn't include it, the id
    //    belongs to someone else and is ignored from then on.
    useEffect(() => {
        if (!userId) return;

        const checkedUnknownIds = new Set<string>();

        const channel = supabase
            .channel(`global-messages:${userId}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
                const msg = payload.new as { sender_id?: string; conversation_id?: string };
                if (!msg.conversation_id || msg.sender_id === userId) return;

                if (knownIdsRef.current.has(msg.conversation_id)) {
                    invalidate();
                    return;
                }

                if (checkedUnknownIds.has(msg.conversation_id)) return;
                checkedUnknownIds.add(msg.conversation_id);
                invalidate();
            })
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [userId, invalidate]);

    /** Open (or create) the chat with a product's seller. */
    const contactSeller = useCallback(
        async (product: Product, intent?: 'offer'|'ask', draft?: string) => {
            about(intent === 'offer' ? 'offer' : 'chat', 'usado', product.id, { value: product.price, extra: { signed: !!user } });
            if (!user) {
                openLoginModal();
                return;
            }

            const existing = conversations.find(c => c.otherUser.id === product.seller.id && c.productId === product.id);
            if (existing) {
                navigate(`/chat/${existing.id}`,{state:{intent,draft}});
                return;
            }

            try {
                const created = await createOrGetConversation(product.id, user.id, product.seller.id);
                const conversationId: string = created.id || created.conversation?.id;

                queryClient.setQueryData<Conversation[]>(queryKey, current => [
                    ...(current ?? []),
                    {
                        id: conversationId,
                        otherUser: product.seller,
                        buyerId: user.id,
                        sellerId: product.seller.id,
                        productId: product.id,
                        productTitle: localTitle(product, language),
                        productImage: product.images[0],
                        messages: [],
                        lastMessageTime: Date.now(),
                    },
                ]);
                navigate(`/chat/${conversationId}`,{state:{intent,draft}});
            } catch (error) {
                console.error('[chat] failed to open conversation:', error);
                notify.error(t('toast.chat_open_failed'));
            }
        },
        [user, conversations, navigate, openLoginModal, queryClient, queryKey, t, language]
    );

    const sendMessage = useCallback(
        async (conversationId: string, text: string) => {
            if (!user || !text.trim()) return;
            try {
                await sendMessageApi(conversationId, user.id, text);
                invalidate();
            } catch (error) {
                console.error('[chat] send failed:', error);
                notify.error(t(error instanceof ApiError && error.status === 403 ? 'chat.blocked_cannot_send' : 'toast.message_send_failed'));
            }
        },
        [user, invalidate, t]
    );

    return { conversations, isLoading: !!userId && query.isPending && !hasFailed(query), failed: hasFailed(query), isFetching: query.isFetching, contactSeller, sendMessage, sendMany, hide, remove, hasOlder: !!next, loadOlder, refresh: invalidate };
};

/**
 * The conversation an address points to. It comes from the list when it is there; otherwise the server is
 * asked for it by itself, so a notice, a new order or a brand-new chat opens without waiting for the list.
 * Only the server's own "no" makes it `missing`; a request that fails is `failed` and tried again.
 */
export const useConversation = (id: string | undefined, conversations: Conversation[]) => {
    const { user } = useAuth();
    const { language } = useLanguage();
    const userId = user?.id ?? '';
    const listed = id ? conversations.find(c => c.id === id) : undefined;
    const query = useQuery({
        queryKey: [...queryKeys.conversations(userId), id ?? '', language],
        enabled: !!userId && !!id && !listed,
        queryFn: async () => mapApiConversation((await getConversation(id!)) as ApiConversation, userId, language),
        ...persistent,
    });
    const missing = !listed && isSettled(query.error);
    return { conversation: listed ?? (missing ? undefined : query.data), missing, failed: !listed && !missing && hasFailed(query), isFetching: query.isFetching, retry: query.refetch };
};
