import { BASE_URL, wholesalePath } from '../../../../api/_lib/seo/site';
import { CARRIER_DAYS } from '../../../../api/_lib/domain/shippingPrices';
import type { PriceTier } from '../../../../api/_lib/domain/shops';
import { WHOLESALE_SHIPPING, amount } from '../../../../api/_lib/domain/wholesaleOrder';
import { SHIPS_IN_DAYS } from '../../../../api/_lib/domain/wholesaleOrders';
import type { ChatLang } from '../../../../api/_lib/domain/wholesaleChat';

/**
 * Answers the team gives all day, in the three languages, so that nobody has to wait for a translation. They promise only what the
 * site promises; numbers come from where the orders take them.
 */
const { leastMxn, parcelMxn, parcelKg } = WHOLESALE_SHIPPING, { from, to } = CARRIER_DAYS;
export const READY_ANSWERS: readonly ({ id: string } & Record<ChatLang, string>)[] = [
    { id: 'hola', zh: '你好！我是 DESCU 批发的。想给店里进什么货？', es: '¡Hola! Soy de DESCU Mayoreo. ¿Qué buscas para tu tienda?', en: 'Hi! I am from DESCU Mayoreo. What are you looking for?' },
    { id: 'reviso', zh: '我正在查货和运费，马上告诉你。', es: 'Estoy revisando que haya todo y cuánto sale el envío. Te digo en un momento.', en: 'I am checking the stock and the shipping. I will tell you in a moment.' },
    { id: 'ciudad', zh: '货寄到哪个城市？邮编是多少？', es: '¿A qué ciudad te lo mandamos y cuál es tu código postal?', en: 'Which city does it go to, and what is your postcode?' },
    { id: 'envio', zh: `运费每个包裹 ${leastMxn} 到 ${parcelMxn} 比索，最重 ${parcelKg} 公斤，按实际费用付。付款前我把总价确认给你。`, es: `El envío cuesta entre $${leastMxn} y $${parcelMxn} por paquete de hasta ${parcelKg} kg, y pagas el costo real. Te confirmo el total antes de que pagues.`, en: `Shipping is $${leastMxn} to $${parcelMxn} per parcel of up to ${parcelKg} kg, and you pay what it really costs. I will confirm the total before you pay.` },
    { id: 'tarda', zh: `付款后 ${SHIPS_IN_DAYS} 天内发出，路上一般 ${from} 到 ${to} 个工作日。`, es: `Sale en ${SHIPS_IN_DAYS} días o menos después de tu pago, y tarda por lo general de ${from} a ${to} días hábiles en llegar.`, en: `It leaves within ${SHIPS_IN_DAYS} days of your payment and usually takes ${from} to ${to} business days.` },
    { id: 'datos', zh: '发货需要收件人姓名、电话和带邮编的完整地址。', es: 'Para mandártelo necesito nombre, teléfono y dirección completa con código postal.', en: 'To ship it I need name, phone and the full address with postcode.' },
    { id: 'pago', zh: '可以转账付款，要我把账号发给你吗？', es: 'Puedes pagar por transferencia. ¿Te paso los datos?', en: 'You can pay by bank transfer. Shall I send you the details?' },
    { id: 'pagado', zh: '谢谢，付款收到了！发货后我把单号发在这里。', es: '¡Gracias! Ya recibí tu pago. En cuanto salga te mando la guía por aquí.', en: 'Thank you! I received your payment. I will send the tracking number here as soon as it leaves.' },
    { id: 'agotado', zh: '这个暂时没货，要不要我帮你找类似的？', es: 'Por ahora no tengo ese producto. ¿Te busco algo parecido?', en: 'It is not available right now. Shall I look for something similar?' },
    { id: 'telefono', zh: '能留个电话吗？万一聊天断了，我好联系你。', es: '¿Me dejas tu número, por si se corta el chat?', en: 'Could you leave me your number, in case the chat gets cut off?' },
    { id: 'fotos', zh: '麻烦拍几张照片发到这里，我们来解决。', es: 'Mándame fotos por aquí y lo resolvemos.', en: 'Please send me photos here and we will sort it out.' },
];

/** The words that take a customer back to the conversation, for a text message or another telephone. `link`: what comes after `?chat=`. */
export const invitation = (language: ChatLang, link: string, order: string | null): string => {
    const address = `${BASE_URL}/mayoreo?chat=${link}`;
    return {
        es: `Hola, soy de DESCU Mayoreo. ${order ? `Ya vi tu pedido ${order}. ` : ''}Aquí te contesto: ${address}`,
        en: `Hi, this is DESCU Mayoreo. ${order ? `I saw your order ${order}. ` : ''}I answer you here: ${address}`,
        zh: `你好，我是 DESCU 批发的。${order ? `订单 ${order} 看到了。` : ''}我在这里回复你：${address}`,
    }[language];
};

interface Goods { code: string; title_es: string; title_zh?: string | null; tiers: PriceTier[]; pack?: number | null }
const WORDS: Record<ChatLang, { each: string; pack: (n: number) => string; from: (n: number) => string }> = {
    es: { each: 'c/u', pack: n => `por paquete de ${n}`, from: n => `desde ${n}` },
    en: { each: 'each', pack: n => `per pack of ${n}`, from: n => `from ${n}` },
    zh: { each: '一件', pack: n => `一包（${n} 件）`, from: n => `${n} 件起` },
};
/** A product with its price of today, in one line. */
const priced = (p: Goods, language: ChatLang): string => {
    const w = WORDS[language], pack = Number(p.pack ?? 0), first = p.tiers[0];
    return `${(language === 'zh' && p.title_zh) || p.title_es}: $${amount(first?.price ?? 0)} ${pack > 1 ? w.pack(pack) : w.each}, ${w.from(first?.min ?? 1)}`;
};
/** What the team sends when it recommends a product: the line for the customer, and what it says in Chinese. */
export const productAnswer = (p: Goods, language: ChatLang): { zh: string; said: string } => ({ zh: priced(p, 'zh'), said: `${priced(p, language)}\n${BASE_URL}${wholesalePath(p.code)}` });
