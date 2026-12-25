import { isOrderEvent, money, sayEvent, type EventFacts, type EventLang, type EventRole } from './orderEvents.js';
import { REVIEW_REASONS, isReviewReason } from './reviewReasons.js';

/**
 * What a notice says, for the bell, the notification on the phone and the e-mail alike. Rows hold a type and facts,
 * never a finished sentence, so everybody reads them in their own language.
 */
export const NOTICE_TYPES = ['order_event', 'offer_event', 'listing_review', 'promotion_event', 'verification_result', 'search_match', 'price_drop'] as const;
export type NoticeType = typeof NOTICE_TYPES[number];
export type NoticeData = Record<string, any> | null | undefined;
export interface NoticeWords { title: string; text: string; button: string }

type Said = readonly [string, string, string];
interface Entry { title: Said; text?: Said; button: Said; mail?: boolean }

const SEE_ORDER: Said = ['Ver el pedido', 'See the order', '查看订单'];
const ANSWER: Said = ['Contestar', 'Answer', '去回复'];
const SEE_OFFER: Said = ['Ver la oferta', 'See the offer', '查看出价'];
const OPEN_CHAT: Said = ['Abrir el chat', 'Open the chat', '打开聊天'];
const SEE_LISTING: Said = ['Ver mi anuncio', 'See my listing', '查看商品'];

const price = (d: NoticeData): string => (Number(d?.price) > 0 ? money(Number(d!.price), d!.currency) : '');
const OFFERS: Record<string, (d: NoticeData) => Entry> = {
    proposed: d => ({ title: [`Te ofrecen ${price(d)}`, `They offer ${price(d)}`, `有人出价 ${price(d)}`], text: ['Acepta, rechaza o propón otro precio. Vence en 3 días.', 'Accept, decline or suggest another price. It ends in 3 days.', '可以接受、拒绝或还价，3 天后失效。'], button: SEE_OFFER, mail: true }),
    accepted: d => ({ title: [`Aceptaron tu oferta de ${price(d)}`, `Your offer of ${price(d)} was accepted`, `对方接受了 ${price(d)}`], text: ['Ya puedes comprarlo a ese precio. Vale 7 días.', 'You can buy it at that price now. It holds for 7 days.', '现在可以按这个价购买，7 天内有效。'], button: OPEN_CHAT, mail: true }),
    countered: d => ({ title: [`Te lo dejan en ${price(d)}`, `They would take ${price(d)}`, `卖家还价 ${price(d)}`], text: ['Acepta o rechaza el precio en el chat.', 'Accept or decline the price in the chat.', '在聊天里接受或拒绝。'], button: SEE_OFFER, mail: true }),
    rejected: () => ({ title: ['No aceptaron tu oferta', 'Your offer was declined', '对方没接受你的出价'], text: ['Puedes hacer otra o comprarlo a su precio.', 'You can make another or buy it at its price.', '可以再出一次价，或按原价购买。'], button: OPEN_CHAT }),
    expired: d => (d?.role === 'seller'
        ? { title: [`Venció la oferta de ${price(d)}`, `The offer of ${price(d)} ended`, `${price(d)} 的出价已失效`], text: ['Pasaron 3 días sin respuesta. Si te interesa, escríbele.', 'Three days without an answer. Write to them if you are interested.', '3 天没有回复。有兴趣的话可以给对方发消息。'], button: OPEN_CHAT }
        : { title: ['Tu oferta venció', 'Your offer ended', '你的出价已失效'], text: ['No contestaron en 3 días. Puedes hacer otra o comprarlo a su precio.', 'No answer in 3 days. You can make another or buy it at its price.', '对方 3 天没回复。可以再出一次价，或按原价购买。'], button: OPEN_CHAT }),
    assistant_countered: d => ({ title: [`Tu asistente propuso ${price(d)}`, `Your assistant suggested ${price(d)}`, `助理替你还价 ${price(d)}`], button: OPEN_CHAT }),
    assistant_question: () => ({ title: ['Preguntan algo que tu anuncio no dice', "A buyer asked something your listing doesn't say", '买家问了介绍里没写的问题'], button: ANSWER, mail: true }),
    ships_asked: () => ({ title: ['¿Se lo puedes enviar?', 'Can you ship it?', '能寄给对方吗？'], text: ['Le queda lejos. Con un toque activas el envío: paga en línea y tú lo mandas.', 'It is too far for them. One tap turns shipping on: they pay online and you send it.', '对方离得远。点一下就开通快递：他线上付款，你寄出。'], button: ANSWER, mail: true }),
    ships_yes: () => ({ title: ['Sí te lo envían', 'They can ship it to you', '卖家可以寄了'], text: ['Ya puedes pagarlo en línea. Guardamos el dinero hasta que confirmes que llegó.', 'You can pay online now. We hold the money until you confirm it arrived.', '现在可以线上付款，你确认收货后卖家才拿到钱。'], button: ['Comprar con envío', 'Buy with shipping', '快递购买'], mail: true }),
    ships_no: () => ({ title: ['Solo lo entrega en persona', 'In person only', '卖家只能当面交易'], text: ['Pueden acordar dónde verse, o busca uno parecido con envío.', 'You can agree on where to meet, or look for a similar one that ships.', '可以约见面地点，或找能快递的类似商品。'], button: OPEN_CHAT }),
};
const many = (d: NoticeData): number => (Number(d?.count) > 1 ? Number(d!.count) : 0);
/** What was wrong, and what to do about it. */
const wrong = (d: NoticeData, otherwise: Said): Said => {
    if (!isReviewReason(d?.reason)) return otherwise;
    const why = REVIEW_REASONS[d!.reason as keyof typeof REVIEW_REASONS];
    return d?.gone || d?.reason === 'banned' || d?.reason === 'twice' ? why : [`${why[0]} Lo revisamos otra vez.`, `${why[1]} We check it again.`, `${why[2]}改好后重新审核。`];
};
const LISTINGS: Record<string, (d: NoticeData) => Entry> = {
    approved: d => ({ title: many(d) ? [`${many(d)} de tus anuncios ya están publicados`, `${many(d)} of your listings are live`, `你有 ${many(d)} 件商品已上架`] : ['Tu anuncio ya está publicado', 'Your listing is live', '你的商品已上架'], button: SEE_LISTING }),
    flagged: d => ({ title: many(d) ? [`${many(d)} de tus anuncios necesitan un cambio`, `${many(d)} of your listings need a change`, `你有 ${many(d)} 件商品需要修改`] : ['Tu anuncio necesita un cambio', 'Your listing needs a change', '你的商品需要修改'], text: wrong(d, ['Corrígelo y lo revisamos otra vez.', 'Fix it and we check it again.', '改好后会重新审核。']), button: SEE_LISTING, mail: true }),
    delisted: d => ({ title: many(d) ? [`Retiramos ${many(d)} de tus anuncios`, `We removed ${many(d)} of your listings`, `你有 ${many(d)} 件商品被下架`] : ['Tu anuncio fue retirado', 'Your listing was removed', '你的商品被下架'], text: wrong(d, d?.gone ? ['No cumple las reglas de DESCU.', 'It does not follow the rules of DESCU.', '不符合平台规则。'] : ['No cumple las reglas de DESCU. Corrígelo y lo revisamos otra vez.', 'It does not follow the rules of DESCU. Fix it and we check it again.', '不符合平台规则，改好后会重新审核。']), button: SEE_LISTING, mail: true }),
};
const PROMOTIONS: Record<string, (d: NoticeData) => Entry> = {
    active: () => ({ title: ['Tu anuncio está destacado', 'Your listing is promoted', '你的商品已置顶'], button: SEE_LISTING }),
    ending: () => ({ title: ['Tu destacado termina pronto', 'Your promotion ends soon', '置顶快结束了'], button: SEE_LISTING }),
    ended: () => ({ title: ['Terminó el destacado de tu anuncio', 'Your promotion has ended', '置顶已结束'], button: SEE_LISTING }),
};
const ACCOUNT: Said = ['Ver mi cuenta', 'See my account', '查看账号'];
const VERIFICATIONS: Record<string, (d: NoticeData) => Entry> = {
    approved: () => ({ title: ['Tu identidad fue verificada', 'Your identity was verified', '实名认证已通过'], text: ['Tus anuncios ya muestran la insignia.', 'Your listings show the badge now.', '你的商品会显示已实名。'], button: ACCOUNT, mail: true }),
    rejected: d => ({ title: ['No pudimos verificar tu identidad', 'We could not verify your identity', '实名认证未通过'], text: d?.reason ? [String(d.reason), String(d.reason), String(d.reason)] : ['Vuelve a intentarlo con fotos más claras.', 'Try again with clearer photos.', '请换更清晰的照片再试一次。'], button: ACCOUNT, mail: true }),
};

const entryOf = (type: string, d: NoticeData): Entry | null => {
    switch (type) {
        case 'offer_event': return OFFERS[d?.event]?.(d) ?? null;
        case 'listing_review': return LISTINGS[d?.result]?.(d) ?? null;
        case 'promotion_event': return PROMOTIONS[d?.event]?.(d) ?? null;
        case 'verification_result': return VERIFICATIONS[d?.result]?.(d) ?? null;
        case 'price_drop': return { title: [`Bajó a ${price(d)}`, `Now ${price(d)}`, `降到 ${price(d)}`], text: ['Algo que guardaste cuesta menos.', 'Something you saved costs less.', '你收藏的商品降价了。'], button: ['Verlo', 'See it', '去看看'], mail: true };
        case 'search_match': {
            const n = Number(d?.count) || 1;
            return { title: n === 1 ? ['Llegó algo que buscas', 'Something you want is here', '有你想找的了'] : [`Llegaron ${n} que buscas`, `${n} new matches`, `有 ${n} 件你想找的`], text: ['Se publicó hace poco.', 'Listed just now.', '刚刚上架。'], button: ['Ver', 'See it', '去看看'], mail: true };
        }
        default: return null;
    }
};

/** null for a type or an event this version does not know. */
export const sayNotice = (type: string, d: NoticeData, lang: EventLang): NoticeWords | null => {
    const i = lang === 'zh' ? 2 : lang === 'en' ? 1 : 0;
    if (type === 'order_event') {
        if (!isOrderEvent(d?.event)) return null;
        return { ...sayEvent(d!.event, (d!.role === 'seller' ? 'seller' : 'buyer') as EventRole, lang, (d!.facts ?? {}) as EventFacts), button: SEE_ORDER[i] };
    }
    const e = entryOf(type, d);
    return e && { title: e.title[i], text: e.text?.[i] ?? '', button: e.button[i] };
};
/** Worth an e-mail; order events say so themselves (domain/orderEvents.ts). */
export const isMailed = (type: string, d: NoticeData): boolean => !!entryOf(type, d)?.mail;
