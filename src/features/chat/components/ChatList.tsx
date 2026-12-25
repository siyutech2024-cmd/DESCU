import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronRight } from 'lucide-react';
import type { User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { notify } from '@/lib/toast';
import { useOrders } from '@/features/orders';
import { Button, CountBadge, EmptyState, IconButton, Segmented, buttonClass } from '@/components/ui/primitives';
import { ConfirmSheet } from '@/components/ui/Sheet';
import type { useConversations } from '../useConversations';
import { chatRows, type ChatRow, type RowChat, type Side } from '../chatRows';
import { ChatRowView, type RowHandlers } from './ChatRowView';
import { AnswerManySheet, SoldSheet } from './AnswerSheets';
import type { SwipeAction } from './SwipeRow';

interface ChatListProps {
    chat: ReturnType<typeof useConversations>;
    currentUser: User;
    onSelectConversation: (id: string) => void;
    /** Highlighted row (desktop two-pane layout). */
    selectedId?: string;
    /** Narrow sidebar rendering (desktop two-pane layout). */
    compact?: boolean;
}

/** How the list was left: a phone shows one chat at a time and comes back to it. */
const left = { open: new Set<string>(), side: 'all' as Side };
export const ENDED_VIEW = 'cerrados';

/** What I sell is one row for each thing, what I buy one row for each seller; whoever waits for an answer comes first. */
export const ChatList: React.FC<ChatListProps> = ({ chat, currentUser, onSelectConversation, selectedId, compact = false }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const { orders, actionRequiredCount } = useOrders();
    const [params, setParams] = useSearchParams();
    const asked = params.get('ver') === ENDED_VIEW;
    const userId = currentUser.id;
    const { live, ended } = useMemo(() => chatRows(chat.conversations, orders, userId), [chat.conversations, orders, userId]);
    /** Nothing is going on: what is over stands there at once, instead of an empty page. */
    const showsEnded = asked || live.length === 0;
    const over = useMemo(() => ended.flatMap(row => row.chats), [ended]);

    const [side, setSideNow] = useState<Side>(left.side);
    const setSide = (s: Side) => { left.side = s; setSideNow(s); };
    const [open, setOpenNow] = useState(left.open);
    const fold = (id: string) => { const next = new Set(open); if (!next.delete(id)) next.add(id); left.open = next; setOpenNow(next); };
    const [picked, setPicked] = useState<Set<string> | null>(null);
    const [swiped, setSwiped] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<string[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [sheet, setSheet] = useState<{ kind: 'answer' | 'sold'; row: ChatRow } | null>(null);
    const [older, setOlder] = useState(false);

    const waiting = live.reduce((n, r) => n + r.waits, 0);
    const rows = live.filter(r => side === 'all' || r.sell === (side === 'sell'));
    const hiddenIds = useMemo(() => new Set(over.filter(one => one.chat.hidden).map(one => one.chat.id)), [over]);

    const see = (view: 'live' | 'ended') => {
        setPicked(null); setSwiped(null);
        setParams(view === 'ended' ? { ver: ENDED_VIEW } : {}, { replace: view === 'live' });
        if (!compact) window.scrollTo({ top: 0 });
    };
    const hide = (ids: string[], hidden = true) => {
        setPicked(null);
        chat.hide(ids, hidden).catch(err => notify.fromError(err, t('toast.action_failed')));
        const n = ids.length;
        if (hidden) notify.undo(n === 1 ? c('Oculto. Vuelve solo si te escriben.', 'Hidden. It comes back when they write.', '已隐藏，对方再发消息会自己回来。') : c(`${n} chats ocultos. Vuelven solos si te escriben.`, `${n} chats hidden. They come back when somebody writes.`, `已隐藏 ${n} 个，有新消息会自己回来。`), c('Deshacer', 'Undo', '撤销'), () => hide(ids, false));
    };
    const remove = async () => {
        if (!deleting) return;
        setBusy(true);
        try {
            await chat.remove(deleting);
            notify.success(deleting.length === 1 ? c('Chat borrado de tu lado', 'Chat deleted on your side', '已从你这边删除') : c(`${deleting.length} chats borrados de tu lado`, `${deleting.length} chats deleted on your side`, `已从你这边删除 ${deleting.length} 个对话`));
            setDeleting(null);
            setPicked(null);
        } catch (err) {
            notify.fromError(err, t('toast.action_failed'));
        } finally {
            setBusy(false);
        }
    };
    const actions = (chats: RowChat[]): SwipeAction[] => {
        const ids = chats.map(one => one.chat.id), out = ids.filter(id => hiddenIds.has(id));
        return [
            ...(showsEnded ? (out.length > 0 ? [{ label: c('Mostrar', 'Show', '恢复'), onClick: () => hide(out, false) }] : []) : [{ label: c('Ocultar', 'Hide', '隐藏'), onClick: () => hide(ids) }]),
            { label: c('Borrar', 'Delete', '删除'), danger: true, onClick: () => setDeleting(ids) },
        ];
    };
    const handlers: RowHandlers = {
        picked, selectedId, actions, swiped, onSwiped: setSwiped, onOpen: onSelectConversation,
        onPick: (ids, on) => setPicked(p => { const next = new Set(p); for (const id of ids) { if (on) next.add(id); else next.delete(id); } return next; }),
    };

    const ordersLink = <Link to="/orders" className={buttonClass('ghost', 'sm', '!px-3')}>{c('Pedidos', 'Orders', '订单')}<CountBadge n={actionRequiredCount} /></Link>;
    const frame = compact ? 'px-4 pb-4 pt-2' : 'mx-auto w-full max-w-3xl px-4 pb-10 pt-1 md:px-6';

    if (live.length === 0 && ended.length === 0) {
        return (
            <div className={compact ? 'p-5' : 'mx-auto w-full max-w-3xl px-4 pt-2 md:px-6'}>
                <div className="flex justify-end"><Link to="/orders" className={buttonClass('ghost', 'sm', '-mr-3 !px-3')}>{c('Pedidos', 'Orders', '订单')}<CountBadge n={actionRequiredCount} /><ArrowRight size={16} aria-hidden="true" /></Link></div>
                <EmptyState
                    className="!pt-4"
                    title={c('Todavía no hablas con nadie.', "You haven't talked to anybody yet.", '还没有聊天。')}
                    hint={c('Aquí verás tus preguntas, ofertas y tratos.', 'Your questions, offers and deals show up here.', '你的提问、出价和交易都会在这里。')}
                    action={<Link to="/" className={buttonClass('primary', 'md')}>{c('Buscar algo', 'Look for something', '去逛逛')}</Link>}
                />
            </div>
        );
    }

    const n = picked?.size ?? 0, pickedIds = [...(picked ?? [])], pickedHidden = pickedIds.filter(id => hiddenIds.has(id));
    const somethingToPick = showsEnded ? ended.length > 0 : live.length > 0;
    return (
        <div className={`${frame} ${picked ? (compact ? '' : '!pb-28') : ''}`}>
            <div className="flex h-12 items-center">
                {picked ? <span className="flex-1 text-[15px] font-semibold text-gray-700" role="status">{n === 1 ? c('1 chat elegido', '1 chat chosen', '已选 1 个对话') : c(`${n} chats elegidos`, `${n} chats chosen`, `已选 ${n} 个对话`)}</span>
                    : asked ? <><IconButton onClick={() => see('live')} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton><span className="flex-1" /></>
                    : <span className="flex-1" />}
                {!picked && !asked && ordersLink}
                {(picked || somethingToPick) && <Button variant="ghost" size="sm" className="-mr-3 !px-3 !text-brand-700" onClick={() => { setSwiped(null); setPicked(picked ? null : new Set()); }}>{picked ? t('chat.cancel') : c('Elegir', 'Select', '选择')}</Button>}
            </div>

            <h1 className={`font-semibold tracking-[-0.015em] ${compact ? 'text-xl leading-7' : 'text-[27px] leading-9'}`}>
                {asked ? c('Terminados y ocultos.', 'Finished and hidden.', '已结束和隐藏的。')
                    : live.length === 0 ? c('No hay tratos abiertos.', 'No open deals.', '没有进行中的聊天。')
                    : waiting === 0 ? c('Todo contestado.', 'All answered.', '都回复了。')
                    : waiting === 1 ? c('Un chat te espera.', 'One chat is waiting for you.', '有 1 个在等你。')
                    : c(`${waiting} chats te esperan.`, `${waiting} chats are waiting for you.`, `有 ${waiting} 个在等你。`)}
            </h1>
            {showsEnded && <p className="mt-2 text-sm leading-[21px] text-gray-600">{asked
                ? c('Aquí llega solo lo vendido, cancelado o con un mes sin mensajes. Si te escriben, vuelve a tu lista.', 'What is sold, cancelled or silent for a month comes here by itself. If somebody writes, it returns to your list.', '成交、取消、下架，或 30 天没人说话的，会自动到这里。对方再发消息，会回到你的列表。')
                : c('Esto es lo terminado y lo que ocultaste. Si te escriben, vuelve a estar abierto.', 'This is what is finished and what you hid. If somebody writes, it is open again.', '下面是已经结束和隐藏的，对方再发消息就会回到进行中。')}</p>}

            {showsEnded ? (
                <>
                    {ended.length === 0 && <p className="py-8 text-[15px] text-gray-600">{c('Todavía no hay nada aquí.', 'Nothing here yet.', '这里还没有内容。')}</p>}
                    <ul className="mt-3">
                        {ended.map(row => (
                            <ChatRowView key={row.id} row={row} userId={userId} unfolded={open.has(row.id)} onFold={() => fold(row.id)} onAnswer={() => undefined} onSold={() => undefined} {...handlers} />
                        ))}
                    </ul>
                    {chat.hasOlder && <Button block variant="secondary" className="mt-4" loading={older} onClick={async () => { setOlder(true); await chat.loadOlder().catch(err => notify.fromError(err, t('toast.load_failed'))); setOlder(false); }}>{c('Ver más antiguos', 'Show older ones', '查看更早的')}</Button>}
                </>
            ) : (
                <>
                    {live.length > 0 && (
                        <Segmented<Side>
                            className="mt-3.5"
                            label={c('Mi papel', 'My role', '我的身份')}
                            value={side}
                            onChange={setSide}
                            options={[{ value: 'all', label: c('Todo', 'All', '全部') }, { value: 'sell', label: c('Vendo', 'Selling', '我卖的') }, { value: 'buy', label: c('Compro', 'Buying', '我买的') }]}
                        />
                    )}
                    {live.length > 0 && rows.length === 0 && <p className="py-8 text-[15px] text-gray-600">{side === 'buy' ? c('No estás comprando nada por ahora.', "You aren't buying anything right now.", '现在没有在买的。') : c('Nadie te ha escrito por tus anuncios.', 'Nobody has written about your listings yet.', '还没有人来问你的商品。')}</p>}
                    <ul className="mt-2">
                        {rows.map(row => (
                            <ChatRowView key={row.id} row={row} userId={userId} unfolded={open.has(row.id)} onFold={() => fold(row.id)} onAnswer={() => setSheet({ kind: 'answer', row })} onSold={() => setSheet({ kind: 'sold', row })} {...handlers} />
                        ))}
                    </ul>
                    {!picked && (ended.length > 0 || chat.hasOlder) && (
                        <button type="button" onClick={() => see('ended')} className="flex min-h-14 w-full items-center justify-between gap-3 text-left text-[15px] font-semibold text-gray-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                            {c('Terminados y ocultos', 'Finished and hidden', '已结束和隐藏的')}
                            <span className="flex items-center gap-1.5">{over.length}{chat.hasOlder && '+'}<ChevronRight size={18} aria-hidden="true" /></span>
                        </button>
                    )}
                </>
            )}

            {picked && (
                <div className={`flex gap-2.5 border-t border-gray-200 bg-white pt-3 ${compact ? 'sticky bottom-0 -mx-4 px-4 pb-3' : 'fixed inset-x-0 bottom-0 z-sticky px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]'}`}>
                    {showsEnded
                        ? <Button variant="secondary" size="lg" className="flex-1" disabled={pickedHidden.length === 0} onClick={() => hide(pickedHidden, false)}>{c('Mostrar otra vez', 'Show again', '恢复显示')}</Button>
                        : <Button variant="secondary" size="lg" className="flex-1" disabled={n === 0} onClick={() => hide(pickedIds)}>{c('Ocultar', 'Hide', '隐藏')}</Button>}
                    <Button variant="danger" size="lg" className="flex-1" disabled={n === 0} onClick={() => setDeleting(pickedIds)}>{c('Borrar', 'Delete', '删除')}</Button>
                </div>
            )}

            <ConfirmSheet
                open={!!deleting}
                onClose={() => setDeleting(null)}
                onConfirm={remove}
                busy={busy}
                destructive
                title={deleting?.length === 1 ? c('¿Borrar este chat?', 'Delete this chat?', '删除这个对话？') : c(`¿Borrar ${deleting?.length ?? 0} chats?`, `Delete ${deleting?.length ?? 0} chats?`, `删除 ${deleting?.length ?? 0} 个对话？`)}
                description={c('Solo se borra de tu lado; la otra persona conserva el suyo. Tus pedidos siguen en Pedidos.', 'It is deleted on your side only; the other person keeps theirs. Your orders stay under Orders.', '只从你这边删除，对方那边还在。没完成的订单不受影响，在“订单”里。')}
                confirmLabel={t('chat.delete')}
                cancelLabel={t('chat.cancel')}
            />
            {sheet?.kind === 'answer' && <AnswerManySheet chats={sheet.row.chats} userId={userId} onSend={chat.sendMany} onClose={() => setSheet(null)} />}
            {sheet?.kind === 'sold' && <SoldSheet productId={sheet.row.chats[0].chat.productId} title={sheet.row.chats[0].chat.productTitle || t('chat.unknown_product')} chats={sheet.row.chats} userId={userId} onSend={chat.sendMany} onClose={() => setSheet(null)} />}
        </div>
    );
};
