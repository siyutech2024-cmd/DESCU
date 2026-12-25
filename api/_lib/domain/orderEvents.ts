import { isTerminal } from './orderStatus.js';

/**
 * Everything that can happen to an order, in the words of whoever reads it. One place for the card in the chat, the notice
 * behind the bell, the notification on the phone and the e-mail, so all of them say the same.
 */
export type EventLang = 'es' | 'en' | 'zh';
export type EventRole = 'buyer' | 'seller';
/** Spanish, English, Chinese. */
type Said = readonly [string, string, string];

/** What a sentence can mention. All of it may be missing: cards from earlier versions carry less. */
export interface EventFacts {
    orderType?: string | null;
    paymentMethod?: string | null;
    currency?: string | null;
    /** What the buyer pays or gets back. */
    amount?: number | null;
    /** What the seller gets. */
    net?: number | null;
    /** When something happens by itself (ISO). */
    until?: string | null;
    reason?: string | null;
    location?: string | null;
    time?: string | null;
    /** The time zone in which `time` is said; without one, that of central Mexico. */
    zone?: string | null;
    carrier?: string | null;
    trackingNumber?: string | null;
    /** The seller has not said where the money should go. */
    noAccount?: boolean;
}
interface Facts extends EventFacts { online: boolean; ships: boolean; sum: string; seat: string; day: string; lang: EventLang; role: EventRole }

interface OrderEvent {
    title: Said | ((f: Facts) => Said);
    buyer: Said | ((f: Facts) => Said);
    seller: Said | ((f: Facts) => Said);
    /** Who is told by the bell and the phone; whoever did it knows already and is left out. */
    tell: readonly EventRole[];
    /** Who also gets an e-mail: only what needs them, or money. */
    mail: readonly EventRole[];
    /** A mail goes to this person even if they did it themselves (a receipt). */
    receipt?: EventRole;
    /** Not shown as a card in the chat: it concerns one of the two. */
    quiet?: true;
}

const BOTH = ['buyer', 'seller'] as const;
const BUYER = ['buyer'] as const;
const SELLER = ['seller'] as const;
const NOBODY = [] as const;

/** Why an order was closed, or the money went back (`orders.closed_reason`). */
export type CloseReason = 'buyer' | 'seller' | 'unpaid' | 'replaced' | 'sold' | 'no_meetup' | 'not_shipped' | 'cancel_unanswered' | 'late' | 'admin';

const account: Said = [' Falta tu cuenta para depositarte: agrégala en tus pedidos.', ' We still need your bank account to pay you: add it in your orders.', '还没填收款账户，请在订单里填好，钱才能打给你。'];
const plus = (a: Said, b: Said, when: unknown): Said => (when ? [a[0] + b[0], a[1] + b[1], a[2] + b[2]] : a);

export const ORDER_EVENTS = {
    created: {
        title: f => (f.role === 'seller' ? ['Lo quieren comprar', 'Somebody wants to buy it', '有人要买'] : ['Pedido hecho', 'Order placed', '已下单']),
        buyer: ['Acuerden aquí lugar y hora. Pagas cuando lo tengas.', 'Agree on a place and time here. You pay when you get it.', '在这里约时间地点，拿到货再付钱。'],
        seller: ['Paga en efectivo al recibirlo. Propón lugar y hora.', 'Pays in cash on receipt. Suggest a place and time.', '见面付现金，约个时间地点吧。'],
        tell: SELLER, mail: SELLER,
    },
    paid: {
        title: ['Pago recibido', 'Payment received', '已收到付款'],
        buyer: f => f.ships
            ? [`Guardamos tu pago de ${f.sum} hasta que confirmes que llegó.${f.day && ` Si no lo envían a más tardar el ${f.day}, te lo devolvemos completo.`}`, `We hold your payment of ${f.sum} until you confirm it arrived.${f.day && ` If it is not sent by ${f.day}, you get all of it back.`}`, `${f.sum} 由平台保管，你确认收货后才给卖家。${f.day && `最晚${f.day}寄出，否则全额退款。`}`]
            : [`Guardamos tu pago de ${f.sum} hasta que confirmes que lo recibiste. Acuerden lugar y hora.`, `We hold your payment of ${f.sum} until you confirm you have it. Agree on a place and time.`, `${f.sum} 由平台保管，你确认收货后才给卖家。约个时间地点吧。`],
        seller: f => plus(f.ships
            ? [`Ya está pagado: envíalo${f.day && ` a más tardar el ${f.day}`} y agrega la guía. Si no sale a tiempo, se devuelve el dinero.`, `It is paid: ship it${f.day && ` by ${f.day}`} and add the tracking number. If it does not leave in time, the money goes back.`, `买家已付款，请${f.day && `最晚在${f.day}`}寄出并填上单号。逾期没寄会自动退款。`]
            : ['Ya está pagado: acuerden lugar y hora. Te toca tu dinero cuando confirme que lo recibió.', 'It is paid: agree on a place and time. You get your money once they confirm they have it.', '买家已付款，约个时间地点。对方确认收货后钱给你。'], account, f.noAccount),
        tell: SELLER, mail: SELLER, receipt: 'buyer',
    },
    escrow_held: {
        title: ['Pago recibido', 'Payment received', '已收到付款'],
        buyer: ['Guardamos tu pago hasta que confirmes que lo recibiste.', 'We hold your payment until you confirm you have it.', '款项由平台保管，你确认收货后才给卖家。'],
        seller: ['Ya está pagado: envíalo o acuerden la cita.', 'It is paid: ship it or agree on a meetup.', '买家已付款，请寄出或约见面。'],
        tell: SELLER, mail: SELLER, receipt: 'buyer',
    },
    shipped: {
        title: ['Va en camino', 'On its way', '已寄出'],
        buyer: f => [`${f.carrier ? `Lo mandaron por ${f.carrier}` : 'Ya lo mandaron'}${f.trackingNumber ? `, guía ${f.trackingNumber}` : ''}. Confirma cuando lo tengas.`, `${f.carrier ? `Sent with ${f.carrier}` : 'It was sent'}${f.trackingNumber ? `, tracking ${f.trackingNumber}` : ''}. Confirm when you have it.`, `${f.carrier ? `由 ${f.carrier} 派送` : '卖家已寄出'}${f.trackingNumber ? `，单号 ${f.trackingNumber}` : ''}。收到后请确认。`],
        seller: f => [`Te toca tu dinero cuando confirme que llegó${f.day && `, o el ${f.day} si no reporta nada`}.`, `You get your money when they confirm it arrived${f.day && `, or on ${f.day} if they report nothing`}.`, `对方确认收货后钱给你${f.day && `；没有提出问题的话，${f.day}自动给你`}。`],
        tell: BUYER, mail: BUYER,
    },
    more_time: {
        title: ['Todavía no llega', 'Not here yet', '还没收到'],
        buyer: f => [`Seguimos guardando el dinero${f.day && ` hasta el ${f.day}`}. Si no aparece, repórtalo antes.`, `We keep holding the money${f.day && ` until ${f.day}`}. If it does not turn up, report it before then.`, `钱继续由平台保管${f.day && `到${f.day}`}。还是没到的话，请在那之前告诉我们。`],
        seller: f => [`Dice que no ha llegado. Revisa la guía con la paquetería.${f.day && ` Si no reporta nada, el dinero es tuyo el ${f.day}.`}`, `They say it has not arrived. Check the parcel with the carrier.${f.day && ` If they report nothing, the money is yours on ${f.day}.`}`, `对方说还没收到，请去快递那里查一下。${f.day && `没有提出问题的话，${f.day}钱给你。`}`],
        tell: SELLER, mail: SELLER,
    },
    meetup_proposed: {
        title: ['Te proponen verse', 'They suggest a meetup', '对方约你见面'],
        buyer: f => [`${f.seat || 'Revisa el lugar y la hora'}. Acepta o propón otro.`, `${f.seat || 'Check the place and time'}. Accept it or suggest another.`, `${f.seat || '看看时间和地点'}。同意，或者换一个。`],
        seller: f => [`${f.seat || 'Revisa el lugar y la hora'}. Acepta o propón otro.`, `${f.seat || 'Check the place and time'}. Accept it or suggest another.`, `${f.seat || '看看时间和地点'}。同意，或者换一个。`],
        tell: BOTH, mail: BOTH, quiet: true,
    },
    meetup_arranged: {
        title: ['Cita acordada', 'Meetup agreed', '约好了'],
        buyer: f => [`${f.seat || 'Ya hay lugar y hora'}. Revísalo bien antes de confirmar.`, `${f.seat || 'Place and time are set'}. Check it well before you confirm.`, `${f.seat || '时间地点已定'}。验好货再确认。`],
        seller: f => [`${f.seat || 'Ya hay lugar y hora'}. Confirma cuando lo entregues.`, `${f.seat || 'Place and time are set'}. Confirm when you hand it over.`, `${f.seat || '时间地点已定'}。交货后请确认。`],
        tell: BOTH, mail: BOTH,
    },
    arrange_reminder: {
        title: ['¿Cuándo se ven?', 'When do you meet?', '什么时候见面？'],
        buyer: f => [`Todavía no acuerdan lugar y hora. Propón uno, o cancela.${f.day && ` El pedido se cierra el ${f.day}.`}`, `No place and time yet. Suggest one, or cancel.${f.day && ` The order closes on ${f.day}.`}`, `还没约好时间地点。提一个，或者取消。${f.day && `${f.day}会自动关闭。`}`],
        seller: f => [`Todavía no acuerdan lugar y hora. Propón uno, o cancela.${f.day && ` El pedido se cierra el ${f.day}.`}`, `No place and time yet. Suggest one, or cancel.${f.day && ` The order closes on ${f.day}.`}`, `还没约好时间地点。提一个，或者取消。${f.day && `${f.day}会自动关闭。`}`],
        tell: BOTH, mail: BOTH,
    },
    meetup_check: {
        title: ['¿Se vieron?', 'Did you meet?', '见到面了吗？'],
        buyer: f => [`Confirma si ya lo tienes. Si no se vieron, acuerden otra hora o cancela.${f.day && ` Sin respuesta, se cierra el ${f.day}.`}`, `Confirm if you have it. If you did not meet, agree on another time or cancel.${f.day && ` Without an answer it closes on ${f.day}.`}`, `拿到了就确认。没见成就换个时间，或者取消。${f.day && `没人回答的话，${f.day}关闭。`}`],
        seller: f => [`Confirma si ya lo entregaste. Si no se vieron, acuerden otra hora o cancela.${f.day && ` Sin respuesta, se cierra el ${f.day}.`}`, `Confirm if you handed it over. If you did not meet, agree on another time or cancel.${f.day && ` Without an answer it closes on ${f.day}.`}`, `交货了就确认。没见成就换个时间，或者取消。${f.day && `没人回答的话，${f.day}关闭。`}`],
        tell: BOTH, mail: BOTH,
    },
    buyer_confirmed: {
        title: ['El comprador confirmó', 'The buyer confirmed', '买家已确认'],
        buyer: ['Falta que confirme el vendedor. Si no responde, se cierra solo en 2 días.', 'Waiting for the seller. Without an answer it closes by itself in 2 days.', '等卖家确认。没回应的话，2 天后自动完成。'],
        seller: ['Dice que ya lo tiene. Confirma tú también.', 'They say they have it. Confirm it too.', '对方说已经拿到了，请你也确认。'],
        tell: SELLER, mail: NOBODY,
    },
    seller_confirmed: {
        title: ['El vendedor confirmó', 'The seller confirmed', '卖家已确认'],
        buyer: ['Dice que ya te lo entregó. Confirma si lo tienes; si no, repórtalo.', 'They say they handed it over. Confirm if you have it; if not, report it.', '对方说已经交给你了。拿到了请确认，没拿到请告诉我们。'],
        seller: ['Falta que confirme el comprador.', 'Waiting for the buyer.', '等买家确认。'],
        tell: BUYER, mail: BUYER,
    },
    completed: {
        title: ['Trato cerrado', 'Deal closed', '交易完成'],
        buyer: ['Gracias por tu compra. ¿Cómo te fue con el vendedor? Califícalo.', 'Thanks for your purchase. How was the seller? Leave a rating.', '谢谢购买。卖家怎么样？给个评价吧。'],
        seller: f => plus(f.online
            ? [`Vamos a depositarte${f.net ? ` ${money(f.net, f.currency)}` : ' tu dinero'}.`, `We are going to pay you${f.net ? ` ${money(f.net, f.currency)}` : ''}.`, `${f.net ? `${money(f.net, f.currency)} ` : '货款'}会打到你的账户。`]
            : ['Listo. Califica al comprador.', 'Done. Rate the buyer.', '完成了，给买家评个分吧。'], account, f.online && f.noAccount),
        tell: BOTH, mail: SELLER,
    },
    account_reminder: {
        title: ['Falta tu cuenta', 'We need your account', '还没填收款账户'],
        buyer: ['', '', ''],
        seller: f => [`Tenemos${f.net ? ` ${money(f.net, f.currency)}` : ' dinero'} para ti. Dinos a qué cuenta depositarlo.`, `We have${f.net ? ` ${money(f.net, f.currency)}` : ' money'} for you. Tell us which account to pay it into.`, `${f.net ? `${money(f.net, f.currency)} ` : '货款'}在等你收，告诉我们打到哪个账户。`],
        tell: SELLER, mail: SELLER, quiet: true,
    },
    payout_sent: {
        title: ['Te depositamos', 'We paid you', '钱已打给你'],
        buyer: ['', '', ''],
        seller: f => [`${f.net ? `${money(f.net, f.currency)} van` : 'Tu dinero va'} a tu cuenta.`, `${f.net ? money(f.net, f.currency) : 'Your money'} is on its way to your account.`, `${f.net ? `${money(f.net, f.currency)} ` : '货款'}已转到你的账户。`],
        tell: SELLER, mail: SELLER, quiet: true,
    },
    cancel_asked: {
        title: f => (f.role === 'seller' ? ['Quiere cancelar', 'They want to cancel', '买家想取消'] : ['Pediste cancelar', 'You asked to cancel', '已申请取消']),
        buyer: f => [`Le preguntamos al vendedor si ya te lo entregó.${f.day && ` Si no contesta, el ${f.day} te devolvemos ${f.sum}.`}`, `We asked the seller whether you already have it.${f.day && ` Without an answer you get ${f.sum} back on ${f.day}.`}`, `已经问卖家有没有交货。${f.day && `没回答的话，${f.day}退给你 ${f.sum}。`}`],
        seller: f => [`¿Ya se lo entregaste? Si no, se le devuelve el dinero.${f.day && ` Sin respuesta, se devuelve el ${f.day}.`}`, `Did you hand it over? If not, they get their money back.${f.day && ` Without an answer it goes back on ${f.day}.`}`, `你已经交货了吗？没有的话就退款给他。${f.day && `不回答的话，${f.day}自动退款。`}`],
        tell: SELLER, mail: SELLER,
    },
    pay_reminder: {
        title: ['Falta tu pago', 'Your payment is missing', '还没付款'],
        buyer: ['Tu pedido se cierra hoy si no lo pagas. No se ha cobrado nada.', 'Your order closes today unless you pay. Nothing has been charged.', '今天不付款，订单就会关闭。目前没有扣款。'],
        seller: ['', '', ''],
        tell: BUYER, mail: BUYER, quiet: true,
    },
    ship_reminder: {
        title: ['Falta enviarlo', 'It still has to be shipped', '该寄出了'],
        buyer: ['Le recordamos al vendedor que lo envíe.', 'We reminded the seller to ship it.', '已提醒卖家寄出。'],
        seller: f => [`Ya está pagado. ${f.day ? `Si no sale a más tardar el ${f.day}, se devuelve el dinero.` : 'Envíalo y agrega la guía.'}`, `It is paid. ${f.day ? `If it is not sent by ${f.day}, the money goes back.` : 'Ship it and add the tracking number.'}`, `买家已付款。${f.day ? `最晚${f.day}寄出，否则自动退款。` : '请寄出并填上单号。'}`],
        tell: SELLER, mail: SELLER,
    },
    auto_release_reminder: {
        title: ['¿Ya te llegó?', 'Has it arrived?', '收到了吗？'],
        buyer: f => [`Confirma si ya lo tienes. ${f.day ? `Si no dices nada, el ${f.day} el dinero es del vendedor.` : 'En 2 días el dinero es del vendedor.'}`, `Confirm if you have it. ${f.day ? `If you say nothing, the money goes to the seller on ${f.day}.` : 'In 2 days the money goes to the seller.'}`, `收到了请确认。${f.day ? `没有提出问题的话，${f.day}钱自动给卖家。` : '2 天后钱自动给卖家。'}`],
        seller: ['Le recordamos al comprador que confirme.', 'We reminded the buyer to confirm.', '已提醒买家确认收货。'],
        tell: BUYER, mail: BUYER,
    },
    cancelled: {
        title: f => (f.reason === 'sold' ? ['Ya se vendió', 'Already sold', '已卖给别人'] : ['Pedido cancelado', 'Order cancelled', '订单已取消']),
        buyer: f => f.reason === 'unpaid' ? ['No llegó el pago y el pedido se cerró. No se cobró nada.', 'The payment did not arrive and the order was closed. Nothing was charged.', '没有收到付款，订单已关闭，没有扣款。']
            : f.reason === 'sold' ? ['El artículo se vendió a otra persona. No se cobró nada.', 'The item was sold to somebody else. Nothing was charged.', '这件卖给别人了，没有扣款。']
            : f.reason === 'no_meetup' ? ['Nadie confirmó que se vieran y el pedido se cerró.', 'Nobody confirmed the meetup and the order was closed.', '没人确认见过面，订单已自动关闭。']
            : f.reason === 'seller' ? ['Lo canceló el vendedor. No se cobró nada.', 'The seller cancelled it. Nothing was charged.', '卖家取消了，没有扣款。']
            : ['El pedido quedó cancelado. No se cobró nada.', 'The order was cancelled. Nothing was charged.', '订单已取消，没有扣款。'],
        seller: f => f.reason === 'no_meetup' ? ['Nadie confirmó que se vieran y el pedido se cerró. Tu anuncio sigue igual.', 'Nobody confirmed the meetup and the order was closed. Your listing stays as it is.', '没人确认见过面，订单已自动关闭，商品保持原样。']
            : f.reason === 'buyer' ? ['Lo canceló el comprador. No se lo entregues.', 'The buyer cancelled it. Do not hand it over.', '买家取消了，不用交货。']
            : f.reason === 'sold' ? ['Se cerró porque ya lo vendiste.', 'Closed because you sold it.', '你已经卖掉了，这单关闭。']
            : ['El pedido quedó cancelado.', 'The order was cancelled.', '订单已取消。'],
        tell: BOTH, mail: BOTH,
    },
    refunded: {
        // A deal in cash that support closed: no money of it was ever here.
        title: f => (f.online ? ['Dinero devuelto', 'Money returned', '已退款'] : ['Pedido cerrado', 'Order closed', '订单已关闭']),
        buyer: f => {
            if (!f.online) return ['DESCU lo revisó y cerró el pedido. El efectivo no pasa por DESCU: arréglenlo entre ustedes.', 'DESCU looked into it and closed the order. Cash does not go through DESCU: settle it between you.', '平台核实后关闭了订单。现金不经过平台，请你们自己结清。'];
            const why: Said = f.reason === 'not_shipped' ? ['No lo enviaron a tiempo. ', 'It was not sent in time. ', '卖家没有按时寄出。']
                : f.reason === 'seller' ? ['El vendedor no puede entregarlo. ', 'The seller cannot deliver it. ', '卖家交不了货。']
                : f.reason === 'sold' ? ['Alguien lo pagó justo antes. ', 'Somebody paid for it just before you. ', '刚好被别人先付款买走了。']
                : f.reason === 'late' ? ['El pedido ya estaba cerrado cuando llegó tu pago. ', 'The order was already closed when your payment arrived. ', '付款到账时订单已经关闭。'] : ['', '', ''];
            return plus(why, [`Te devolvemos ${f.sum} completos a tu tarjeta. El banco tarda de 5 a 10 días hábiles.`, `You get all of ${f.sum} back on your card. Banks take 5 to 10 business days.`, `${f.sum} 全额退回你的银行卡，银行一般要 5 到 10 个工作日。`], true);
        },
        seller: f => !f.online ? ['DESCU lo revisó y cerró el pedido.', 'DESCU looked into it and closed the order.', '平台核实后关闭了订单。']
            : f.reason === 'not_shipped' ? ['No salió a tiempo y se devolvió el dinero. Pausamos tu anuncio: reactívalo cuando puedas enviarlo.', 'It was not sent in time and the money went back. We paused your listing: put it back on sale when you can ship it.', '没有按时寄出，已退款给买家。商品已暂停，能寄的时候再重新上架。']
            : f.reason === 'buyer' || f.reason === 'cancel_unanswered' ? ['El comprador canceló y se le devolvió el dinero. No lo entregues.', 'The buyer cancelled and got the money back. Do not hand it over.', '买家取消了，钱已退给他，不要交货。']
            : f.reason === 'admin' ? ['DESCU lo revisó y devolvió el dinero al comprador. Pausamos tu anuncio: reactívalo cuando lo tengas.', 'DESCU looked into it and returned the money to the buyer. We paused your listing: put it back on sale when you have it.', '平台核实后，钱退给了买家。商品已暂停，东西回到你手上再重新上架。']
            : ['Se devolvió el dinero al comprador.', 'The money went back to the buyer.', '钱已退给买家。'],
        tell: BOTH, mail: BOTH, receipt: 'buyer',
    },
    disputed: {
        title: ['DESCU lo está revisando', 'DESCU is looking into it', '平台正在核实'],
        buyer: f => f.reason === 'no_confirmation' ? ['Nadie dijo si se vieron. Lo revisamos y el pago queda guardado mientras tanto.', 'Nobody said whether you met. We are looking into it and hold the payment meanwhile.', '没人说有没有见面。我们来核实，这期间钱先保管着。']
            : [`${f.online ? 'El pago queda guardado mientras tanto. ' : ''}Si hace falta algo más, te escribimos.`, `${f.online ? 'The payment stays on hold meanwhile. ' : ''}We write to you if we need anything else.`, `${f.online ? '这期间钱先保管着。' : ''}需要补充时会联系你。`],
        seller: f => f.reason === 'no_confirmation' ? ['Nadie dijo si se vieron. Lo revisamos y el pago queda guardado mientras tanto.', 'Nobody said whether you met. We are looking into it and hold the payment meanwhile.', '没人说有没有见面。我们来核实，这期间钱先保管着。']
            : [`${f.online ? 'El pago queda guardado mientras tanto. ' : ''}Si hace falta algo más, te escribimos.`, `${f.online ? 'The payment stays on hold meanwhile. ' : ''}We write to you if we need anything else.`, `${f.online ? '这期间钱先保管着。' : ''}需要补充时会联系你。`],
        tell: BOTH, mail: BOTH,
    },
} as const satisfies Record<string, OrderEvent>;

export type OrderEventName = keyof typeof ORDER_EVENTS;
export const isOrderEvent = (v: unknown): v is OrderEventName => typeof v === 'string' && Object.prototype.hasOwnProperty.call(ORDER_EVENTS, v);

const LANGS: readonly EventLang[] = ['es', 'en', 'zh'];
export const isEventLang = (v: unknown): v is EventLang => LANGS.includes(v as EventLang);

/** MX$522.50, US$20: the same as on the page. */
export function money(n: number, currency?: string | null): string {
    const whole = Number.isInteger(Math.round(n * 100) / 100);
    try {
        return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'MXN', minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 }).format(n);
    } catch {
        return `${currency} ${n}`;
    }
}
const LOCALE: Record<EventLang, string> = { es: 'es-MX', en: 'en-US', zh: 'zh-CN' };
/** All of it happens in Mexico: days are said in its central time. */
const ZONE = 'America/Mexico_City';
const when = (iso: string | null | undefined, lang: EventLang, options: Intl.DateTimeFormatOptions, zone?: string | null): string => {
    if (!iso || Number.isNaN(Date.parse(iso))) return '';
    // An older phone may not know a zone that a newer one named (Ciudad Juárez has had its own only since 2022).
    try { return new Date(iso).toLocaleString(LOCALE[lang], { timeZone: zone || ZONE, ...options }); } catch { return zone ? when(iso, lang, options) : ''; }
};
export const dayOf = (iso: string | null | undefined, lang: EventLang): string => when(iso, lang, { day: 'numeric', month: 'long' });

/** Title and sentence of an event for one of the two. */
export const sayEvent = (event: OrderEventName, role: EventRole, lang: EventLang, facts: EventFacts = {}): { title: string; text: string } => {
    const e: OrderEvent = ORDER_EVENTS[event], i = LANGS.indexOf(lang);
    const time = when(facts.time, lang, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }, facts.zone);
    const f: Facts = {
        ...facts, lang, role, online: facts.paymentMethod === 'online', ships: facts.orderType === 'shipping',
        sum: facts.amount ? money(Number(facts.amount), facts.currency) : { es: 'tu dinero', en: 'your money', zh: '货款' }[lang],
        day: dayOf(facts.until, lang),
        seat: [time && time[0].toUpperCase() + time.slice(1), facts.location].filter(Boolean).join(', '),
    };
    const pick = (s: Said | ((f: Facts) => Said)) => (typeof s === 'function' ? s(f) : s)[i];
    return { title: pick(e.title), text: pick(e[role]) };
};

/** Who is told, by which way. `actorId` did it; null when it happened by itself. */
export const audienceOf = (event: OrderEventName, order: { buyer_id: string; seller_id: string }, actorId: string | null): { role: EventRole; userId: string; bell: boolean; mail: boolean }[] => {
    const e: OrderEvent = ORDER_EVENTS[event];
    return BOTH.map(role => {
        const userId = role === 'buyer' ? order.buyer_id : order.seller_id, did = !!actorId && actorId === userId;
        return { role, userId, bell: e.tell.includes(role) && !did, mail: (e.mail.includes(role) && !did) || e.receipt === role };
    }).filter(a => a.bell || a.mail);
};
export const isQuiet = (event: OrderEventName): boolean => !!(ORDER_EVENTS[event] as OrderEvent).quiet;

/** What a list says in one line about the newest event of an order. */
export const lineOf = (event: OrderEventName, lang: EventLang, facts: EventFacts = {}): string => sayEvent(event, 'buyer', lang, facts).title;
/** Whether the chat of an order with this status belongs to what is over. */
export const isOver = (status: string | null | undefined): boolean => status === 'completed_pending_payout' || isTerminal(status);
