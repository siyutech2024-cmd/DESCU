import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import type { Conversation, ConversationLastMessage, User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage, useLocale } from '@/i18n';
import { requiresAction, useOrders } from '@/features/orders';
import { orderStatusLabel } from '@/features/orders/orderStatusLabel';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { Button, CountBadge, EmptyState, Segmented, buttonClass } from '@/components/ui/primitives';
import { useHiddenChats } from '../useHiddenChats';

interface ChatListProps {
    conversations: Conversation[];
    currentUser: User;
    onSelectConversation: (id: string) => void;
    /** Highlighted row (desktop two-pane layout). */
    selectedId?: string;
    /** Narrow sidebar rendering (desktop two-pane layout). */
    compact?: boolean;
}

const OVER = new Set(['completed', 'completed_pending_payout', 'cancelled', 'refunded']);

/** Preview of the last message (rich message types get a short placeholder). */
const previewText = (msg: ConversationLastMessage, t: (key: string) => string): string => {
    switch (msg.messageType) {
        case 'image':
        case 'images': return t('chat.preview.image');
        case 'location': return t('chat.preview.location');
        case 'price_negotiation':
        case 'price_negotiation_response': return t('chat.preview.offer');
        case 'order_status': return t('chat.preview.order_update');
        case 'meetup_time':
        case 'meetup': return t('chat.preview.meetup');
        default: return msg.text || t('chat.no_msgs');
    }
};

/** "14:05" today, "lun" this week, "4 sep" otherwise. */
const shortTime = (ms: number, locale: string): string => {
    if (!ms) return '';
    const d = new Date(ms), now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    if (now.getTime() - ms < 6 * 86_400_000) return d.toLocaleDateString(locale, { weekday: 'short' });
    return d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
};

/** Every deal as one row; whoever waits for an answer comes first. */
export const ChatList: React.FC<ChatListProps> = ({ conversations, currentUser, onSelectConversation, selectedId, compact = false }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const locale = useLocale();
    const { orders, actionRequiredCount } = useOrders();
    const { hidden, showAll } = useHiddenChats();
    const [role, setRole] = useState<'all' | 'buyer' | 'seller'>('all');

    const todo = useMemo(() => new Set(orders.filter(o => requiresAction(o, currentUser.id)).map(o => o.id)), [orders, currentUser.id]);
    const waits = (conv: Conversation) => (conv.unreadCount ?? 0) > 0 || todo.has(conv.orderId ?? '');
    const list = conversations
        .filter(conv => !hidden.has(conv.id) && (role === 'all' || (role === 'buyer' ? conv.buyerId : conv.sellerId) === currentUser.id))
        .sort((a, b) => Number(waits(b)) - Number(waits(a)) || (b.lastMessageTime || 0) - (a.lastMessageTime || 0));
    const waiting = conversations.filter(conv => !hidden.has(conv.id) && waits(conv)).length;
    // Hidden on this device and still there (a deleted chat stays in the device's list).
    const hiddenHere = conversations.filter(conv => hidden.has(conv.id)).length;
    const ordersLink = (
        <Link to="/orders" className={buttonClass('ghost', 'sm', '-mr-3 !px-3')}>
            {c('Pedidos', 'Orders', '订单')}<CountBadge n={actionRequiredCount} /><ArrowRight size={16} aria-hidden="true" />
        </Link>
    );

    if (conversations.length === 0) {
        return (
            <div className={compact ? 'p-5' : 'mx-auto w-full max-w-3xl px-4 pt-2 md:px-6'}>
                <div className="flex justify-end">{ordersLink}</div>
                <EmptyState
                    className="!pt-4"
                    title={c('Todavía no hablas con nadie.', "You haven't talked to anybody yet.", '还没有聊天。')}
                    hint={c('Aquí verás tus preguntas, ofertas y tratos.', 'Your questions, offers and deals show up here.', '你的提问、出价和交易都会在这里。')}
                    action={<Link to="/" className={buttonClass('primary', 'md')}>{c('Buscar algo', 'Look for something', '去逛逛')}</Link>}
                />
            </div>
        );
    }

    return (
        <div className={compact ? 'px-4 py-4' : 'mx-auto w-full max-w-3xl px-4 pb-10 pt-2 md:px-6'}>
            <div className="flex items-start justify-between gap-2">
                <h1 className={`pt-1.5 font-semibold tracking-[-0.015em] ${compact ? 'text-xl leading-7' : 'text-[27px] leading-9'}`}>
                    {hiddenHere === conversations.length ? c('Chats', 'Chats', '聊天')
                        : waiting === 0 ? c('Todo contestado.', 'All answered.', '都回复了。')
                        : waiting === 1 ? c('Un trato espera tu respuesta.', 'One deal is waiting for you.', '有 1 个在等你回复。')
                        : c(`${waiting} tratos esperan tu respuesta.`, `${waiting} deals are waiting for you.`, `有 ${waiting} 个在等你回复。`)}
                </h1>
                <span className="flex-shrink-0">{ordersLink}</span>
            </div>
            <Segmented
                className="mt-4"
                label={c('Mi papel', 'My role', '我的身份')}
                value={role}
                onChange={setRole}
                options={[{ value: 'all', label: c('Todo', 'All', '全部') }, { value: 'buyer', label: c('Compro', 'Buying', '我买的') }, { value: 'seller', label: c('Vendo', 'Selling', '我卖的') }]}
            />
            {list.length === 0 && <p className="py-8 text-[15px] text-gray-600">{role === 'buyer' ? c('No estás comprando nada por ahora.', "You aren't buying anything right now.", '现在没有在买的。') : role === 'seller' ? c('Nadie te ha escrito por tus anuncios.', 'Nobody has written about your listings yet.', '还没有人来问你的商品。') : c('Aquí no hay chats.', 'No chats here.', '这里没有聊天。')}</p>}
            <ul className="mt-3">
                {list.map(conv => {
                    const last = conv.lastMessage;
                    const unread = conv.unreadCount ?? 0;
                    const state = conv.orderStatus && !OVER.has(conv.orderStatus) ? orderStatusLabel(conv.orderStatus, t, { paymentMethod: orders.find(o => o.id === conv.orderId)?.payment_method }) : conv.orderStatus && ['completed', 'completed_pending_payout'].includes(conv.orderStatus) ? c('Trato cerrado', 'Deal closed', '已成交') : '';
                    const selected = conv.id === selectedId;
                    return (
                        <li key={conv.id} className="border-b border-gray-200">
                            <button
                                type="button"
                                aria-current={selected ? 'true' : undefined}
                                onClick={() => onSelectConversation(conv.id)}
                                className={`flex w-full items-center gap-3.5 py-3.5 text-left transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${compact ? '-mx-2 !w-[calc(100%+1rem)] rounded-2xl px-2' : ''} ${selected ? 'bg-gray-100' : 'hover:bg-gray-50'}`}
                            >
                                <span className="relative flex-shrink-0">
                                    <img src={conv.productImage ? getOptimizedImageUrl(conv.productImage, 'thumbnail') : undefined} alt="" className="h-[60px] w-[60px] rounded-2xl bg-gray-100 object-cover" />
                                    <img src={conv.otherUser.avatar} alt="" className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full bg-gray-100 object-cover ring-2 ring-white" />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="flex items-baseline justify-between gap-2">
                                        <span className={`truncate text-[15px] ${unread > 0 ? 'font-bold' : 'font-semibold'}`}>{conv.otherUser.name}</span>
                                        <span className="flex-shrink-0 text-[13px] text-gray-500">{shortTime(last?.createdAt || conv.lastMessageTime, locale)}</span>
                                    </span>
                                    <span className="block truncate text-[13px] text-gray-500">{conv.productTitle || t('chat.unknown_product')}</span>
                                    <span className="mt-0.5 flex items-center justify-between gap-2">
                                        <span className={`truncate text-sm ${unread > 0 ? 'font-semibold text-gray-900' : 'text-gray-600'}`}>
                                            {todo.has(conv.orderId ?? '') ? <span className="font-bold text-brand-700">{c('Te toca', 'Your turn', '轮到你了')} · </span> : state ? <span className="font-semibold text-gray-900">{state} · </span> : null}
                                            {last?.senderId === currentUser.id && `${t('chat.you')}: `}
                                            {last ? previewText(last, t) : t('chat.no_msgs')}
                                        </span>
                                        <CountBadge n={unread} className="flex-shrink-0" />
                                    </span>
                                </span>
                            </button>
                        </li>
                    );
                })}
            </ul>
            {hiddenHere > 0 && <Button variant="ghost" size="sm" className="mt-3 !px-0" onClick={showAll}>{hiddenHere === 1 ? c('Mostrar el chat oculto', 'Show the hidden chat', '显示隐藏的聊天') : c(`Mostrar ${hiddenHere} chats ocultos`, `Show ${hiddenHere} hidden chats`, `显示隐藏的 ${hiddenHere} 个聊天`)}</Button>}
        </div>
    );
};
