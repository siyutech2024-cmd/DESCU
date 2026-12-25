import React from 'react';
import { Check, ChevronDown, Minus } from 'lucide-react';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { Button, CountBadge } from '@/components/ui/primitives';
import { bestOffer, type ChatRow, type RowChat } from '../chatRows';
import { chatTag, isUnanswered, previewText, shortTime, whyEnded, type ChatTag } from '../chatWords';
import { useWords } from '../useWords';
import { SwipeRow, type SwipeAction } from './SwipeRow';

const Picture: React.FC<{ src: string; className: string }> = ({ src, className }) => (
    <img src={src ? getOptimizedImageUrl(src, 'thumbnail') : undefined} alt="" loading="lazy" className={`bg-gray-100 object-cover ${className}`} />
);
const Tag: React.FC<{ tag: ChatTag | null }> = ({ tag }) => tag && (
    <span className={`flex-shrink-0 truncate rounded-full px-2 text-xs font-bold leading-5 ${tag.hot ? 'bg-blush text-brand-800' : 'bg-gray-200 text-gray-700'}`}>{tag.text}</span>
);
export type Picked = 'all' | 'some' | 'none';
const Tick: React.FC<{ picked: Picked; label: string; onClick: () => void }> = ({ picked, label, onClick }) => (
    <button type="button" role="checkbox" aria-checked={picked === 'some' ? 'mixed' : picked === 'all'} aria-label={label} onClick={onClick} className="-ml-2.5 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
        <span className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${picked === 'none' ? 'border-gray-400 bg-white' : 'border-gray-900 bg-gray-900 text-white'}`}>
            {picked === 'all' ? <Check size={14} strokeWidth={3.5} aria-hidden="true" /> : picked === 'some' ? <Minus size={14} strokeWidth={3.5} aria-hidden="true" /> : null}
        </span>
    </button>
);
const ROW = 'flex min-w-0 flex-1 items-center text-left transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-brand-200';

export interface RowHandlers {
    /** Which chats are chosen; null while nobody is choosing. */
    picked: Set<string> | null;
    onPick: (ids: string[], on: boolean) => void;
    onOpen: (chatId: string) => void;
    /** What sliding a row aside offers. */
    actions: (chats: RowChat[]) => SwipeAction[];
    swiped: string | null;
    onSwiped: (id: string | null) => void;
    selectedId?: string;
}
const pickedOf = (picked: Set<string> | null, ids: string[]): Picked => {
    const n = ids.filter(id => picked?.has(id)).length;
    return n === 0 ? 'none' : n === ids.length ? 'all' : 'some';
};
const useSwipe = (id: string, chats: RowChat[], h: RowHandlers) => ({ open: h.swiped === id, onOpen: (on: boolean) => h.onSwiped(on ? id : h.swiped === id ? null : h.swiped), actions: h.actions(chats), disabled: !!h.picked });

/** One person inside a thing I sell, or one thing of a seller I write to. */
const Kid: React.FC<{ one: RowChat; sell: boolean; userId: string } & RowHandlers> = ({ one, sell, userId, ...h }) => {
    const words = useWords();
    const { chat } = one, last = chat.lastMessage, unread = chat.unreadCount ?? 0, id = chat.id;
    const name = sell ? chat.otherUser.name : chat.productTitle || words.t('chat.unknown_product');
    const picked = pickedOf(h.picked, [id]);
    return (
        <li className="border-b border-gray-200">
            <SwipeRow {...useSwipe(`k:${id}`, [one], h)} className="[&>div:last-child]:bg-gray-50">
                <div className="flex items-center">
                    {h.picked && <Tick picked={picked} label={name} onClick={() => h.onPick([id], picked !== 'all')} />}
                    <button type="button" aria-current={h.selectedId === id ? 'true' : undefined} onClick={() => (h.picked ? h.onPick([id], picked !== 'all') : h.onOpen(id))} className={`${ROW} min-h-16 gap-3 py-2 ${h.selectedId === id ? 'bg-gray-200' : ''}`}>
                        {sell ? <img src={chat.otherUser.avatar} alt="" className="h-10 w-10 flex-shrink-0 rounded-full bg-gray-200 object-cover" /> : <Picture src={chat.productImage} className="h-10 w-10 flex-shrink-0 rounded-xl" />}
                        <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                                <span className="min-w-[3rem] truncate text-[15px] font-bold leading-5">{name}</span>
                                <Tag tag={chatTag(one, userId, words)} />
                            </span>
                            <span className={`block truncate text-sm leading-[19px] ${unread > 0 ? 'font-semibold text-gray-900' : 'text-gray-600'}`}>
                                {last?.senderId === userId && `${words.t('chat.you')}: `}{last ? previewText(last, sell ? 'seller' : 'buyer', words, chat.product?.currency) : words.t('chat.no_msgs')}
                            </span>
                        </span>
                        <span className="flex flex-shrink-0 flex-col items-end gap-1 self-start pt-0.5 text-[13px] leading-5 text-gray-500">
                            {shortTime(chat.lastMessageTime, words.locale)}
                            <CountBadge n={unread} />
                        </span>
                    </button>
                </div>
            </SwipeRow>
        </li>
    );
};

/** A thing I sell with everybody who asks about it, or a seller with everything I asked them about. */
export const ChatRowView: React.FC<{
    row: ChatRow;
    userId: string;
    unfolded: boolean;
    onFold: () => void;
    onAnswer: () => void;
    onSold: () => void;
} & RowHandlers> = ({ row, userId, unfolded, onFold, onAnswer, onSold, ...h }) => {
    const words = useWords();
    const { c, t, money } = words;
    const first = row.chats[0], chat = first.chat, last = chat.lastMessage, n = row.chats.length, folds = n > 1;
    const ids = row.chats.map(one => one.chat.id), picked = pickedOf(h.picked, ids);
    const title = row.sell ? chat.productTitle || t('chat.unknown_product') : chat.otherUser.name;
    const offer = row.sell ? bestOffer(row) : null;
    const tag = chatTag(first, userId, words);
    const selected = !unfolded && ids.includes(h.selectedId ?? '');
    const waiting = row.chats.filter(one => isUnanswered(one.chat, userId)).length;
    const paused = row.sell && chat.product?.status === 'paused';

    const meta = row.sell
        ? folds ? `${c(`${n} personas preguntan`, `${n} people are asking`, `${n} 人在问`)}${offer ? c(`, ofrecen hasta ${money(offer, chat.product?.currency)}`, `, best offer ${money(offer, chat.product?.currency)}`, `，最高出价 ${money(offer, chat.product?.currency)}`) : ''}` : chat.otherUser.name
        : folds ? c(`Le preguntaste por ${n} cosas`, `You asked about ${n} things`, `你在看他的 ${n} 件商品`) : chat.productTitle || t('chat.unknown_product');

    return (
        <li className="border-b border-gray-200">
            <SwipeRow {...useSwipe(row.id, row.chats, h)}>
                <div className="flex items-center">
                    {h.picked && <Tick picked={picked} label={title} onClick={() => h.onPick(ids, picked !== 'all')} />}
                    <button
                        type="button"
                        aria-expanded={folds && !h.picked ? unfolded : undefined}
                        aria-current={selected ? 'true' : undefined}
                        onClick={() => (h.picked ? h.onPick(ids, picked !== 'all') : folds ? onFold() : h.onOpen(chat.id))}
                        className={`${ROW} gap-3.5 py-3.5 ${selected ? 'bg-gray-100' : 'md:hover:bg-gray-50'}`}
                    >
                        <span className="relative h-[60px] w-[60px] flex-shrink-0">
                            {!row.sell && folds
                                ? <span className="grid h-full w-full grid-cols-2 gap-[3px]">{row.chats.slice(0, 4).map(one => <Picture key={one.chat.id} src={one.chat.productImage} className="h-full max-h-[28px] w-full rounded-lg" />)}</span>
                                : <Picture src={chat.productImage} className={`h-full w-full rounded-2xl ${paused ? 'opacity-60' : ''}`} />}
                            <span aria-hidden="true" className="absolute -bottom-1 -right-1.5 flex">
                                {(row.sell ? row.chats.slice(0, 2) : [first]).map(one => <img key={one.chat.id} src={one.chat.otherUser.avatar} alt="" className="h-6 w-6 max-w-none rounded-full bg-gray-100 object-cover ring-2 ring-white [&+img]:-ml-2" />)}
                            </span>
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="flex items-baseline gap-2">
                                <span className="min-w-0 flex-1 truncate text-[15px] font-bold leading-5">{title}</span>
                                <span className="flex-shrink-0 text-[13px] text-gray-500">{shortTime(row.at, words.locale)}</span>
                            </span>
                            <span className="flex items-center gap-1.5">
                                <span className="min-w-0 truncate text-[13px] leading-[18px] text-gray-600">{meta}{paused && ` · ${c('en pausa', 'paused', '已暂停')}`}</span>
                                <Tag tag={tag} />
                            </span>
                            <span className="flex items-center gap-2">
                                <span className={`min-w-0 flex-1 truncate text-sm leading-5 ${row.unread > 0 ? 'font-bold text-gray-900' : 'text-gray-600'}`}>
                                    {last?.senderId === userId ? `${t('chat.you')}: ` : folds && row.sell && last?.senderId !== 'system' ? `${chat.otherUser.name.split(' ')[0]}: ` : ''}
                                    {last ? previewText(last, row.sell ? 'seller' : 'buyer', words, chat.product?.currency) : t('chat.no_msgs')}
                                </span>
                                <CountBadge n={row.unread} className="flex-shrink-0" />
                                {folds && !h.picked && <ChevronDown size={18} aria-hidden="true" className={`flex-shrink-0 text-gray-500 transition-transform motion-reduce:transition-none ${unfolded ? 'rotate-180' : ''}`} />}
                            </span>
                        </span>
                    </button>
                    {folds && h.picked && (
                        <button type="button" aria-expanded={unfolded} aria-label={unfolded ? c('Cerrar', 'Fold', '收起') : c('Ver uno por uno', 'See each one', '逐个查看')} onClick={onFold} className="-mr-2.5 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-gray-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                            <ChevronDown size={18} aria-hidden="true" className={unfolded ? 'rotate-180' : ''} />
                        </button>
                    )}
                </div>
            </SwipeRow>
            {folds && unfolded && (
                <div className="mb-3.5 rounded-[20px] bg-gray-50 px-3.5 pb-3.5 pt-1">
                    <ul>{row.chats.map(one => <Kid key={one.chat.id} one={one} sell={row.sell} userId={userId} {...h} />)}</ul>
                    {row.sell && !h.picked && (
                        <div className="flex flex-wrap gap-2 pt-3.5">
                            {waiting > 1 && <Button size="sm" className="flex-[1.3_0_auto]" onClick={onAnswer}>{c(`Contestar a ${waiting}`, `Answer ${waiting}`, `回复等着的 ${waiting} 人`)}</Button>}
                            <Button size="sm" variant="secondary" className="flex-[1_0_auto]" onClick={onSold}>{c('Ya se vendió', 'It is sold', '已经卖掉了')}</Button>
                        </div>
                    )}
                </div>
            )}
        </li>
    );
};

/** A chat that is over or hidden, with the reason. */
export const EndedRow: React.FC<{ one: RowChat; userId: string } & RowHandlers> = ({ one, userId, ...h }) => {
    const words = useWords();
    const { chat } = one, sell = chat.sellerId === userId, last = chat.lastMessage, id = chat.id;
    const thing = chat.productTitle || words.t('chat.unknown_product'), picked = pickedOf(h.picked, [id]), selected = h.selectedId === id;
    return (
        <li className="border-b border-gray-200">
            <SwipeRow {...useSwipe(`e:${id}`, [one], h)}>
                <div className="flex items-center">
                    {h.picked && <Tick picked={picked} label={`${chat.otherUser.name}, ${thing}`} onClick={() => h.onPick([id], picked !== 'all')} />}
                    <button type="button" aria-current={selected ? 'true' : undefined} onClick={() => (h.picked ? h.onPick([id], picked !== 'all') : h.onOpen(id))} className={`${ROW} gap-3.5 py-3.5 ${selected ? 'bg-gray-100' : 'md:hover:bg-gray-50'}`}>
                        <span className="relative h-[60px] w-[60px] flex-shrink-0">
                            <Picture src={chat.productImage} className="h-full w-full rounded-2xl opacity-70" />
                            <img src={chat.otherUser.avatar} alt="" className="absolute -bottom-1 -right-1.5 h-6 w-6 rounded-full bg-gray-100 object-cover ring-2 ring-white" />
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="flex items-baseline gap-2">
                                <span className="min-w-0 flex-1 truncate text-[15px] font-bold leading-5">{sell ? thing : chat.otherUser.name}</span>
                                <span className="flex-shrink-0 text-[13px] text-gray-500">{shortTime(chat.lastMessageTime, words.locale)}</span>
                            </span>
                            <span className="block truncate text-[13px] leading-[18px] text-gray-600">{whyEnded(one.ended!, words)} · {sell ? chat.otherUser.name : thing}</span>
                            <span className="block truncate text-sm leading-5 text-gray-600">{last ? `${last.senderId === userId ? `${words.t('chat.you')}: ` : ''}${previewText(last, sell ? 'seller' : 'buyer', words, chat.product?.currency)}` : words.t('chat.no_msgs')}</span>
                        </span>
                    </button>
                </div>
            </SwipeRow>
        </li>
    );
};
