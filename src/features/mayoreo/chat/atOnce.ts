import type { ChatLang, ChatMessage } from '../../../../api/_lib/domain/wholesaleChat';
import { WHOLESALE_SHIPPING, amount } from '../../../../api/_lib/domain/wholesaleOrder';
import type { PriceTier } from '../../../../api/_lib/domain/shops';

/**
 * The questions that stand ready in an empty conversation, and what the page says to them at once. Customers leave: on 2027-01-01
 * both who asked were gone when the answer came, two and three minutes later. It only says what the page of the product says, and
 * asks for what the team needs for a total. Somebody of the team still answers.
 */
type Words = Record<ChatLang, string>;
export type Question = 'stock' | 'shipping' | 'find' | 'order';
export const QUESTIONS: Record<Question, (code: string) => Words> = {
    stock: code => ({ es: `¿Hay existencia de ${code}?`, en: `Is ${code} in stock?`, zh: `${code} 有现货吗？` }),
    shipping: () => ({ es: '¿Cuánto cuesta el envío a mi ciudad?', en: 'How much is shipping to my city?', zh: '寄到我的城市运费多少？' }),
    find: () => ({ es: 'Busco un producto que no encuentro', en: "I'm looking for a product I can't find", zh: '我想找一样没搜到的货' }),
    order: () => ({ es: 'Quiero saber de mi pedido', en: 'I want to know about my order', zh: '我想问问我的订单' }),
};

interface Goods { tiers: PriceTier[]; pack?: number | null; in_stock: boolean }
const LANGS = ['es', 'en', 'zh'] as const;
const { parcelMxn, parcelKg, parcelCm } = WHOLESALE_SHIPPING;
const SHIPPING: Words = {
    es: `Cada paquete cuesta $${parcelMxn} y lleva hasta ${parcelKg} kg (${parcelCm} cm), a todo México. Pagas el envío real y te lo confirmamos antes. ¿Qué quieres pedir y cuál es tu código postal?`,
    en: `Each parcel is $${parcelMxn} and holds up to ${parcelKg} kg (${parcelCm} cm), anywhere in Mexico. You pay what it really costs, and we confirm it first. What would you like to order, and what is your postcode?`,
    zh: `每个包裹 ${parcelMxn} 比索，最重 ${parcelKg} 公斤（${parcelCm} 厘米），墨西哥全国都寄。运费按实际收，付款前先告诉你。你想买什么？邮编是多少？`,
};
const FIND: Words = {
    es: 'Mándanos una foto o dinos cómo es, cuántas piezas quieres y tu código postal. Lo buscamos en todas las bodegas.',
    en: 'Send us a photo or tell us what it is like, how many you want and your postcode. We look for it in every warehouse.',
    zh: '发张照片，或者说说是什么样的、要几件、邮编多少。我们在所有仓库里找。',
};
const GONE: Words = {
    es: 'Ahora aparece agotado. ¿Te buscamos algo parecido? Dinos cuántas piezas quieres.',
    en: 'It shows as sold out right now. Shall we look for something similar? Tell us how many you want.',
    zh: '现在显示没货。要不要我们帮你找类似的？告诉我们要几件。',
};
const stock = (p: Goods, { price, min }: PriceTier): Words => {
    const pack = Number(p.pack ?? 0), many = pack > 1, $ = amount(price);
    return {
        es: `Aparece disponible: $${$} ${many ? `por paquete de ${pack}` : 'c/u'}, desde ${min} ${many ? (min === 1 ? 'paquete' : 'paquetes') : min === 1 ? 'pieza' : 'piezas'}. Lo confirmamos con la bodega antes de que pagues. ¿${many ? 'Cuántos paquetes' : 'Cuántas piezas'} quieres y a qué código postal va?`,
        en: `It shows as available: $${$} ${many ? `per pack of ${pack}` : 'each'}, from ${min} ${many ? (min === 1 ? 'pack' : 'packs') : min === 1 ? 'piece' : 'pieces'}. We confirm it with the warehouse before you pay. How many do you want, and what is your postcode?`,
        zh: `网上显示有货：${many ? `一包（${pack} 件）` : '一件'} ${$} 比索，${min} ${many ? '包' : '件'}起。付款前我们会再跟仓库确认。你要几${many ? '包' : '件'}？寄到哪个邮编？`,
    };
};

/** Conversations from before the page answered: nobody was told anything there. */
const SINCE = Date.parse('2027-01-01T22:00:00Z');

/** What the page says under this message, or null. `goods`: the product it is about. `language`: for the team; the customer reads it in the language of the question. */
export const answerAtOnce = (m: Pick<ChatMessage, 'side' | 'text' | 'about' | 'at'>, goods: Goods | null | undefined, language?: ChatLang): string | null => {
    if (m.side !== 'customer' || !m.text || Date.parse(m.at) < SINCE) return null;
    for (const question of ['stock', 'shipping', 'find'] as const) {
        if (question === 'stock' && !m.about) continue;
        const asked = QUESTIONS[question](m.about ?? ''), spoken = LANGS.find(l => asked[l] === m.text);
        if (!spoken) continue;
        if (question !== 'stock') return (question === 'shipping' ? SHIPPING : FIND)[language ?? spoken];
        if (!goods) return null;
        const first = goods.tiers[0];
        return goods.in_stock && first ? stock(goods, first)[language ?? spoken] : GONE[language ?? spoken];
    }
    return null;
};
