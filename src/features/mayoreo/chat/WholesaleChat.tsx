import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { MessageCircle, X } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useKeyboard } from '@/lib/useKeyboard';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { track } from '@/lib/track';
import { Sheet } from '@/components/ui/Sheet';
import { sheetOpened } from '@/components/ui/openSheets';
import { CountBadge, IconButton } from '@/components/ui/primitives';
import { chatLink, isChatLink } from './chatLink';
import { ChatPanel } from './ChatPanel';
import { keep, now } from './chatStore';
import { useWholesaleChat } from './useWholesaleChat';

const PRODUCT = /^\/mayoreo\/([A-Za-z]{1,3}-\d{1,9})$/;

/**
 * Customer service on every page of Mayoreo: a button in the corner, and the conversation behind it. Ordering by WhatsApp stays as it
 * is; an order that was sent is in the conversation by itself, so the team can answer here as well.
 *   ?chat=1        opens it (a notification leads here)
 *   ?chat=<link>   opens the conversation the team sent a link to, on any phone
 */
export const WholesaleChat: React.FC<{ /** The visitor's town, when the app knows it. */ town?: string }> = ({ town = '' }) => {
    const c = useCopy();
    const { pathname, search, hash, state } = useLocation();
    const navigate = useNavigate();
    const wide = useMediaQuery('(min-width: 768px)');
    const asked = new URLSearchParams(search).get('chat');
    const [open, setOpen] = useState(() => !!asked || !!chatLink());
    const chat = useWholesaleChat(open, town);
    const covered = useKeyboard(open && !wide);
    const about = PRODUCT.exec(pathname)?.[1].toUpperCase() ?? (state as { open?: string } | null)?.open ?? null;

    // The address says it once: going back, or sending the page to somebody, must not open the conversation again.
    useEffect(() => {
        if (!asked) return;
        setOpen(true);
        if (isChatLink(asked)) chat.follow(asked);
        const rest = new URLSearchParams(search);
        rest.delete('chat');
        navigate({ pathname, search: rest.toString(), hash }, { replace: true, state });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [asked]);

    const close = useCallback(() => setOpen(false), []);
    const show = () => { track('mayoreo_chat_opened'); setOpen(true); };
    // On a computer the conversation stands beside the page: Escape puts it away like a sheet.
    useEffect(() => (open && wide ? sheetOpened({ close, dismissible: () => true }) : undefined), [open, wide, close]);

    // The note beside the button: what the team said last, or that an order can be asked about here.
    const [quiet, setQuiet] = useState(() => now().quiet);
    const last = chat.messages[chat.messages.length - 1], order = [...chat.messages].reverse().find(m => m.order)?.order;
    const answered = chat.messages.some(m => m.side === 'team');
    const note = open || !last ? null
        : chat.unread > 0 && last.side === 'team' ? { id: `m${last.id}`, text: last.text || c('Te mandamos una foto', 'We sent you a photo', '给你发了照片') }
            : !answered && order ? { id: `o${order}`, text: c(`Recibimos tu pedido ${order}. ¿Dudas? Escríbenos aquí.`, `We received your order ${order}. Questions? Write to us here.`, `订单 ${order} 收到了，有问题在这里问我们。`) } : null;
    const hush = () => { if (note) { keep({ quiet: note.id }); setQuiet(note.id); } };

    // Above the bar with the order button, where there is one.
    const always = pathname === '/mayoreo' || pathname.startsWith('/mayoreo/c/');
    const bar = always ? 'bottom-[calc(6rem+env(safe-area-inset-bottom,0px))]' : PRODUCT.test(pathname) ? 'bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] md:bottom-6' : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] md:bottom-6';
    const title = 'DESCU Mayoreo', under = c('Te contestamos aquí mismo', 'We answer you right here', '我们就在这里回复你');
    const head = (
        <div className="flex h-16 items-center justify-between gap-3 border-b border-gray-200 pl-4 pr-2">
            <div className="min-w-0"><h2 id="mayoreo-chat-title" tabIndex={-1} data-autofocus className="truncate text-base font-bold leading-5 outline-none">{title}</h2><p className="truncate text-[13px] leading-[18px] text-gray-600">{under}</p></div>
            <IconButton onClick={close} aria-label={c('Cerrar el chat', 'Close the chat', '关闭聊天')}><X size={21} /></IconButton>
        </div>
    );
    const panel = <ChatPanel chat={chat} about={about} covered={covered} onLeave={() => { if (!wide) close(); }} />;

    return (
        <>
            {!open && (
                <div className={`pointer-events-none fixed right-4 z-sticky flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2 md:right-6 ${bar}`}>
                    {note && note.id !== quiet && (
                        <div className="pointer-events-auto flex w-[280px] max-w-full items-start rounded-[22px] border border-gray-200 bg-white shadow-lg animate-fade-in" role="status">
                            <button type="button" onClick={show} className="min-w-0 flex-1 rounded-[22px] py-3 pl-4 text-left text-[15px] leading-[21px] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><span className="block text-[13px] font-bold text-brand-700">{title}</span><span className="line-clamp-3 break-words">{note.text}</span></button>
                            <button type="button" onClick={hush} aria-label={c('Quitar aviso', 'Dismiss', '收起')} className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-full text-gray-500 hover:text-gray-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><X size={17} /></button>
                        </div>
                    )}
                    <button type="button" onClick={show} aria-label={chat.unread > 0 ? c(`Abrir el chat, ${chat.unread} sin leer`, `Open the chat, ${chat.unread} unread`, `打开客服聊天，${chat.unread} 条未读`) : c('Abrir el chat con DESCU Mayoreo', 'Open the chat with DESCU Mayoreo', '打开批发客服聊天')} className="pointer-events-auto relative inline-flex h-12 items-center gap-2 rounded-full bg-gray-900 pl-4 pr-5 text-[15px] font-bold text-white shadow-lg transition-colors hover:bg-gray-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                        <MessageCircle size={20} aria-hidden="true" />{c('Chat', 'Chat', '客服')}
                        <CountBadge n={chat.unread} className="absolute -right-1 -top-1" />
                    </button>
                </div>
            )}
            {open && (wide ? (
                <section role="dialog" aria-labelledby="mayoreo-chat-title" className={`fixed right-6 z-overlay flex w-[392px] flex-col ${always ? 'bottom-24 h-[min(640px,calc(100dvh-11rem))]' : 'bottom-6 h-[min(640px,calc(100dvh-7rem))]'} overflow-hidden rounded-[28px] border border-gray-200 bg-white shadow-xl animate-scale-in`}>
                    {head}
                    <div className="min-h-0 flex-1">{panel}</div>
                </section>
            ) : (
                <Sheet open onClose={close} variant="full" labelledBy="mayoreo-chat-title" header={head} bodyClassName="p-0 !overflow-hidden">{panel}</Sheet>
            ))}
        </>
    );
};
