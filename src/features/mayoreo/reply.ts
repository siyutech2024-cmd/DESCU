import type { WholesaleOrder, WholesaleProduct } from '@/admin/types/admin';
import { amount } from '../../../api/_lib/domain/wholesaleOrder';
import { goodsTotal, type OrderLine } from '../../../api/_lib/domain/wholesaleOrders';

/** Texts for a wholesale order, to paste: the answer for the customer and the buying list for the supplier. */

const pesos = (n: number) => `MX$${amount(n)}`;
const nameIn = (l: OrderLine, language: WholesaleOrder['language']) => (language === 'zh' && l.title_zh) || l.title_es;

/** What the customer pays: the goods that are there, and shipping once it is known. */
export const orderSum = (o: Pick<WholesaleOrder, 'items' | 'shipping'>) => ({ goods: goodsTotal(o.items), total: Math.round((goodsTotal(o.items) + (o.shipping ?? 0)) * 100) / 100 });

const WORDS = {
    es: {
        checked: (n: string) => `¡Hola! Ya revisé tu pedido ${n}:`, missing: 'Por ahora no tengo: ', goods: 'Productos', shipping: 'Envío', free: 'sin costo', later: 'te lo confirmo en un momento', total: 'Total',
        ask: '¿Te lo preparo? Dime y te paso los datos para el pago.', none: 'Por ahora no tengo ninguno de estos productos. ¿Te busco algo parecido?',
        paid: (n: string) => `¡Gracias! Ya recibí tu pago del pedido ${n}. Lo preparo y te aviso cuando salga.`,
        shipped: (n: string, guide: string) => `Tu pedido ${n} ya va en camino.${guide ? ` Guía: ${guide}.` : ''} Avísame cuando lo recibas.`,
    },
    en: {
        checked: (n: string) => `Hi! I checked your order ${n}:`, missing: 'Not available right now: ', goods: 'Goods', shipping: 'Shipping', free: 'free', later: 'I will confirm it in a moment', total: 'Total',
        ask: 'Shall I prepare it? Tell me and I will send you the payment details.', none: 'None of these are available right now. Shall I look for something similar?',
        paid: (n: string) => `Thank you! I received your payment for order ${n}. I will prepare it and tell you when it leaves.`,
        shipped: (n: string, guide: string) => `Your order ${n} is on its way.${guide ? ` Tracking: ${guide}.` : ''} Let me know when it arrives.`,
    },
    zh: {
        checked: (n: string) => `你好！订单 ${n} 我核对过了：`, missing: '这几样暂时没货：', goods: '商品', shipping: '运费', free: '免运费', later: '稍后告诉你', total: '合计',
        ask: '要帮你备货吗？确认后我把付款方式发给你。', none: '这几样暂时都没货，要不要帮你找类似的？',
        paid: (n: string) => `谢谢！订单 ${n} 的付款收到了，备好货发出时通知你。`,
        shipped: (n: string, guide: string) => `订单 ${n} 已经发出。${guide ? `单号：${guide}。` : ''}收到后告诉我一声。`,
    },
} as const;

/** The message for the customer at this point of the order, in the language they ordered in. Written by the sales team, who sends it by hand. */
export const customerReply = (o: WholesaleOrder): string => {
    const w = WORDS[o.language] ?? WORDS.es;
    if (o.status === 'paid') return w.paid(o.number);
    if (o.status === 'shipped' || o.status === 'done') return w.shipped(o.number, o.tracking);
    const there = o.items.filter(l => !l.missing), out = o.items.filter(l => l.missing);
    if (there.length === 0) return `${w.checked(o.number)}\n${w.none}`;
    const { goods, total } = orderSum(o);
    return [
        w.checked(o.number),
        ...there.map(l => `• ${l.pieces} × ${nameIn(l, o.language)} = ${pesos(l.total)}`),
        ...(out.length > 0 ? [w.missing + out.map(l => nameIn(l, o.language)).join(', ')] : []),
        '',
        `${w.goods}: ${pesos(goods)}`,
        `${w.shipping}: ${o.shipping === null ? w.later : o.shipping === 0 ? w.free : pesos(o.shipping)}`,
        ...(o.shipping === null ? [] : [`${w.total}: ${pesos(total)}`]),
        w.ask,
    ].join('\n');
};

export const packs = (pieces: number, step: number) => (step > 1 && pieces % step === 0 ? `${pieces} 件（${pieces / step} 包）` : `${pieces} 件`);

/** What to buy, with the internal note that says where. */
export const buyingList = (o: WholesaleOrder, products: Map<string, WholesaleProduct>): string =>
    [`订单 ${o.number}`, ...o.items.filter(l => !l.missing).map(l => {
        const p = products.get(l.code);
        return `${l.code} ${l.title_zh || l.title_es}：${packs(l.pieces, p?.step ?? 1)}${p?.note_zh ? `\n${p.note_zh}` : ''}`;
    })].join('\n\n');

/** A telephone number the sales team wrote next to the customer's name, ready for wa.me. Ten digits are a Mexican number. */
export const phoneIn = (customer: string): string | null => {
    const digits = /\+?\d[\d\s().-]{8,}\d/.exec(customer)?.[0].replace(/\D/g, '') ?? '';
    return digits.length === 10 ? `52${digits}` : digits.length > 10 && digits.length <= 15 ? digits : null;
};
