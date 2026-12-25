import type { ConversationLastMessage, Language, Order } from '@/types';
import { isAhead, isEnded, nextStep } from '@/features/orders/orderActions';
import { isOrderEvent, sayEvent, type EventFacts } from '../../../api/_lib/domain/orderEvents';
import type { ChatEnd } from './chatState';
import type { RowChat } from './chatRows';

/** What the list says about a chat. Pure, so it can be tested without a page. */
export interface Words {
    c: (es: string, en: string, zh: string) => string;
    t: (key: string) => string;
    language: Language;
    locale: string;
    money: (n: number, currency?: string) => string;
}

const parse = (raw: string | undefined): Record<string, any> | null => {
    try {
        const v: unknown = raw ? JSON.parse(raw) : null;
        return v && typeof v === 'object' ? v as Record<string, any> : null;
    } catch {
        return null;
    }
};

/** The last message in one line; a card says what happened, not that something did. */
export const previewText = (msg: ConversationLastMessage, role: 'buyer' | 'seller', { c, t, language, money }: Words, currency = 'MXN'): string => {
    const card = parse(msg.content);
    switch (msg.messageType) {
        case 'image':
        case 'images': return t('chat.preview.image');
        case 'location': return card?.name || card?.label ? `${t('chat.preview.location')}: ${card.name || card.label}` : t('chat.preview.location');
        case 'price_negotiation':
        case 'price_negotiation_response': {
            const price = Number(card?.finalPrice ?? card?.counterPrice ?? card?.proposedPrice);
            if (!(price > 0)) return t('chat.preview.offer');
            const m = money(price, currency);
            return card!.status === 'accepted' ? c(`Precio acordado: ${m}`, `Price agreed: ${m}`, `价格谈好了：${m}`)
                : card!.status === 'rejected' ? c('Oferta rechazada', 'Offer declined', '出价没被接受')
                : card!.status === 'expired' ? c(`Venció la oferta de ${m}`, `The offer of ${m} ended`, `${m} 的出价已失效`)
                : card!.status === 'countered' ? c(`Contraoferta: ${m}`, `Counter-offer: ${m}`, `还价 ${m}`)
                : c(`Oferta: ${m}`, `Offer: ${m}`, `出价 ${m}`);
        }
        case 'order_status': {
            const event = card?.eventType ?? card?.status;
            return isOrderEvent(event) ? sayEvent(event, role, language, card as EventFacts).title : t('chat.preview.order_update');
        }
        case 'meetup_time':
        case 'meetup': return t('chat.preview.meetup');
        default: return msg.text || t('chat.no_msgs');
    }
};

/** "14:05" today, "lun" this week, "4 sep" otherwise. */
export const shortTime = (ms: number, locale: string, now = new Date()): string => {
    if (!ms) return '';
    const d = new Date(ms);
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    if (now.getTime() - ms < 6 * 86_400_000) return d.toLocaleDateString(locale, { weekday: 'short' });
    return d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
};
const meetAt = (iso: string, locale: string): string => new Date(iso).toLocaleString(locale, { weekday: 'short', hour: '2-digit', minute: '2-digit' });

/** Pink when it is this person's turn, grey when it only says how things stand. */
export interface ChatTag { text: string; hot: boolean }
const hot = (text: string): ChatTag => ({ text, hot: true });
const calm = (text: string): ChatTag => ({ text, hot: false });

const orderTag = (order: Order, userId: string, { c, locale }: Words): ChatTag => {
    switch (nextStep(order, userId)) {
        case 'pay': return hot(c('Falta tu pago', 'Your payment is missing', '等你付款'));
        case 'ship': return hot(c('Pagado: envíalo', 'Paid: ship it', '已付款，等你寄出'));
        case 'proposal': return hot(c('Te propone una cita', 'Suggests a meetup', '约你见面'));
        case 'arrange': return hot(c('Acuerden cita', 'Agree on a meetup', '约个时间'));
        case 'receive': return hot(c('¿Ya llegó?', 'Has it arrived?', '收到了吗？'));
        case 'cancel': return hot(c('Quiere cancelar', 'Wants to cancel', '想取消'));
        case 'meet': return isAhead(order) ? calm(c(`Cita: ${meetAt(order.meetup_time!, locale)}`, `Meet: ${meetAt(order.meetup_time!, locale)}`, `${meetAt(order.meetup_time!, locale)}见面`)) : hot(c('¿Se vieron?', 'Did you meet?', '见到面了吗？'));
    }
    const buying = order.buyer_id === userId;
    if (order.status === 'disputed') return calm(c('En revisión', 'Being checked', '平台核实中'));
    if (order.cancel_asked_at) return calm(c('Pediste cancelar', 'You asked to cancel', '已申请取消'));
    if (order.status === 'shipped' || order.status === 'delivered') return calm(c('Va en camino', 'On its way', '已寄出'));
    if (order.status === 'pending_payment') return calm(c('Sin pagar', 'Not paid', '未付款'));
    if (order.order_type === 'shipping') return calm(c('Pagado, falta el envío', 'Paid, to be shipped', '已付款，待寄出'));
    if (order.buyer_confirmed_at || order.seller_confirmed_at) return calm(c('Falta que confirme', 'Waiting for the other one', '等对方确认'));
    return calm(buying ? c('Lo apartaste', 'You ordered it', '已下单') : c('Te lo apartaron', 'They ordered it', '对方已下单'));
};

/** What stands out about one person in the list: the deal, then the offer, then a question without an answer. */
export const chatTag = ({ chat, order, ended }: RowChat, userId: string, words: Words): ChatTag | null => {
    if (ended) return null;
    const { c, money } = words, selling = chat.sellerId === userId;
    if (order && !isEnded(order)) return orderTag(order, userId, words);
    const o = chat.offer;
    if (o && !o.over) {
        const m = (n: number) => money(n, chat.product?.currency);
        if (o.status === 'pending') return selling ? hot(c(`Ofrece ${m(o.price)}`, `Offers ${m(o.price)}`, `出价 ${m(o.price)}`)) : calm(c(`Ofreciste ${m(o.price)}`, `You offered ${m(o.price)}`, `你出价 ${m(o.price)}`));
        if (o.status === 'countered' && o.counter) return selling ? calm(c(`Propusiste ${m(o.counter)}`, `You suggested ${m(o.counter)}`, `你还价 ${m(o.counter)}`)) : hot(c(`Lo deja en ${m(o.counter)}`, `Would take ${m(o.counter)}`, `卖家还价 ${m(o.counter)}`));
        if (o.status === 'accepted') return calm(c(`Acordado: ${m(o.price)}`, `Agreed: ${m(o.price)}`, `谈好 ${m(o.price)}`));
    }
    return selling && isUnanswered(chat, userId) && !chat.unreadCount ? calm(c('Sin contestar', 'Not answered', '你还没回')) : null;
};

/** The other person said the last word, and it was a person's. */
export const isUnanswered = (chat: RowChat['chat'], userId: string): boolean =>
    !!chat.lastMessage && chat.lastMessage.senderId !== userId && chat.lastMessage.senderId !== 'system' && chat.lastMessage.messageType !== 'order_status';

export const whyEnded = (end: ChatEnd, { c }: Words): string => ({
    hidden: c('Lo ocultaste', 'You hid it', '你隐藏的'),
    done: c('Trato cerrado', 'Deal closed', '已成交'),
    cancelled: c('Se canceló', 'Cancelled', '已取消'),
    refunded: c('Se devolvió el dinero', 'Money returned', '已退款'),
    sold: c('Ya se vendió', 'Already sold', '已卖出'),
    gone: c('Ya no está publicado', 'No longer listed', '商品下架了'),
    quiet: c('Un mes sin mensajes', 'A month without messages', '30 天没有消息'),
    empty: c('Sin mensajes', 'No messages', '没有消息'),
})[end];
