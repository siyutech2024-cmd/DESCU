import type { WholesaleOrder, WholesaleProduct } from '@/admin/types/admin';
import { amount, writeList } from '../../../api/_lib/domain/wholesaleOrder';
import { SHIPS_IN_DAYS, sums, type Issue, type OrderLine } from '../../../api/_lib/domain/wholesaleOrders';
import { BASE_URL, WHOLESALE_PATH } from '../../../api/_lib/seo/site';

/** Texts for a wholesale order, to paste: the answers for the customer and the buying list for the supplier. */

const pesos = (n: number) => `MX$${amount(n)}`;
const nameIn = (l: OrderLine, language: WholesaleOrder['language']) => (language === 'zh' && l.title_zh) || l.title_es;
const DAY = 86_400_000;

/** What the customer pays: the goods that are there, what was agreed on top or off, shipping once it is known, and tax with an invoice. */
export const orderSum = (o: Pick<WholesaleOrder, 'items' | 'shipping'> & Partial<Pick<WholesaleOrder, 'adjust' | 'invoice' | 'payments' | 'issues'>>) => sums(o);
/** The last day the parcels may leave. */
export const leavesBy = (o: Pick<WholesaleOrder, 'paid_at'>): Date | null => (o.paid_at ? new Date(Date.parse(o.paid_at) + SHIPS_IN_DAYS * DAY) : null);
const dayIn = (d: Date, language: WholesaleOrder['language']) => d.toLocaleDateString(language === 'zh' ? 'zh-CN' : language === 'en' ? 'en-US' : 'es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Mexico_City' });
const parcelCount = (o: Pick<WholesaleOrder, 'parcels'>) => (o.parcels ?? []).reduce((n, p) => n + p.count, 0);

const WORDS = {
    es: {
        checked: (n: string) => `¡Hola! Ya revisé tu pedido ${n}:`, missing: 'Por ahora no tengo: ', goods: 'Productos', less: 'Descuento', more: 'Cargo extra', shipping: (n: number) => (n > 0 ? `Envío, ${n} ${n === 1 ? 'paquete' : 'paquetes'}` : 'Envío'), free: 'sin costo', later: 'te lo confirmo en un momento', iva: 'IVA 16% (con factura)', total: 'Total',
        paidSoFar: (paid: string, due: string) => `Ya recibí ${paid}, faltan ${due}.`, pack: (n: number) => `, paquete de ${n}`,
        address: 'Para mandártelo necesito nombre, teléfono y dirección completa con código postal.', ask: `¿Te lo preparo? Dime y te paso los datos para el pago; sale en ${SHIPS_IN_DAYS} días o menos.`, none: 'Por ahora no tengo ninguno de estos productos. ¿Te busco algo parecido?',
        paid: (n: string, day: string) => `¡Gracias! Ya recibí tu pago del pedido ${n}.${day ? ` Sale a más tardar el ${day}.` : ' Lo preparo y te aviso cuando salga.'} Te mando las guías por aquí.`,
        shipped: (n: string) => `Tu pedido ${n} ya va en camino.`, guide: 'Guía', depot: (d: string, n: number) => `${d ? `Bodega ${d}` : 'Tu paquete'}, ${n} ${n === 1 ? 'paquete' : 'paquetes'}`,
        check: 'Cuando lo recibas revisa que esté completo. Si falta algo o llegó dañado, mándame fotos por aquí y lo resolvemos.',
        done: (n: string, link: string) => `¡Gracias por tu compra! Si quieres volver a pedir lo mismo del pedido ${n}, aquí está tu lista: ${link}`,
        about: (n: string) => `Sobre tu pedido ${n}: `, resend: (what: string) => `te reponemos ${what}. Sale en ${SHIPS_IN_DAYS} días o menos y te mando la guía.`, refund: (sum: string, what: string) => `te devolvemos ${sum}${what && ` por ${what}`}. ¿A qué cuenta te hago la transferencia?`, credit: (sum: string, what: string) => `te descontamos ${sum}${what && ` por ${what}`} en tu próximo pedido.`, look: 'ya lo estoy revisando y te digo hoy mismo cómo lo resolvemos.',
    },
    en: {
        checked: (n: string) => `Hi! I checked your order ${n}:`, missing: 'Not available right now: ', goods: 'Goods', less: 'Discount', more: 'Extra charge', shipping: (n: number) => (n > 0 ? `Shipping, ${n} ${n === 1 ? 'parcel' : 'parcels'}` : 'Shipping'), free: 'free', later: 'I will confirm it in a moment', iva: 'IVA 16% (with invoice)', total: 'Total',
        paidSoFar: (paid: string, due: string) => `I have received ${paid}, ${due} are left.`, pack: (n: number) => `, pack of ${n}`,
        address: 'To ship it I need name, phone and the full address with postcode.', ask: `Shall I prepare it? Tell me and I will send you the payment details; it leaves within ${SHIPS_IN_DAYS} days.`, none: 'None of these are available right now. Shall I look for something similar?',
        paid: (n: string, day: string) => `Thank you! I received your payment for order ${n}.${day ? ` It leaves by ${day}.` : ' I will prepare it and tell you when it leaves.'} I will send you the tracking numbers here.`,
        shipped: (n: string) => `Your order ${n} is on its way.`, guide: 'Tracking', depot: (d: string, n: number) => `${d ? `Warehouse ${d}` : 'Your parcel'}, ${n} ${n === 1 ? 'parcel' : 'parcels'}`,
        check: 'When it arrives, please check that everything is there. If something is missing or damaged, send me photos here and we sort it out.',
        done: (n: string, link: string) => `Thank you for your order! To order the same as in ${n} again, here is your list: ${link}`,
        about: (n: string) => `About your order ${n}: `, resend: (what: string) => `we send ${what} again. It leaves within ${SHIPS_IN_DAYS} days and I will send you the tracking number.`, refund: (sum: string, what: string) => `we refund ${sum}${what && ` for ${what}`}. Which account shall I transfer it to?`, credit: (sum: string, what: string) => `we take ${sum}${what && ` for ${what}`} off your next order.`, look: 'I am looking into it and will tell you today how we solve it.',
    },
    zh: {
        checked: (n: string) => `你好！订单 ${n} 我核对过了：`, missing: '这几样暂时没货：', goods: '商品', less: '优惠', more: '另加', shipping: (n: number) => (n > 0 ? `运费，${n} 个包裹` : '运费'), free: '免运费', later: '稍后告诉你', iva: 'IVA 16%（开发票）', total: '合计',
        paidSoFar: (paid: string, due: string) => `已经收到 ${paid}，还差 ${due}。`, pack: (n: number) => `，每包 ${n} 件`,
        address: '发货需要收件人姓名、电话和带邮编的详细地址。', ask: `要帮你备货吗？确认后我把付款方式发给你，付款后 ${SHIPS_IN_DAYS} 天内发货。`, none: '这几样暂时都没货，要不要帮你找类似的？',
        paid: (n: string, day: string) => `谢谢！订单 ${n} 的付款收到了，${day ? `最晚${day}发货` : '备好货发出时通知你'}，单号会发在这里。`,
        shipped: (n: string) => `订单 ${n} 已经发出。`, guide: '单号', depot: (d: string, n: number) => `${d ? `${d} 号仓` : '包裹'}，${n} 个包裹`,
        check: '收到后请清点一下。少货或破损的话，拍照发到这里，我们来解决。',
        done: (n: string, link: string) => `谢谢惠顾！想再订一次 ${n} 里的货，清单在这里：${link}`,
        about: (n: string) => `关于订单 ${n}：`, resend: (what: string) => `我们补发 ${what}，${SHIPS_IN_DAYS} 天内寄出，单号会发给你。`, refund: (sum: string, what: string) => `${what && `${what} 的`}货款 ${sum} 退给你，请告诉我收款账号。`, credit: (sum: string, what: string) => `${what && `${what} 的`}货款 ${sum} 从你的下一单里减掉。`, look: '我正在核实，今天内告诉你怎么解决。',
    },
} as const;

/** The same list again, for the next order. */
const again = (o: WholesaleOrder) => `${BASE_URL}${WHOLESALE_PATH}?lista=${writeList(o.items.map(l => ({ code: l.code, pieces: l.pieces })))}`;

/** The message for the customer at this point of the order, in the language they ordered in. Written by the sales team, who sends it by hand. */
export const customerReply = (o: WholesaleOrder): string => {
    const w = WORDS[o.language] ?? WORDS.es;
    if (o.status === 'paid') { const by = leavesBy(o); return [w.paid(o.number, by ? dayIn(by, o.language) : ''), ...(o.address?.trim() ? [] : [w.address])].join('\n'); }
    if (o.status === 'shipped') {
        const parcels = (o.parcels ?? []).filter(p => p.tracking.trim() || p.carrier.trim());
        return [w.shipped(o.number), ...parcels.map(p => `• ${w.depot(p.depot, p.count)}: ${[p.carrier, p.tracking].filter(x => x.trim()).join(' ')}`), ...(parcels.length === 0 && o.tracking ? [`${w.guide}: ${o.tracking}`] : []), w.check].join('\n');
    }
    if (o.status === 'done') return w.done(o.number, again(o));
    const there = o.items.filter(l => !l.missing), out = o.items.filter(l => l.missing);
    if (there.length === 0) return `${w.checked(o.number)}\n${w.none}`;
    const s = sums(o);
    return [
        w.checked(o.number),
        ...there.map(l => `• ${l.pieces} × ${nameIn(l, o.language)}${l.pack && l.pack > 1 ? w.pack(l.pack) : ''} = ${pesos(l.total)}`),
        ...(out.length > 0 ? [w.missing + out.map(l => nameIn(l, o.language)).join(', ')] : []),
        '',
        `${w.goods}: ${pesos(s.goods)}`,
        ...(s.adjust !== 0 ? [`${s.adjust < 0 ? w.less : w.more}: ${s.adjust < 0 ? '-' : ''}${pesos(Math.abs(s.adjust))}`] : []),
        `${w.shipping(parcelCount(o))}: ${o.shipping === null ? w.later : Number(o.shipping) === 0 ? w.free : pesos(s.shipping)}`,
        ...(s.iva > 0 ? [`${w.iva}: ${pesos(s.iva)}`] : []),
        ...(o.shipping === null ? [] : [`${w.total}: ${pesos(s.total)}`]),
        ...(s.paid > 0 && s.due > 0 ? [w.paidSoFar(pesos(s.paid), pesos(s.due))] : []),
        ...(o.address?.trim() ? [] : [w.address]),
        w.ask,
    ].join('\n');
};

/** What we do about something missing or broken. */
export const issueReply = (o: WholesaleOrder, i: Issue): string => {
    const w = WORDS[o.language] ?? WORDS.es, l = o.items.find(x => x.code === i.code), what = l && i.pieces > 0 ? `${i.pieces} × ${nameIn(l, o.language)}` : l ? nameIn(l, o.language) : '';
    return w.about(o.number) + (i.solution === 'resend' ? w.resend(what || o.number) : i.solution === 'refund' ? w.refund(pesos(i.amount), what) : i.solution === 'credit' ? w.credit(pesos(i.amount), what) : w.look);
};

export const packs = (pieces: number, step: number) => (step > 1 && pieces % step === 0 ? `${pieces} 件（${pieces / step} 包）` : `${pieces} 件`);

/** What to buy at one warehouse (all of them without `depot`): what it is called there, how many, and its list price: the supplier takes off what he takes off. */
export const buyingList = (o: WholesaleOrder, products: Map<string, WholesaleProduct>, depot?: string): string => {
    const lines = o.items.filter(l => !l.missing && (depot === undefined || (l.depot ?? '') === depot)), houses = [...new Set(lines.map(l => l.depot ?? ''))];
    return houses.map(house => {
        const own = lines.filter(l => (l.depot ?? '') === house), supplier = own.map(l => products.get(l.code)?.supplier).find(Boolean), costs = own.map(l => (l.cost ?? products.get(l.code)?.cost) ?? null);
        return [
            `采购单 ${o.number}${house ? `，仓库 ${house}` : ''}${supplier ? ` ${supplier}` : ''}`,
            ...own.map((l, i) => {
                const p = products.get(l.code), sku = l.sku || p?.supplier_sku;
                return `${i + 1}. ${sku ? `${sku}  ` : ''}${l.title_zh || l.title_es}：${packs(l.pieces, p?.step ?? 1)}${costs[i] ? `，标价 ${pesos(costs[i]!)}，共 ${pesos(Math.round(costs[i]! * l.pieces * 100) / 100)}` : ''}（${l.code}${!sku && p?.note_zh ? `，${p.note_zh}` : ''}）`;
            }),
            `共 ${own.length} 种，${own.reduce((n, l) => n + l.pieces, 0)} 件${costs.every(c => c) ? `，按标价合计 ${pesos(Math.round(own.reduce((n, l, i) => n + costs[i]! * l.pieces, 0) * 100) / 100)}` : ''}`,
        ].join('\n');
    }).join('\n\n');
};

/** A telephone number the sales team wrote next to the customer's name, ready for wa.me. Ten digits are a Mexican number. */
export const phoneIn = (customer: string): string | null => {
    const digits = /\+?\d[\d\s().-]{8,}\d/.exec(customer)?.[0].replace(/\D/g, '') ?? '';
    return digits.length === 10 ? `52${digits}` : digits.length > 10 && digits.length <= 15 ? digits : null;
};
