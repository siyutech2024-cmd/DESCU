import OrderList from '@/features/orders/components/OrderList';
import { LoadFailed } from '@/components/LoadFailed';
import { ConfirmSheet, Sheet } from '@/components/ui/Sheet';
import { meetingOptions, offeredAmount } from '../suggestions';
import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { useCopy } from '@/i18n/useCopy';
import { CheckoutModal } from '@/features/products/components/CheckoutModal';
import { getProduct } from '@/features/products/productsApi';
import { mapApiProduct } from '@/features/products/productMapper';
import { MeetupProposal } from '@/features/orders/components/MeetupProposal';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowUp, CalendarClock, CheckCheck, ChevronRight, Image as ImageIcon, MapPin, MoreHorizontal, Plus, Tag, Truck } from 'lucide-react';
import { Conversation, Order, User } from '@/types';
import { useLanguage, useLocale } from '@/i18n';
import { subscribeToMessages, markMessagesAsRead, getMessages, sendMessage, talkShipping } from '@/services/chatService';
import { ApiError } from '@/lib/api/client';
import { queryKeys } from '@/lib/queryClient';
import { notify } from '@/lib/toast';
import { requiresAction, useOrders } from '@/features/orders';
import { orderStatusLabel, orderStatusTone } from '@/features/orders/orderStatusLabel';
import { useRegion } from '@/contexts/RegionContext';
import { ReportModal } from '@/features/users/components/ReportModal';
import { MeetupArrangementModal } from '@/features/orders/components/MeetupArrangementModal';
import { PlaceName } from '@/features/location/PlaceName';
import { openInMapsUrl } from '@/features/location/places';
import { AgentLine, Button, Chip, IconButton, LinkRow } from '@/components/ui/primitives';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { useAssistants } from '@/features/assistant/useAssistants';
import { DELETED_NAME } from '../../../../api/_lib/domain/account';
import { useBlock } from '../useBlock';
import type { useConversations } from '../useConversations';
import { chatState } from '../chatState';
import { isAhead } from '@/features/orders/orderActions';
import { orderNow } from '@/features/orders/orderWords';
import { OrderStatusMessage } from './OrderStatusMessage';
import { PriceNegotiationCard } from './PriceNegotiationCard';
import { PriceNegotiationSender } from './PriceNegotiationSender';
import { LocationCard } from './LocationCard';
import { LocationSender } from './LocationSender';
import { ImageSender } from './ImageSender';
import { ImagesMessage } from './ImagesMessage';
import { MeetupTimeSender } from './MeetupTimeSender';
import { MeetupTimeMessage } from './MeetupTimeMessage';
import { ShippingQuestion, useShippingWords } from './ShippingQuestion';
import { SoldSheet } from './AnswerSheets';

interface ChatWindowProps {
  conversation: Conversation;
  chat: ReturnType<typeof useConversations>;
  currentUser: User;
  onBack: () => void;
  /** Hide the back arrow (desktop two-pane layout keeps the list visible). */
  hideBack?: boolean;
}

/** Realtime / REST message row (snake_case, as stored in the `messages` table). */
interface ChatMessageRow {
  id: string;
  conversation_id?: string;
  sender_id: string;
  text?: string | null;
  /** JSON string payload for rich message types. */
  content?: string | null;
  message_type?: string | null;
  is_read?: boolean;
  created_at: string;
}

type Composer = 'images' | 'offer' | 'location' | 'meetup' | null;

const MESSAGE_LIMIT = 50;
const OPEN_ORDER_STATUSES_EXCLUDED = new Set(['completed', 'completed_pending_payout', 'cancelled', 'refunded']);
/** Parse a rich-message JSON payload; returns null (→ plain-text fallback) when it isn't valid JSON. */
const safeParseContent = (raw: unknown): Record<string, any> | null => {
  if (raw && typeof raw === 'object') return raw as Record<string, any>;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

/** The question "can you ship it?" and its answer are plain messages with a mark. */
const askedOf = (raw: unknown): { answer: 'yes' | 'no' | null } | null => {
  const mark = safeParseContent(raw);
  return mark?.ask === 'shipping' ? { answer: mark.answer ?? null } : null;
};

const messageTime = (msg: ChatMessageRow): number => {
  const ms = new Date(msg.created_at).getTime();
  return Number.isNaN(ms) ? 0 : ms;
};

/** Merge two id-deduplicated message lists in chronological order. */
const mergeMessages = (a: ChatMessageRow[], b: ChatMessageRow[]): ChatMessageRow[] => {
  const seen = new Set<string>();
  const out: ChatMessageRow[] = [];
  for (const m of [...a, ...b]) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m);
  }
  return out.sort((x, y) => messageTime(x) - messageTime(y));
};

const dayKey = (iso: string) => new Date(iso).toDateString();
/** The proposal with its buttons, or the line with place and time, says the same. */
const hideOrderLine = (order: Order) => !!order.meetup_proposal || isAhead(order) || ['completed', 'completed_pending_payout', 'cancelled', 'refunded'].includes(order.status);

export const ChatWindow: React.FC<ChatWindowProps> = ({ conversation, chat, currentUser, onBack, hideBack = false }) => {
  const { t, language } = useLanguage();
  const c = useCopy();
  const location = useLocation();
  const { intent, draft } = (location.state ?? {}) as { intent?: 'offer' | 'ask'; draft?: string };
  const [suggestedTime, setSuggestedTime] = useState<string>();
  const [viewOrder, setViewOrder] = useState(false);
  const [checkout, setCheckout] = useState<'any' | 'shipping' | null>(null);
  const shippingWords = useShippingWords();
  const locale = useLocale();
  const { formatCurrency } = useRegion();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<ChatMessageRow[]>([]);
  const [newMessage, setNewMessage] = useState(
    draft
      ? draft
      : intent === 'ask'
      ? c(
          '¿Sigue disponible? ¿Cuándo podrías entregarlo?',
          'Still available? When could you hand it over?',
          '还在吗？什么时候方便交付？',
        )
      : '',
  );
  const [isSending, setIsSending] = useState(false);
  const [composer, setComposer] = useState<Composer>(intent === 'offer' ? 'offer' : null);
  const [isMeetupModalOpen, setIsMeetupModalOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [menu, setMenu] = useState<'more' | 'add' | 'delete' | 'block' | 'sold' | null>(null);
  const { assistants } = useAssistants(currentUser.id);
  const [product, setProduct] = useState<ReturnType<typeof mapApiProduct> | null>(null);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  /** The messages have not arrived even once and the last attempt went wrong. */
  const [failed, setFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const loaded = useRef(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  /** scrollHeight captured before prepending older messages, so the viewport doesn't jump. */
  const preserveScrollFromRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const pendingMessageIds = useRef<Set<string>>(new Set());

  // What brought the person here is used once: a reload or "back" must not reopen the offer or the draft.
  useEffect(() => {
    if (intent || draft) navigate(location.pathname + location.search, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The order attached to this conversation (newest order for product+buyer, resolved by the API).
  const { orders } = useOrders();
  const activeOrder = useMemo(
    () => (conversation.orderId ? (orders.find((o) => o.id === conversation.orderId) ?? null) : null),
    [orders, conversation.orderId],
  );
  const orderStatus: string | undefined = activeOrder?.status ?? conversation.orderStatus;
  const hasOpenOrder = !!orderStatus && !OPEN_ORDER_STATUSES_EXCLUDED.has(orderStatus);
  const isSeller = (product?.seller.id ?? conversation.sellerId) === currentUser.id;
  const isBuyer = conversation.buyerId ? conversation.buyerId === currentUser.id : !isSeller;

  const invalidateConversations = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.conversations(currentUser.id) });
  }, [queryClient, currentUser.id]);

  const markRead = useCallback(() => {
    markMessagesAsRead(conversation.id, currentUser.id).catch(console.error).finally(invalidateConversations);
  }, [conversation.id, currentUser.id, invalidateConversations]);

  /** Fetch the newest page and merge it (keeps pages already loaded via "load earlier"). */
  const reloadLatest = useCallback(async () => {
    let newestFirst: ChatMessageRow[];
    try {
      newestFirst = ((await getMessages(conversation.id, { limit: MESSAGE_LIMIT, order: 'desc' })) as ChatMessageRow[]) ?? [];
    } catch (error) {
      if (!loaded.current) setFailed(true);
      throw error;
    }
    loaded.current = true;
    setFailed(false);
    setMessages((prev) => mergeMessages([...newestFirst].reverse(), prev));
    setHasMoreMessages((prev) => prev || newestFirst.length >= MESSAGE_LIMIT);
    return newestFirst;
  }, [conversation.id]);

  /** Marks what the other person wrote as read, if there is anything new in it. */
  const readNew = useCallback((page: ChatMessageRow[]) => {
    if (page.some((m) => m.sender_id !== currentUser.id && !m.is_read)) markRead();
  }, [currentUser.id, markRead]);

  useEffect(() => {
    let cancelled = false;
    reloadLatest()
      .then((page) => {
        if (!cancelled) readNew(page);
      })
      .catch((err) => console.error('Error loading messages:', err));

    const unsubscribe = subscribeToMessages(conversation.id, (row) => {
      const newMsg = row as ChatMessageRow;
      setMessages((prev) =>
        prev.some((m) => m.id === newMsg.id) || pendingMessageIds.current.has(newMsg.id)
          ? prev
          : [...prev, newMsg],
      );
      if (newMsg.sender_id !== currentUser.id) markRead();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [conversation.id, currentUser.id, reloadLatest, markRead, readNew]);

  // Phones drop the live connection while the app sleeps: catch up on return, and now and then.
  useEffect(() => {
    const catchUp = () => {
      if (document.visibilityState === 'visible') reloadLatest().then(readNew).catch(() => undefined);
    };
    const timer = setInterval(catchUp, failed ? 5_000 : 15_000);
    document.addEventListener('visibilitychange', catchUp);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', catchUp);
    };
  }, [reloadLatest, readNew, failed]);

  // A yes to "can you ship it?" changes how the thing can be bought.
  const shippingAnswers = useMemo(() => messages.filter((m) => m.content?.includes('"ask":"shipping"') && !m.content.includes('"answer":null')).length, [messages]);
  useEffect(() => {
    if (!conversation.productId) return;
    getProduct(conversation.productId, language)
      .then((d) => setProduct(mapApiProduct(d, null)))
      .catch((err) => console.error('Error fetching product info:', err));
  }, [conversation.productId, language, shippingAnswers]);

  // Auto scroll to bottom when messages change — except after "load earlier".
  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    const previousHeight = preserveScrollFromRef.current;
    if (container && previousHeight !== null) {
      preserveScrollFromRef.current = null;
      const previousBehavior = container.style.scrollBehavior;
      container.style.scrollBehavior = 'auto';
      container.scrollTop += container.scrollHeight - previousHeight;
      container.style.scrollBehavior = previousBehavior;
      return;
    }
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = newMessage.trim();
    if (!text || isSending) return;
    setIsSending(true);
    const tempId = `temp-${Date.now()}`;
    pendingMessageIds.current.add(tempId);
    const tempMsg: ChatMessageRow = {
      id: tempId,
      conversation_id: conversation.id,
      sender_id: currentUser.id,
      text,
      message_type: 'text',
      created_at: new Date().toISOString(),
      is_read: false,
    };
    setMessages((prev) => [...prev, tempMsg]);
    setNewMessage('');
    inputRef.current?.focus();
    try {
      const sentMsg = (await sendMessage(conversation.id, currentUser.id, text)) as ChatMessageRow;
      pendingMessageIds.current.add(sentMsg.id);
      setMessages((prev) => mergeMessages([{ ...tempMsg, ...sentMsg }], prev.filter((m) => m.id !== tempId)));
      invalidateConversations();
      setTimeout(() => {
        pendingMessageIds.current.delete(tempId);
        pendingMessageIds.current.delete(sentMsg.id);
      }, 2000);
    } catch (error) {
      pendingMessageIds.current.delete(tempId);
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setNewMessage((typed) => typed || text); // nothing the person wrote is lost
      notify.error(
        error instanceof ApiError && error.status === 403 ? t('chat.blocked_cannot_send') : t('chat.send_failed'),
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleMeetupSuccess = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.orders(currentUser.id) });
    invalidateConversations();
  };

  const { isBlocked, setBlocked, busy: isBlocking } = useBlock(currentUser.id, conversation.otherUser.id);
  const gone = conversation.otherUser.name === DELETED_NAME;
  const changeBlock = async (block: boolean) => {
    if (isBlocking) return;
    try {
      await setBlocked(block);
      notify.success(block ? t('chat.user_blocked') : c('Ya pueden escribirse otra vez.', 'You can write to each other again.', '你们又可以互发消息了。'));
    } catch (err) {
      notify.fromError(err, block ? t('chat.block_failed') : t('toast.action_failed'));
    } finally {
      setMenu(null);
    }
  };

  const [isDeleting, setIsDeleting] = useState(false);
  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await chat.remove([conversation.id]);
      setMenu(null);
      navigate('/chat', { replace: true });
    } catch (err) {
      notify.fromError(err, t('toast.action_failed'));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleHide = () => {
    const ids = [conversation.id];
    const failed = (err: unknown) => notify.fromError(err, t('toast.action_failed'));
    chat.hide(ids, true).catch(failed);
    navigate('/chat', { replace: true });
    notify.undo(c('Oculto. Vuelve solo si te escriben.', 'Hidden. It comes back when they write.', '已隐藏，对方再发消息会自己回来。'), c('Deshacer', 'Undo', '撤销'), () => { chat.hide(ids, false).catch(failed); });
  };
  const askShipping = async () => {
    setMenu(null);
    try {
      const { answer, asked } = await talkShipping(conversation.id, 'ask', shippingWords.ask);
      if (answer === 'no') notify.info(c('El vendedor ya dijo que solo lo entrega en persona.', 'The seller already said that it is in person only.', '卖家说过只能当面交易。'));
      else if (asked) notify.info(c('Ya se lo preguntaste. Te avisamos cuando conteste.', 'You already asked. We tell you when they answer.', '已经问过了，对方回答会通知你。'));
      else await reloadLatest();
    } catch (error) {
      notify.fromError(error, t('chat.send_failed'));
    }
  };

  const loadMoreMessages = async () => {
    if (isLoadingMore || !hasMoreMessages) return;
    const oldest = messages.find((m) => !m.id.startsWith('temp-'));
    if (!oldest) {
      setHasMoreMessages(false);
      return;
    }
    setIsLoadingMore(true);
    try {
      const older =
        ((await getMessages(conversation.id, {
          limit: MESSAGE_LIMIT,
          order: 'desc',
          before: oldest.created_at,
        })) as ChatMessageRow[]) ?? [];
      if (older.length > 0) {
        preserveScrollFromRef.current = scrollContainerRef.current?.scrollHeight ?? null;
        setMessages((prev) => mergeMessages([...older].reverse(), prev));
      }
      setHasMoreMessages(older.length >= MESSAGE_LIMIT);
    } catch (error) {
      console.error('[ChatWindow] Error loading more messages:', error);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const openComposer = (which: Composer) => {
    setMenu(null);
    setComposer(which);
  };
  const afterRichSend = () => {
    setComposer(null);
    reloadLatest().catch(console.error);
  };
  const recent = [...messages].reverse();
  const offer = recent.find((m) => m.message_type?.startsWith('price_negotiation'));
  const accepted = recent.find(
    (m) => m.message_type?.startsWith('price_negotiation') && safeParseContent(m.content)?.status === 'accepted',
  );
  const terms = safeParseContent(accepted?.content);
  const expiry = Date.parse(terms?.respondedAt || accepted?.created_at || '') + 7 * 86400000;
  const agreed = terms?.status === 'accepted' && expiry > Date.now() ? Number(terms.finalPrice) : null;
  const suggested = offeredAmount(newMessage);
  const times = meetingOptions(newMessage);
  const invitation = safeParseContent(recent.find((m) => m.message_type === 'meetup_time')?.content);
  const arrange = () =>
    activeOrder?.order_type === 'meetup' && hasOpenOrder ? setIsMeetupModalOpen(true) : openComposer('meetup');
  const otherRole = conversation.sellerId
    ? conversation.sellerId === conversation.otherUser.id
      ? c('Vendedor', 'Seller', '卖家')
      : c('Comprador', 'Buyer', '买家')
    : '';

  const timeLabel = (iso: string) =>
    new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const canBuy =
    isBuyer &&
    !hasOpenOrder &&
    product?.status === 'active' &&
    (!currentUser.country || !product.country || currentUser.country === product.country);
  const now = activeOrder && !hideOrderLine(activeOrder) ? orderNow(activeOrder, currentUser.id, { c, language, locale, money: (n, currency) => formatCurrency(n, currency || 'MXN'), other: conversation.otherUser.name }) : null;
  /** Why it cannot be bought (any more), for whoever wonders where the button is. */
  const thing = product?.status === 'sold' ? 'sold' : conversation.product?.status;
  const offSale = hasOpenOrder ? null : thing === 'sold' ? c('Vendido', 'Sold', '已卖出') : thing === 'paused' ? c('En pausa', 'Paused', '已暂停') : thing === 'gone' ? c('Ya no está publicado', 'No longer listed', '已下架') : null;
  const canAskShipping = canBuy && product?.deliveryType === 'meetup' && (product.currency || 'MXN') === 'MXN';
  const assistantOn = isSeller && !!assistants[conversation.productId]?.enabled;
  const assistantName = (mine: boolean) =>
    mine
      ? c('Tu asistente', 'Your assistant', '你的助理')
      : c(`Asistente de ${conversation.otherUser.name}`, `${conversation.otherUser.name}’s assistant`, `${conversation.otherUser.name} 的助理`);

  return (
    // Phones: a full-height thread over the page. Desktop (md+): fills its pane.
    <div className="fixed inset-0 z-overlay flex flex-col bg-white md:static md:z-auto md:h-full">
      <header className="flex-shrink-0 border-b border-gray-200 pt-safe md:pt-0">
        <div className="flex h-14 items-center gap-1 px-2 md:px-4">
          {!hideBack && (
            <IconButton onClick={onBack} aria-label={t('detail.back')}>
              <ArrowLeft size={22} />
            </IconButton>
          )}
          <button
            type="button"
            onClick={() => navigate(`/user/${conversation.otherUser.id}`)}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-2xl px-1 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
          >
            <img src={conversation.otherUser.avatar} alt="" className="h-9 w-9 rounded-full bg-gray-100 object-cover" />
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-bold leading-tight">{conversation.otherUser.name}</span>
              {otherRole && <span className="block truncate text-[13px] text-gray-500 first-letter:uppercase">{otherRole}</span>}
            </span>
          </button>
          <IconButton onClick={() => setMenu('more')} aria-haspopup="dialog" aria-label={c('Más opciones', 'More options', '更多')}>
            <MoreHorizontal size={21} />
          </IconButton>
        </div>

        <div className="px-4 pb-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => conversation.productId && navigate(`/product/${conversation.productId}`)}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
            >
              <img
                src={conversation.productImage ? getOptimizedImageUrl(conversation.productImage, 'thumbnail') : undefined}
                alt=""
                className="h-12 w-12 flex-shrink-0 rounded-xl bg-gray-100 object-cover"
              />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{conversation.productTitle || t('chat.unknown_product')}</span>
                <span className="flex items-center text-[15px] font-bold">
                  {product && product.price > 0 ? formatCurrency(product.price, product.currency) : t('chat.view_product')}
                  {offSale && <span className="ml-1.5 text-[13px] font-medium text-gray-600">{offSale}</span>}
                  <ChevronRight size={15} className="text-gray-400" aria-hidden="true" />
                </span>
              </span>
            </button>
            {orderStatus && (
              <Chip tone={orderStatusTone(orderStatus)} title={t('chat.order_status_label')}>
                {orderStatusLabel(orderStatus, t, { paymentMethod: activeOrder?.payment_method })}
              </Chip>
            )}
          </div>

          {activeOrder && (
            <>
              <div className="mt-2.5 empty:hidden"><MeetupProposal order={activeOrder} userId={currentUser.id} onChange={arrange} /></div>
              {now && <AgentLine className="mt-2.5 first-letter:uppercase">{now.ask}</AgentLine>}
              <Button block size="sm" variant={now?.yes && requiresAction(activeOrder, currentUser.id) ? 'primary' : 'secondary'} className="mt-2.5" onClick={() => setViewOrder(true)}>
                {c('Ver pedido', 'Order details', '查看订单')} · {formatCurrency(activeOrder.total_amount, activeOrder.currency)}
              </Button>
            </>
          )}
          {canBuy && product && !isBlocked && !gone && (
            <div className="mt-2.5">
              {agreed && (
                <p className="mb-1.5 text-[13px] text-gray-600">
                  {c('Precio acordado, válido hasta el', 'Agreed price, valid until', '已谈好的价格，有效期至')} {new Date(expiry).toLocaleDateString(locale)}
                </p>
              )}
              <div className="flex gap-2">
                {!agreed && (
                  <Button size="sm" variant="secondary" className="flex-1" onClick={() => openComposer('offer')}>
                    {c('Ofertar', 'Make an offer', '出价')}
                  </Button>
                )}
                <Button size="sm" className="flex-[1.4]" onClick={() => setCheckout('any')}>
                  {c('Comprar', 'Buy', '购买')} · {formatCurrency(agreed || product.price, product.currency)}
                </Button>
              </div>
            </div>
          )}
          {activeOrder?.meetup_location && (
            <a
              href={openInMapsUrl({
                label: activeOrder.meetup_location,
                lat: activeOrder.meetup_location_lat,
                lng: activeOrder.meetup_location_lng,
              })}
              target="_blank"
              rel="noopener noreferrer"
              title={t('location.open_maps')}
              className="mt-1 flex min-h-11 items-center gap-2 text-sm font-medium text-brand-700"
            >
              <MapPin size={16} className="flex-shrink-0" />
              <span className="min-w-0 flex-1 truncate">
                {activeOrder.meetup_time &&
                  `${new Date(activeOrder.meetup_time).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · `}
                <PlaceName label={activeOrder.meetup_location} />
              </span>
            </a>
          )}
        </div>
      </header>

      {/* Messages: the only part that scrolls */}
      <div ref={scrollContainerRef} className="modern-scrollbar min-h-0 flex-1 space-y-2.5 overflow-y-auto scroll-smooth px-4 py-4 md:px-6">
        {activeOrder && (
          <MeetupArrangementModal
            isOpen={isMeetupModalOpen}
            onClose={() => {
              setSuggestedTime(undefined);
              setIsMeetupModalOpen(false);
            }}
            order={activeOrder}
            draft={suggestedTime ? { datetime: suggestedTime } : invitation || undefined}
            onSuccess={handleMeetupSuccess}
          />
        )}

        {hasMoreMessages && (
          <div className="flex justify-center">
            <Button size="sm" variant="subtle" onClick={loadMoreMessages} loading={isLoadingMore}>
              {t('chat.load_earlier')}
            </Button>
          </div>
        )}

        {failed && (
          <LoadFailed
            className="!py-2"
            title={c('No pude cargar los mensajes.', "I couldn't load the messages.", '消息没加载出来。')}
            busy={retrying}
            retry={async () => {
              setRetrying(true);
              await reloadLatest().then(readNew).catch(() => undefined);
              setRetrying(false);
            }}
          />
        )}

        {conversation.cleared && !hasMoreMessages && !failed && (
          <p className="py-1.5 text-center text-[13px] text-gray-500">{c('Borraste los mensajes anteriores de tu lado.', 'You deleted the earlier messages on your side.', '之前的消息已从你这边删除。')}</p>
        )}

        {messages.map((msg, index) => {
          const isMe = msg.sender_id === currentUser.id;
          const prev = messages[index - 1];
          const showDay = !prev || dayKey(prev.created_at) !== dayKey(msg.created_at);
          const messageType = msg.message_type || 'text';
          const isText = messageType === 'text' || messageType === 'system';
          const shipping = messageType === 'text' ? askedOf(msg.content) : null;
          const richContent = isText ? null : (safeParseContent(msg.content) ?? safeParseContent(msg.text));
          const isSystemEvent = messageType === 'order_status';

          const daySeparator = showDay && (
            <p className="py-1.5 text-center text-[13px] text-gray-500 first-letter:uppercase">
              {new Date(msg.created_at).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'short' })}
            </p>
          );

          if (richContent) {
            const card =
              messageType === 'order_status' ? (
                <OrderStatusMessage content={richContent as any} currentUserId={currentUser.id} />
              ) : messageType === 'price_negotiation' || messageType === 'price_negotiation_response' ? (
                <PriceNegotiationCard
                  actionable={!hasOpenOrder && offer?.id === msg.id && !['sold', 'gone'].includes(thing ?? '')}
                  over={conversation.offer?.over && conversation.offer.id === richContent.negotiationId}
                  past={messageType === 'price_negotiation' && richContent.status !== 'pending' && offer?.id !== msg.id}
                  content={{ ...richContent, currency: product?.currency } as any}
                  isSeller={isSeller}
                  onUpdate={() => {
                    reloadLatest().catch(console.error);
                  }}
                />
              ) : messageType === 'location' ? (
                <LocationCard
                  content={richContent as any}
                  senderName={isMe ? currentUser.name : conversation.otherUser.name}
                  isMe={isMe}
                />
              ) : messageType === 'images' || messageType === 'image' ? (
                <ImagesMessage content={richContent as any} />
              ) : messageType === 'meetup_time' && hasOpenOrder ? (
                <button type="button" className="min-h-11 rounded-3xl border border-gray-200 bg-white px-4 py-3 text-left text-sm font-medium" onClick={arrange}>
                  {richContent.location} · {new Date(richContent.datetime).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
                </button>
              ) : messageType === 'meetup_time' ? (
                <MeetupTimeMessage
                  content={richContent as any}
                  conversationId={conversation.id}
                  currentUserId={currentUser.id}
                  onUpdate={() => {
                    reloadLatest().catch(console.error);
                  }}
                  onSuggestNew={() => openComposer('meetup')}
                />
              ) : null;
            if (!card) return null;
            return (
              <React.Fragment key={msg.id}>
                {daySeparator}
                <div className={`flex ${isSystemEvent ? 'justify-center' : isMe ? 'justify-end' : 'justify-start'}`}>
                  <div className={`flex w-full max-w-[min(100%,360px)] flex-col ${isMe && !isSystemEvent ? 'items-end' : 'items-start'}`}>
                    {card}
                    <span className="mt-1 px-1 text-xs text-gray-500">{timeLabel(msg.created_at)}</span>
                  </div>
                </div>
              </React.Fragment>
            );
          }

          if (messageType === 'system') {
            return (
              <React.Fragment key={msg.id}>
                {daySeparator}
                <div className="mx-auto max-w-md rounded-3xl bg-gray-100 px-4 py-3">
                  <p className="text-[13px] font-bold">DESCU</p>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-[21px]">{msg.text}</p>
                  <p className="mt-1 text-xs text-gray-500">{timeLabel(msg.created_at)}</p>
                </div>
              </React.Fragment>
            );
          }
          // The seller answers the question with a button instead of words.
          if (shipping && isSeller && !isMe) {
            return (
              <React.Fragment key={msg.id}>
                {daySeparator}
                <div className="flex flex-col items-start">
                  <div className="w-full max-w-[min(100%,360px)]">
                    <ShippingQuestion conversationId={conversation.id} text={msg.text ?? ''} answer={shipping.answer} answerable={product?.status === 'active' && !isBlocked} price={product?.price ?? 0} onDone={() => { reloadLatest().catch(console.error); invalidateConversations(); }} />
                  </div>
                  <span className="mt-1 px-1 text-xs text-gray-500">{timeLabel(msg.created_at)}</span>
                </div>
              </React.Fragment>
            );
          }

          const byAssistant = isText && safeParseContent(msg.content)?.assistant === true;
          const sameAsNext = messages[index + 1]?.sender_id === msg.sender_id && dayKey(messages[index + 1].created_at) === dayKey(msg.created_at);
          return (
            <React.Fragment key={msg.id}>
              {daySeparator}
              <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                {byAssistant && <span className="mb-1 px-1 text-xs font-bold text-brand-700">{assistantName(isMe)}</span>}
                <p
                  className={`max-w-[82%] whitespace-pre-wrap break-words rounded-[20px] px-4 py-2.5 text-[15px] leading-[21px] sm:max-w-[70%] ${
                    byAssistant ? 'bg-blush text-gray-900' : isMe ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-900'
                  }`}
                >
                  {msg.text || (typeof msg.content === 'string' ? msg.content : '')}
                </p>
                {!sameAsNext && (
                  <span className="mt-1 flex items-center gap-1 px-1 text-xs text-gray-500">
                    {timeLabel(msg.created_at)}
                    {isMe && <CheckCheck size={14} className={msg.is_read ? 'text-brand-600' : 'text-gray-400'} aria-label={msg.is_read ? c('Leído', 'Read', '已读') : c('Enviado', 'Sent', '已发送')} />}
                  </span>
                )}
                {shipping && isMe && isBuyer && !shipping.answer && <span className="mt-0.5 px-1 text-[13px] text-gray-600">{c('Te avisamos cuando conteste.', 'We tell you when they answer.', '对方回答后会通知你。')}</span>}
                {shipping?.answer === 'yes' && !isMe && canBuy && product?.deliveryType !== 'meetup' && (
                  <Button size="sm" className="mt-2" onClick={() => setCheckout('shipping')}>{c('Comprar con envío', 'Buy with shipping', '快递购买')}</Button>
                )}
              </div>
            </React.Fragment>
          );
        })}
        <div ref={messagesEndRef} className="h-1" />
      </div>

      {/* Writing */}
      <div className="flex-shrink-0 border-t border-gray-200 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-2.5 md:px-4 md:pb-3">
        {gone ? (
          <p className="flex min-h-14 items-center px-1 text-[15px] text-gray-700">{c('Esta persona eliminó su cuenta.', 'This person deleted their account.', '对方已经注销了账号。')}</p>
        ) : isBlocked ? (
          <div className="flex min-h-14 items-center justify-between gap-3 px-1">
            <p className="text-[15px] text-gray-700">{c(`Bloqueaste a ${conversation.otherUser.name}.`, `You blocked ${conversation.otherUser.name}.`, `你屏蔽了 ${conversation.otherUser.name}。`)}</p>
            <Button size="sm" variant="secondary" loading={isBlocking} onClick={() => void changeBlock(false)}>{c('Desbloquear', 'Unblock', '取消屏蔽')}</Button>
          </div>
        ) : (
        <>
        {assistantOn && <AgentLine className="px-2 pb-2">{c('Tu asistente contesta aquí. Si escribes tú, se calla 12 horas.', 'Your assistant answers here. If you write, it stays quiet for 12 hours.', '助理正在这里帮你回复。你一开口，它会安静 12 小时。')}</AgentLine>}
        {((times.length > 0 && (!hasOpenOrder || activeOrder?.order_type === 'meetup')) || (suggested && isBuyer && !hasOpenOrder)) && (
          <div className="flex flex-wrap gap-2 pb-2">
            {(!hasOpenOrder || activeOrder?.order_type === 'meetup') &&
              times.map((time) => (
                <Button
                  key={time}
                  size="sm"
                  variant="agent"
                  icon={<CalendarClock size={16} />}
                  onClick={() => {
                    setSuggestedTime(time);
                    arrange();
                  }}
                >
                  {c('Proponer', 'Suggest', '约')} {new Date(time).toLocaleString(locale, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
                </Button>
              ))}
            {suggested && isBuyer && !hasOpenOrder && (
              <Button size="sm" variant="agent" icon={<Tag size={16} />} onClick={() => openComposer('offer')}>
                {t('chat.make_offer')} {suggested}
              </Button>
            )}
          </div>
        )}
        <form onSubmit={handleSend} className="flex items-end rounded-[28px] bg-gray-100 p-1.5 focus-within:ring-2 focus-within:ring-brand-300">
          <IconButton onClick={() => setMenu('add')} aria-haspopup="dialog" aria-label={c('Fotos, lugar u oferta', 'Photos, place or offer', '照片、地点或出价')}>
            <Plus size={22} />
          </IconButton>
          <textarea
            ref={inputRef}
            rows={1}
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends with a real keyboard; on phones it writes a new line and the button sends.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={t('chat.type')}
            aria-label={t('chat.type')}
            maxLength={2000}
            className="modern-scrollbar max-h-32 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-[10px] text-base leading-6 text-gray-900 placeholder-gray-600 outline-none [field-sizing:content]"
          />
          <button
            type="submit"
            disabled={!newMessage.trim() || isSending}
            aria-label={t('chat.send')}
            className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-full bg-gray-900 text-white transition-colors hover:bg-gray-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:bg-gray-300"
          >
            <ArrowUp size={20} strokeWidth={2.5} />
          </button>
        </form>
        </>
        )}
      </div>

      <Sheet open={menu === 'add'} onClose={() => setMenu(null)} variant="bottom" size="sm" title={c('Agregar', 'Add', '添加')} closeLabel={t('modal.close')}>
        <LinkRow icon={<ImageIcon size={20} />} onClick={() => openComposer('images')}>{t('image.title')}</LinkRow>
        <LinkRow icon={<MapPin size={20} />} onClick={() => openComposer('location')}>{t('chat.share_location')}</LinkRow>
        <LinkRow
          icon={<CalendarClock size={20} />}
          onClick={() => {
            setMenu(null);
            arrange();
          }}
        >
          {t('chat.arrange_meetup')}
        </LinkRow>
        {canBuy && <LinkRow icon={<Tag size={20} />} onClick={() => openComposer('offer')}>{t('chat.make_offer')}</LinkRow>}
        {canAskShipping && <LinkRow icon={<Truck size={20} />} onClick={() => void askShipping()}>{c('Preguntar si lo envía', 'Ask if they ship it', '问能不能寄')}</LinkRow>}
      </Sheet>
      <Sheet open={menu === 'more'} onClose={() => setMenu(null)} variant="bottom" size="sm" title={<span className="line-clamp-1">{conversation.otherUser.name}</span>} closeLabel={t('modal.close')}>
        <LinkRow onClick={() => navigate(`/user/${conversation.otherUser.id}`)}>{c('Ver perfil', 'View profile', '查看主页')}</LinkRow>
        {isSeller && ['active', 'paused'].includes(thing ?? '') && !hasOpenOrder && <LinkRow onClick={() => setMenu('sold')}>{c('Ya se vendió', 'It is sold', '已经卖掉了')}</LinkRow>}
        {conversation.hidden
          ? <LinkRow onClick={() => { setMenu(null); chat.hide([conversation.id], false).then(() => notify.success(c('Otra vez en tu lista', 'Back in your list', '已恢复到列表'))).catch((err) => notify.fromError(err, t('toast.action_failed'))); }}>{c('Mostrar en mi lista', 'Show in my list', '恢复到列表')}</LinkRow>
          : <LinkRow onClick={handleHide} detail={c('Vuelve solo si te escriben', 'It comes back when they write', '对方再发消息会自己回来')}>{t('chat.hide_conversation')}</LinkRow>}
        <LinkRow onClick={() => setMenu('delete')}>{t('chat.delete_conversation')}</LinkRow>
        <LinkRow
          onClick={() => {
            setMenu(null);
            setIsReportOpen(true);
          }}
        >
          {t('chat.report_user')}
        </LinkRow>
        {isBlocked
          ? <LinkRow onClick={() => void changeBlock(false)}>{c('Desbloquear usuario', 'Unblock user', '取消屏蔽')}</LinkRow>
          : <LinkRow onClick={() => setMenu('block')} className="[&_span]:!text-red-700">{t('chat.block_user')}</LinkRow>}
      </Sheet>
      <ConfirmSheet
        open={menu === 'delete'}
        onClose={() => setMenu(null)}
        onConfirm={handleDelete}
        busy={isDeleting}
        destructive
        title={t('chat.delete_conversation')}
        description={t('chat.delete_confirm')}
        confirmLabel={t('chat.delete')}
        cancelLabel={t('chat.cancel')}
      />
      <ConfirmSheet
        open={menu === 'block'}
        onClose={() => setMenu(null)}
        onConfirm={() => changeBlock(true)}
        busy={isBlocking}
        destructive
        title={c(`¿Bloquear a ${conversation.otherUser.name}?`, `Block ${conversation.otherUser.name}?`, `屏蔽 ${conversation.otherUser.name}？`)}
        description={c('No podrán escribirse más.', "You won't be able to write to each other.", '你们将不能再互发消息。')}
        confirmLabel={t('chat.block_user')}
        cancelLabel={t('chat.cancel')}
      />

      {activeOrder && viewOrder && (
        <Sheet open onClose={() => setViewOrder(false)} title={t('orders.title')} variant="bottom" size="lg">
          <OrderList
            focusId={activeOrder.id}
            role={activeOrder.seller_id === currentUser.id ? 'seller' : 'buyer'}
            currentUser={currentUser}
            onChat={() => setViewOrder(false)}
          />
        </Sheet>
      )}
      {product && checkout && (
        <CheckoutModal
          initialAgreement={agreed}
          initialType={checkout === 'shipping' ? 'shipping' : undefined}
          product={product}
          user={currentUser}
          isOpen
          onClose={() => setCheckout(null)}
          returnToChat={() => {
            setCheckout(null);
            handleMeetupSuccess();
            reloadLatest().catch(console.error);
          }}
        />
      )}
      {menu === 'sold' && (
        <SoldSheet
          productId={conversation.productId}
          title={conversation.productTitle || t('chat.unknown_product')}
          chats={chat.conversations.filter((x) => x.productId === conversation.productId && x.sellerId === currentUser.id).map((x) => {
            const order = orders.find((o) => o.id === x.orderId);
            return { chat: x, order, ...chatState(x, order, currentUser.id) };
          })}
          userId={currentUser.id}
          onSend={chat.sendMany}
          onClose={() => setMenu(null)}
          onDone={() => { reloadLatest().catch(console.error); getProduct(conversation.productId, language).then((d) => setProduct(mapApiProduct(d, null))).catch(() => undefined); }}
        />
      )}
      {/* Rich message composers (bottom sheets) */}
      {conversation.productId && (
        <PriceNegotiationSender
          suggested={suggested}
          open={composer === 'offer'}
          currentPrice={product?.price ?? 0}
          productId={conversation.productId}
          conversationId={conversation.id}
          onSent={afterRichSend}
          onClose={() => setComposer(null)}
        />
      )}
      <LocationSender
        open={composer === 'location'}
        conversationId={conversation.id}
        onSent={afterRichSend}
        onClose={() => setComposer(null)}
      />
      <ImageSender
        open={composer === 'images'}
        conversationId={conversation.id}
        onSent={afterRichSend}
        onClose={() => setComposer(null)}
      />
      <MeetupTimeSender
        suggestedTime={suggestedTime}
        open={composer === 'meetup'}
        conversationId={conversation.id}
        productTitle={conversation.productTitle}
        onSent={() => {
          setSuggestedTime(undefined);
          afterRichSend();
        }}
        onClose={() => {
          setSuggestedTime(undefined);
          setComposer(null);
        }}
      />

      <ReportModal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        targetType="user"
        targetId={conversation.otherUser.id}
      />
    </div>
  );
};
