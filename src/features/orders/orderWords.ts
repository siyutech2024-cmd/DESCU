import type { Language, Order } from '@/types';
import { sellerNetOfOrder } from '@/lib/pricing';
import { cancelWay } from '../../../api/_lib/domain/orderStatus';
import { MORE_TIMES } from '../../../api/_lib/domain/deadlines';
import { dayOf, sayEvent, type CloseReason } from '../../../api/_lib/domain/orderEvents';
import { CLOSED_STATUSES, isAhead } from './orderActions';

/**
 * An order in the words of whoever looks at it: one question, what happens by itself if nobody answers, and what can be done.
 * Pure, so a test can walk through every state and see that nobody is left without a way on.
 */
export type OrderDeed =
    | 'pay' | 'ship' | 'track' | 'have' | 'gave' | 'late' | 'propose' | 'accept' | 'map' | 'missed'
    | 'cancel' | 'returned' | 'handed' | 'report' | 'chat' | 'rate' | 'account';
export interface OrderNow {
    ask: string;
    note: string;
    /** The likeliest answer, the other one, and what is needed less often. */
    yes?: [OrderDeed, string];
    no?: [OrderDeed, string];
    more: [OrderDeed, string][];
}
export interface OrderWords {
    c: (es: string, en: string, zh: string) => string;
    language: Language;
    locale: string;
    money: (n: number, currency?: string) => string;
    /** The other person. */
    other: string;
    /** The seller has not said where the money should go. */
    noAccount?: boolean;
}

/** "sábado 26 de diciembre, 17:00" */
export const whenOf = (iso: string, locale: string): string => new Date(iso).toLocaleString(locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
/** Ends a sentence once: Spanish times end in "p.m." already. */
const stop = (s: string): string => (/[.。]$/.test(s) ? s : `${s}.`);
/** Waiting for an answer to a suggested place and time that has not passed. */
export const proposalOf = (o: Order) => (o.meetup_proposal && Date.parse(o.meetup_proposal.time) > Date.now() && !o.buyer_confirmed_at && !o.seller_confirmed_at ? o.meetup_proposal : null);

const BEFORE = ['paid', 'escrow_held', 'meetup_arranged'];

export const orderNow = (order: Order, userId: string, w: OrderWords): OrderNow => {
    const { c, language, locale, money, other } = w;
    const buying = order.buyer_id === userId, online = order.payment_method === 'online', ships = order.order_type === 'shipping';
    const total = money(Number(order.total_amount) || 0, order.currency), net = money(sellerNetOfOrder(order).net, order.currency);
    const day = dayOf(order.closes_at, language);
    /** A sentence with the date, or nothing for orders that never end by themselves. */
    const by = (es: string, en: string, zh: string) => (day ? c(es, en, zh) : '');
    const cancellable = 'way' in cancelWay(order, userId);
    const cancel = (label = c('Cancelar', 'Cancel', '取消订单')): [OrderDeed, string][] => (cancellable ? [['cancel', label]] : []);
    const chat: [OrderDeed, string] = ['chat', c('Escribirle', 'Write to them', '联系对方')];
    const report: [OrderDeed, string] = ['report', c('Tengo un problema', 'I have a problem', '有问题')];
    const have: [OrderDeed, string] = ['have', online ? c('Ya lo tengo', 'I have it', '我拿到了') : c('Ya lo tengo y pagué', 'I have it and paid', '拿到了，钱也付了')];
    const gave: [OrderDeed, string] = ['gave', online ? c('Ya lo entregué', 'I handed it over', '已经交货') : c('Ya lo entregué y cobré', 'Handed over and paid', '交货了，钱也收了')];
    const done = buying ? have : gave;
    const closing = online ? by(` Si nadie contesta, lo revisa DESCU el ${day}.`, ` Without an answer DESCU looks into it on ${day}.`, `没人回答的话，${day}由平台核实。`)
        : by(` Si nadie contesta, el pedido se cierra el ${day}.`, ` Without an answer the order closes on ${day}.`, `没人回答的话，${day}自动关闭。`);

    if (CLOSED_STATUSES.includes(order.status)) {
        const event = order.status === 'completed_pending_payout' ? 'completed' : order.status as 'completed' | 'cancelled' | 'refunded';
        const said = sayEvent(event, buying ? 'buyer' : 'seller', language, {
            orderType: order.order_type, paymentMethod: order.payment_method, currency: order.currency, amount: Number(order.total_amount) || null,
            net: online ? sellerNetOfOrder(order).net : null, reason: order.closed_reason as CloseReason | null, noAccount: event === 'completed' && !buying && online && !!w.noAccount,
        });
        const finished = event === 'completed';
        return {
            ask: `${said.title}${language === 'zh' ? '。' : '.'}`, note: said.text, more: [chat],
            ...(finished && !buying && online && w.noAccount ? { yes: ['account', c('Agregar mi cuenta', 'Add my account', '填收款账户')] } : finished ? { yes: ['rate', c(`Calificar a ${other}`, `Rate ${other}`, `评价 ${other}`)] } : {}),
        };
    }
    if (order.status === 'disputed') {
        return {
            ask: c('DESCU lo está revisando.', 'DESCU is looking into it.', '平台正在核实。'), more: [], yes: chat,
            note: `${online ? c('El pago queda guardado mientras tanto. ', 'The payment stays on hold meanwhile. ', '这期间钱先保管着。') : ''}${c('Si hace falta algo más, te escribimos.', 'We write to you if we need anything else.', '需要补充时会联系你。')}`,
        };
    }
    if (order.status === 'pending_payment' && online) {
        const until = order.closes_at ? whenOf(order.closes_at, locale) : '';
        if (!buying) return { ask: c('Todavía no pagan.', 'Not paid yet.', '买家还没付款。'), note: c('No lo entregues aún.', 'Do not hand it over yet.', '先不要交货。'), yes: chat, more: [] };
        return {
            ask: c('Falta tu pago.', 'Your payment is missing.', '还没付款。'),
            note: `${c('No se ha cobrado nada. Mientras no pagues, otra persona puede comprarlo.', 'Nothing has been charged. Until you pay, somebody else can buy it.', '目前没有扣款。付款之前，别人也可以买走。')}${until && c(stop(` Se cierra solo el ${until}`), ` It closes by itself on ${until}.`, `${until}自动关闭。`)}`,
            yes: ['pay', c(`Pagar ${total}`, `Pay ${total}`, `付款 ${total}`)], no: cancel()[0], more: [],
        };
    }
    if (order.cancel_asked_at) {
        return buying ? {
            ask: c('Pediste cancelar.', 'You asked to cancel.', '你申请了取消。'),
            note: `${c(`Le preguntamos a ${other} si ya te lo entregó.`, `We asked ${other} whether you already have it.`, `已经问 ${other} 有没有交货。`)}${by(` Si no contesta, el ${day} te devolvemos ${total}.`, ` Without an answer you get ${total} back on ${day}.`, `没回答的话，${day}退给你 ${total}。`)}`,
            yes: chat, no: have, more: [],
        } : {
            ask: c(`${other} quiere cancelar. ¿Ya se lo entregaste?`, `${other} wants to cancel. Did you hand it over?`, `${other} 想取消，你已经交货了吗？`),
            note: `${c('Si no, se le devuelve el dinero y tu anuncio vuelve a la venta.', 'If not, they get their money back and your listing goes back on sale.', '没有的话，钱退给他，商品重新上架。')}${by(` Sin respuesta, se devuelve el ${day}.`, ` Without an answer it goes back on ${day}.`, `不回答的话，${day}自动退款。`)}`,
            yes: ['returned', c('No, que se le devuelva', 'No, give it back', '还没有，退款给他')], no: ['handed', c('Sí, ya se lo di', 'Yes, they have it', '已经给他了')], more: [chat],
        };
    }

    if (ships) {
        const sent = order.status === 'shipped' || order.status === 'delivered', carrier = order.shipping_carrier && order.shipping_carrier !== 'Other' ? order.shipping_carrier : '';
        const track: [OrderDeed, string][] = order.tracking_number ? [['track', c('Rastrear', 'Track it', '查快递')]] : [];
        if (!sent) {
            return buying ? {
                ask: c(`Pagado. Falta que ${other} lo envíe.`, `Paid. ${other} still has to ship it.`, `已付款，等 ${other} 寄出。`),
                note: day ? c(`Si no sale a más tardar el ${day}, te devolvemos ${total} completos.`, `If it is not sent by ${day}, you get all of ${total} back.`, `最晚${day}寄出，否则全额退给你 ${total}。`) : c('Guardamos tu dinero hasta que confirmes que llegó.', 'We hold your money until you confirm it arrived.', '钱由平台保管，你确认收货后才给卖家。'),
                yes: chat, no: cancel()[0], more: [report],
            } : {
                ask: c(`${other} ya pagó: toca enviarlo.`, `${other} has paid: time to ship it.`, `${other} 付款了，该寄了。`),
                note: `${by(`Si no sale a más tardar el ${day}, se le devuelve el dinero. `, `If it is not sent by ${day}, they get their money back. `, `最晚${day}寄出，否则自动退款。`)}${c(`Te tocan ${net} cuando confirme que llegó.`, `You get ${net} when they confirm it arrived.`, `对方确认收货后，你收到 ${net}。`)}`,
                yes: ['ship', c('Ya lo envié', 'I sent it', '已寄出，填单号')], no: cancel(c('No puedo enviarlo', "I can't ship it", '寄不了'))[0], more: [chat],
            };
        }
        if (buying) {
            return {
                ask: carrier ? c(`Va en camino con ${carrier}.`, `On its way with ${carrier}.`, `在路上，${carrier} 派送。`) : c('Va en camino.', 'On its way.', '在路上。'),
                note: `${c('Confirma cuando lo tengas.', 'Confirm when you have it.', '收到后再点确认。')}${by(` Si no reportas nada a más tardar el ${day}, el dinero pasa a ${other}.`, ` If you report nothing by ${day}, the money goes to ${other}.`, `到${day}没说有问题，钱就自动给 ${other}。`)}`,
                yes: have, ...((Number(order.more_time) || 0) < MORE_TIMES ? { no: ['late', c('Todavía no llega', 'Not here yet', '还没到')], more: [chat, report] } : { no: report, more: [chat] }),
            };
        }
        return {
            ask: Number(order.more_time) > 0 ? c(`${other} dice que todavía no llega.`, `${other} says it is not here yet.`, `${other} 说还没收到。`) : c('Va en camino.', 'On its way.', '已寄出，在路上。'),
            note: `${Number(order.more_time) > 0 ? c('Revisa la guía con la paquetería. ', 'Check the parcel with the carrier. ', '请去快递那里查一下。') : ''}${day ? c(`Te tocan ${net} cuando confirme, o el ${day} si no reporta nada.`, `You get ${net} when they confirm, or on ${day} if they report nothing.`, `对方确认后你收到 ${net}；没有提出问题的话，${day}自动给你。`) : c(`Te tocan ${net} cuando confirme que llegó.`, `You get ${net} when they confirm it arrived.`, `对方确认收货后，你收到 ${net}。`)}`,
            yes: track[0] ?? chat, no: track.length > 0 ? chat : undefined, more: [report],
        };
    }

    // In person.
    const mine = buying ? order.buyer_confirmed_at : order.seller_confirmed_at, theirs = buying ? order.seller_confirmed_at : order.buyer_confirmed_at;
    if (BEFORE.includes(order.status) && theirs && !mine) {
        return {
            ask: buying ? c(`${other} dice que ya te lo entregó.`, `${other} says you have it.`, `${other} 说已经交给你了。`) : c(`${other} dice que ya lo tiene.`, `${other} says they have it.`, `${other} 说已经拿到了。`),
            note: buying && online ? `${c(`Si es así, confírmalo y le pagamos.`, 'If so, confirm it and we pay them.', '拿到了请确认，钱就给卖家。')}${by(` Si nadie contesta, lo revisa DESCU el ${day}.`, ` Without an answer DESCU looks into it on ${day}.`, `没人回答的话，${day}由平台核实。`)}`
                : c('Si no contestas en 2 días, se cierra solo.', 'It closes by itself if you do not answer in 2 days.', '2 天内不回答，订单自动完成。'),
            yes: done, no: ['report', buying ? c('No lo tengo', "I don't have it", '没拿到') : c('No es así', "That's not so", '不是这样')], more: [chat],
        };
    }
    if (BEFORE.includes(order.status) && mine) {
        return {
            ask: c(`Falta que confirme ${other}.`, `Waiting for ${other} to confirm.`, `等 ${other} 确认。`),
            note: online && !buying ? `${c(`Te pagamos ${net} cuando confirme.`, `You get ${net} when they confirm.`, `对方确认后，你收到 ${net}。`)}${by(` Si no contesta, lo revisa DESCU el ${day}.`, ` Without an answer DESCU looks into it on ${day}.`, `没回答的话，${day}由平台核实。`)}`
                : c('Si no contesta en 2 días, se cierra solo.', 'It closes by itself without an answer in 2 days.', '2 天内没回答，订单自动完成。'),
            yes: chat, more: [report],
        };
    }
    const p = proposalOf(order);
    const met: [OrderDeed, string][] = BEFORE.includes(order.status) ? [done] : [];
    if (p && p.by !== userId) {
        return { ask: c(stop(`${other} propone el ${whenOf(p.time, locale)}`), `${other} suggests ${whenOf(p.time, locale)}.`, `${other} 提议${whenOf(p.time, locale)}见面。`), note: p.location, yes: ['accept', c('Aceptar', 'Accept', '同意')], no: ['propose', c('Proponer otra', 'Suggest another', '换一个')], more: [chat, ...cancel()] };
    }
    if (p) {
        return { ask: c(`Falta que ${other} acepte tu propuesta.`, `${other} still has to accept.`, `等 ${other} 同意你提的时间。`), note: `${whenOf(p.time, locale)}, ${p.location}`, yes: chat, no: ['propose', c('Cambiarla', 'Change it', '修改')], more: cancel() };
    }
    if (order.meetup_location || order.status === 'meetup_arranged') {
        const place = order.meetup_location ?? '';
        if (isAhead(order)) {
            return {
                ask: c(stop(`Se ven el ${whenOf(order.meetup_time!, locale)}`), `You meet on ${whenOf(order.meetup_time!, locale)}.`, `${whenOf(order.meetup_time!, locale)}见面。`),
                note: buying ? (online ? c('Revísalo bien antes de confirmar.', 'Check it well before you confirm.', '验好货再点确认。') : c('Revísalo bien antes de pagar.', 'Check it well before you pay.', '验好货再付钱。')) : (online ? c('Ya está pagado: te toca tu dinero cuando confirme.', 'It is paid: you get your money when they confirm.', '已经付款，对方确认后钱给你。') : c('Te paga en efectivo al recibirlo.', 'They pay in cash when they get it.', '见面收现金。')),
                yes: place ? ['map', c('Cómo llegar', 'Directions', '怎么去')] : chat, no: ['propose', c('Cambiar cita', 'Change it', '改时间')], more: [done, ...(place ? [chat] : []), ...cancel()],
            };
        }
        return {
            ask: c('¿Ya se vieron?', 'Did you meet?', '见到面了吗？'),
            note: `${buying && online ? c('Al confirmar, le pagamos al vendedor.', 'When you confirm, we pay the seller.', '你确认后，钱就给卖家。') : ''}${closing}`.trim(),
            yes: done, no: ['missed', c('No nos vimos', "We didn't meet", '没见成')], more: [chat],
        };
    }
    return {
        ask: c('Acuerden lugar y hora.', 'Agree on a place and time.', '约个时间和地点。'),
        note: `${online ? (buying ? c('Guardamos tu dinero hasta que confirmes que lo tienes.', 'We hold your money until you confirm you have it.', '钱由平台保管，你确认拿到后才给卖家。') : c(`Ya está pagado: te tocan ${net} cuando confirme que lo tiene.`, `It is paid: you get ${net} when they confirm they have it.`, `已经付款，对方确认拿到后你收到 ${net}。`)) : (buying ? c('Pagas en efectivo al recibirlo.', 'You pay in cash when you get it.', '拿到货再付现金。') : c('Te paga en efectivo al recibirlo.', 'They pay in cash when they get it.', '见面收现金。'))}${online ? by(` Si no lo acuerdan, lo revisa DESCU el ${day}.`, ` Without a date DESCU looks into it on ${day}.`, `一直没约的话，${day}由平台核实。`) : by(` Si no lo acuerdan, se cierra el ${day}.`, ` Without a date it closes on ${day}.`, `一直没约的话，${day}自动关闭。`)}`,
        yes: ['propose', c('Proponer cita', 'Suggest a meetup', '约时间地点')], no: chat, more: [...met, ...cancel()],
    };
};

/** One line for the rows of what is over. */
export const endedLine = (order: Order, userId: string, w: Pick<OrderWords, 'c'>): string => {
    const { c } = w, buying = order.buyer_id === userId;
    switch (order.status) {
        case 'completed':
        case 'completed_pending_payout': return buying ? c('Comprado', 'Bought', '已完成') : c('Vendido', 'Sold', '已完成');
        case 'cancelled': return c('Cancelado', 'Cancelled', '已取消');
        case 'refunded': return order.payment_method === 'online' ? c('Dinero devuelto', 'Money returned', '已退款') : c('Cerrado', 'Closed', '已关闭');
        default: return c('Sin movimiento', 'Nothing happened', '很久没动静');
    }
};
