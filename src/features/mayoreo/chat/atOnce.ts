import type { ChatLang, ChatMessage } from '../../../../api/_lib/domain/wholesaleChat';
import { WHOLESALE_SHIPPING, amount } from '../../../../api/_lib/domain/wholesaleOrder';
import type { PriceTier } from '../../../../api/_lib/domain/shops';
import { phoneShown } from '../../../../api/_lib/domain/contact';
import { WHATSAPP } from '../order';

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

interface Goods { tiers: PriceTier[]; pack?: number | null; in_stock: boolean; box_units?: number | null; title_es?: string }
const LANGS = ['es', 'en', 'zh'] as const;
const { leastMxn, parcelMxn, parcelKg } = WHOLESALE_SHIPPING;
/** What a parcel costs, as the shop says it. */
const COSTS: Words = {
    es: `El envío cuesta entre $${leastMxn} y $${parcelMxn} por paquete de hasta ${parcelKg} kg, a todo México, y pagas el costo real.`,
    en: `Shipping is $${leastMxn} to $${parcelMxn} per parcel of up to ${parcelKg} kg, anywhere in Mexico, and you pay what it really costs.`,
    zh: `运费每个包裹 ${leastMxn} 到 ${parcelMxn} 比索，最重 ${parcelKg} 公斤，墨西哥全国都寄，按实际费用付。`,
};
/** The number in it opens WhatsApp on the page. */
export const CALL = phoneShown(WHATSAPP);
const OFFERS: Words = {
    es: `Para descuentos y promociones, escríbenos por WhatsApp: ${CALL}.`,
    en: `For discounts and offers, write to us on WhatsApp: ${CALL}.`,
    zh: `折扣和优惠可以在 WhatsApp 上问：${CALL}。`,
};
const SHIPPING: Words = {
    es: `${COSTS.es} ${OFFERS.es} ¿Qué quieres pedir y cuál es tu código postal?`,
    en: `${COSTS.en} ${OFFERS.en} What would you like to order, and what is your postcode?`,
    zh: `${COSTS.zh}${OFFERS.zh}你想买什么？邮编是多少？`,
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

// ---------- the same questions in the customer's own words ----------

/** Conversations from before the page understood own words. */
const OWN = Date.parse('2027-01-02T17:10:00Z');
/** `total`: that stock and total are confirmed first, and what is needed for it; nobody asks for that. */
type Asked = 'price' | 'stock' | 'box' | 'shipping' | 'offers' | 'hello' | 'total';
const ASKED: [Asked, RegExp][] = [
    ['price', /\b(pre[cs]ios?|costos?|cuanto ((me|nos) )?(cuesta|cuestan|vale|valen|sale|salen|saldria|es|seria|serian|por)|a (como|cuanto)|prices?|how much|cost)\b|多少钱|价格|怎么卖/],
    ['stock', /\b(existencias?|disponibles?|disponibilidad|stock|available)\b|有货|现货|库存/],
    ['box', /\b(cajas?|bultos?|box|boxes|cartons?)\b|一箱|整箱|每箱/],
    ['shipping', /\b(envi(o|os|an|as|ar|arian|arlo|arme)|flete|paqueteria|mandan|shipping|ship|deliver|delivery)\b|运费|邮费|快递|寄到|能寄/],
    ['offers', /\b(descuentos?|rebajas?|promo(s|cion|ciones)?|ofertas?|mejor precio|mas barat[oa]s?|discounts?|promotions?|cheaper)\b|优惠|便宜|折扣|打折/],
    ['hello', /^\W*(hola|buenas|buen dia|buen(os|as) (dias|tardes|noches)|que tal|hi|hello|hey)( (hola|buenas|buen dia|buen(os|as) (dias|tardes|noches)|que tal))?\W*$|^(你好|您好)[啊呀！!。 ]*$/],
];
/** An order on its way, money, a complaint: only somebody of the team can say something to these. */
const TEAM = /\b(pedidos?|orden|pague|pagos?|pagar|deposit\w*|transfer\w*|comprobante|rastre\w*|guia|factur\w*|devol\w*|garantia|reclam\w*|orders?|paid|payment|invoice|refund|tracking)\b|订单|付款|付了|发票|退货|退款|单号/;
/** Whether the red one is there, or size M: the page does not know. */
const KIND = /\b(colou?r(es|s)?|tallas?|medidas?|modelos?|otr[oa]s?|sizes?)\b|颜色|尺码|别的/;
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const inOwnWords = (text: string, p: Goods | null | undefined): Set<Asked> => {
    const said = plain(text);
    if (TEAM.test(said)) return new Set();
    return new Set(ASKED.filter(([what, words]) => words.test(said)
        && !(what === 'stock' && KIND.test(said))
        // "¿Precio de la caja?" about a gift box is the price of that box.
        && !(what === 'box' && /\bcaja/.test(plain(p?.title_es ?? '')))).map(([what]) => what));
};
const spokenIn = (text: string): ChatLang => (/[\u3400-\u9fff]/.test(text) ? 'zh' : /\b(how|much|price|prices|ship|shipping|deliver|delivery|available|hello|hi|hey|box)\b/i.test(text) && !/\b(hola|precio|cu[aá]nto|env[ií]o|caja|de|la|el)\b/i.test(text) ? 'en' : 'es');

const HELLO: Words = {
    es: '¡Hola! ¿Qué producto buscas y cuántas piezas quieres? Mándanos una foto o el código, y tu código postal, para darte el total con envío.',
    en: 'Hi! What are you looking for, and how many do you want? Send us a photo or the code, and your postcode, for a total with shipping.',
    zh: '你好！想找什么货，要几件？发张照片或者货号，再告诉我们邮编，就能算出含运费的总价。',
};
/** `told`: what has been said already. `name`: of a product further up in the conversation, so that nobody takes it for another. */
const ownAnswer = (asked: Set<Asked>, p: Goods | null | undefined, l: ChatLang, told: Set<Asked>, name?: string): string | null => {
    const first = p?.tiers[0];
    if (!p || !first) return (asked.has('shipping') ? SHIPPING : asked.has('offers') ? OFFERS : asked.has('hello') ? HELLO : FIND)[l];
    if (!p.in_stock) return GONE[l];
    if ([...asked].every(a => a === 'offers')) return OFFERS[l];
    const many = Number(p.pack ?? 0) > 1, box = Number(p.box_units ?? 0), $ = amount(first.price);
    const units = (n: number): string => ({ es: many ? (n === 1 ? 'paquete' : 'paquetes') : n === 1 ? 'pieza' : 'piezas', en: many ? (n === 1 ? 'pack' : 'packs') : n === 1 ? 'piece' : 'pieces', zh: many ? '包' : '件' })[l];
    const each = { es: many ? `por paquete de ${p.pack}` : 'c/u', en: many ? `per pack of ${p.pack}` : 'each', zh: '' }[l];
    const parts: string[] = [];
    if (['price', 'stock', 'hello'].some(a => asked.has(a as Asked)) || (asked.has('box') && !told.has('price'))) parts.push({
        es: `${asked.has('hello') ? '¡Hola! ' : ''}${name ? `${name}: ${asked.has('stock') ? 'aparece disponible,' : 'cuesta'}` : asked.has('stock') ? 'Aparece disponible:' : 'El producto cuesta'} $${$} ${each}, desde ${first.min} ${units(first.min)}.`,
        en: `${asked.has('hello') ? 'Hi! ' : ''}${name ? `${name}:${asked.has('stock') ? ' it shows as available,' : ''}` : asked.has('stock') ? 'It shows as available:' : 'The product is'} $${$} ${each}, from ${first.min} ${units(first.min)}.`,
        zh: `${asked.has('hello') ? '你好！' : ''}${name ? `${name}：` : ''}${asked.has('stock') ? '网上显示有货：' : ''}${many ? `一包（${p.pack} 件）` : '一件'} ${$} 比索，${first.min} ${units(first.min)}起。`,
    }[l]);
    if (asked.has('box') && box > 1 && box >= first.min) {
        const whole = amount(box * [...p.tiers].reverse().find(t => t.min <= box)!.price);
        parts.push({ es: `La caja trae ${box} ${units(box)} y sale en $${whole}.`, en: `The box holds ${box} ${units(box)} and comes to $${whole}.`, zh: `一箱 ${box} ${units(box)}，共 ${whole} 比索。` }[l]);
    }
    if (asked.has('shipping')) parts.push(COSTS[l]);
    if (asked.has('offers') || (asked.has('shipping') && !told.has('offers'))) parts.push(OFFERS[l]);
    if (parts.length === 0) return null;
    if (!told.has('total')) parts.push({
        es: `Antes de que pagues te confirmamos existencia y total. ¿Cuánt${many ? 'os paquetes' : 'as piezas'} quieres y cuál es tu código postal?`,
        en: `Before you pay we confirm stock and the total. How many ${units(2)} do you want, and what is your postcode?`,
        zh: `付款前我们会确认有货和总价。你要几${units(2)}？邮编是多少？`,
    }[l]);
    return parts.join(l === 'zh' ? '' : ' ');
};

/**
 * What the page says in a conversation, by message. Own words are understood until somebody of the team answers, an order is sent or
 * a photo comes, which only a person can see; from then on they talk to somebody. Nothing is said twice.
 */
export const answersAtOnce = (messages: readonly ChatMessage[], goodsOf: (code: string) => Goods | null | undefined, language?: ChatLang): Map<number, string> => {
    const answers = new Map<number, string>(), told = new Set<Asked>();
    let alone = true, about: string | null = null;
    for (const m of messages) {
        if (m.side !== 'customer' || m.order || m.photo) { alone = false; continue; }
        // A product comes along once; what follows is still about it. Another one has its own price.
        if (m.about && m.about !== about) { about = m.about; told.delete('price'); told.delete('box'); }
        const p = about ? goodsOf(about) : null, ready = answerAtOnce(m, p, language);
        if (ready) {
            answers.set(m.id, ready);
            if (LANGS.some(l => QUESTIONS.shipping('')[l] === m.text)) told.add('shipping');
            else if (m.about && p?.in_stock && LANGS.some(l => QUESTIONS.stock(m.about!)[l] === m.text)) told.add('price').add('total');
            told.add('hello');
            continue;
        }
        // The product is still being read: a moment later the page knows more.
        if (!alone || !m.text || Date.parse(m.at) < OWN || (about && !p)) continue;
        const asked = inOwnWords(m.text, p), news = new Set([...asked].filter(a => !told.has(a === 'stock' ? 'price' : a)));
        const said = news.size > 0 ? ownAnswer(news, p, language ?? spokenIn(m.text), told, m.about ? undefined : p?.title_es) : null;
        if (!said) continue;
        answers.set(m.id, said);
        for (const a of news) told.add(a === 'stock' ? 'price' : a);
        told.add('hello');
        if (p && news.has('hello')) told.add('price');
        if (p?.in_stock && [...news].some(a => a !== 'offers')) told.add('total');
    }
    return answers;
};
