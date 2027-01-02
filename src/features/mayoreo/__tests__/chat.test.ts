const box = (kept = new Map<string, string>()) => ({ kept, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });
const lasting = box(), visit = box();
let address = '';
Object.assign(globalThis, {
    localStorage: lasting, sessionStorage: visit,
    window: { get location() { return new URL(address); }, history: { state: null, replaceState: (_s: unknown, _t: string, to: string) => { address = new URL(to, address).href; } } },
});

jest.mock('@/services/apiConfig', () => ({ API_BASE_URL: '' }));
jest.mock('@/services/supabase', () => ({ supabase: {} }));

import { saysNothing } from '../../../../api/_lib/domain/wholesaleChat';
import { QUESTIONS, answerAtOnce, answersAtOnce } from '../chat/atOnce';
import { READY_ANSWERS, invitation, productAnswer } from '../chat/readyAnswers';

const LINK = '4jrvNUwCSvyY9GjFmNLXqQ.g34.mZqmrTSgNvxRG9b8mXPc';
/** A page that has just opened. */
const page = () => { jest.resetModules(); return require('../chat/chatLink') as typeof import('../chat/chatLink'); };
beforeEach(() => { lasting.kept.clear(); visit.kept.clear(); });

describe('a link of the team', () => {
    it('leaves the address at once, and waits until the conversation is open', () => {
        address = `https://descu.ai/mayoreo?lang=es&chat=${LINK}#x`;
        const first = page();
        first.takeChatLink();
        expect(address).toBe('https://descu.ai/mayoreo?lang=es&chat=1#x');
        expect(first.chatLink()).toBe(LINK);
        // No signal, and the page is opened again.
        const second = page();
        second.takeChatLink();
        expect(second.chatLink()).toBe(LINK);
        second.chatLinkUsed();
        expect(second.chatLink()).toBeNull();
        expect(page().chatLink()).toBeNull();
    });
    it.each(['', '?chat=1', '?chat=abc.def.ghi', '?chat=', '?lista=M-0001.12'])('nothing else is taken for one: %s', search => {
        address = `https://descu.ai/mayoreo${search}`;
        const here = page();
        here.takeChatLink();
        expect(address).toBe(`https://descu.ai/mayoreo${search}`);
        expect(here.chatLink()).toBeNull();
    });
    it('is in the words that invite a customer back', () => {
        expect(invitation('es', LINK, '1230-CJ9M')).toBe(`Hola, soy de DESCU Mayoreo. Ya vi tu pedido 1230-CJ9M. Aquí te contesto: https://descu.ai/mayoreo?chat=${LINK}`);
        expect(invitation('zh', LINK, null)).toContain(`https://descu.ai/mayoreo?chat=${LINK}`);
    });
});

describe('the key of a conversation', () => {
    const store = () => { jest.resetModules(); return require('../chat/chatStore') as typeof import('../chat/chatStore'); };
    it('is kept by the browser, and nonsense is no key', () => {
        const key = 'k'.repeat(43);
        store().keep({ key });
        expect(store().now().key).toBe(key);
        for (const bad of ['{', 'null', '"x"', '{"key":5}', '{"key":"short"}']) { lasting.kept.set('descu.mayoreo.chat.v1', bad); expect(store().now().key).toBeUndefined(); }
    });
    it('a browser that keeps nothing has it as long as the page is open', () => {
        const once = store(), key = 'k'.repeat(43), set = lasting.setItem;
        lasting.setItem = () => { throw new Error('full'); };
        once.keep({ key });
        lasting.setItem = set;
        expect(once.now().key).toBe(key);
        expect(store().now().key).toBeUndefined();
    });
    it('two answers about the same conversation become one, in order', () => {
        const m = (id: number, text: string) => ({ id, text, side: 'team' as const, at: '', photo: null, about: null, order: null });
        expect(store().joined([m(1, 'a'), m(3, 'c')], [m(2, 'b'), m(3, 'C')]).map(x => x.text)).toEqual(['a', 'b', 'C']);
    });
});

describe('answers that stand ready', () => {
    it('say something in each language, and the Chinese stands for what goes out', () => {
        for (const a of READY_ANSWERS) for (const lang of ['es', 'en', 'zh'] as const) expect(saysNothing(a[lang])).toBe(false);
        expect(new Set(READY_ANSWERS.map(a => a.id)).size).toBe(READY_ANSWERS.length);
        expect(READY_ANSWERS.every(a => /[一-鿿]/.test(a.zh) && !/[一-鿿]/.test(a.es + a.en))).toBe(true);
    });
    it('a product goes out with its price of today and its page', () => {
        const goods = { code: 'M-0002', title_es: 'Repisa grande', title_zh: '大置物架', tiers: [{ min: 2, price: 364 }] };
        expect(productAnswer(goods, 'es')).toEqual({ zh: '大置物架: $364 一件, 2 件起', said: 'Repisa grande: $364 c/u, desde 2\nhttps://descu.ai/mayoreo/M-0002' });
        expect(productAnswer({ ...goods, pack: 4, tiers: [{ min: 24, price: 12.5 }] }, 'en').said).toBe('Repisa grande: $12.50 per pack of 4, from 24\nhttps://descu.ai/mayoreo/M-0002');
    });
});

describe('what the page says at once', () => {
    const at = '2027-01-02T20:17:00Z', about = 'M-33542', goods = { tiers: [{ min: 12, price: 17 }], pack: null, in_stock: true };
    const asks = (text: string, more = {}) => ({ side: 'customer' as const, text, about, at, ...more });
    it('the price and the least of the product, in the language of the question', () => {
        expect(answerAtOnce(asks('¿Hay existencia de M-33542?'), goods)).toBe('Aparece disponible: $17 c/u, desde 12 piezas. Lo confirmamos con la bodega antes de que pagues. ¿Cuántas piezas quieres y a qué código postal va?');
        expect(answerAtOnce(asks('Is M-33542 in stock?'), goods)).toContain('$17 each, from 12 pieces');
        expect(answerAtOnce(asks('M-33542 有现货吗？'), goods)).toContain('一件 17 比索，12 件起');
        expect(answerAtOnce(asks('¿Hay existencia de M-33542?'), goods, 'zh')).toContain('一件 17 比索，12 件起');
    });
    it('a set is counted in packs', () => {
        expect(answerAtOnce(asks('¿Hay existencia de M-33542?'), { ...goods, pack: 5, tiers: [{ min: 1, price: 54.5 }] })).toContain('$54.50 por paquete de 5, desde 1 paquete. Lo confirmamos con la bodega antes de que pagues. ¿Cuántos paquetes quieres');
    });
    it('never says that something is there when it is not, or when the page does not know', () => {
        expect(answerAtOnce(asks('¿Hay existencia de M-33542?'), { ...goods, in_stock: false })).toContain('agotado');
        expect(answerAtOnce(asks('¿Hay existencia de M-33542?'), null)).toBeNull();
        expect(answerAtOnce(asks('¿Hay existencia de M-33542?'), undefined)).toBeNull();
        expect(answerAtOnce(asks('¿Hay existencia de M-33542?', { about: 'M-0001' }), goods)).toBeNull();
    });
    it('shipping is what the site charges, and a wish needs no product', () => {
        expect(answerAtOnce(asks(QUESTIONS.shipping('').es, { about: null }), null)).toBe('El envío cuesta entre $220 y $300 por paquete de hasta 25 kg, a todo México, y pagas el costo real. Para descuentos y promociones, escríbenos por WhatsApp: 55 4585 4886. ¿Qué quieres pedir y cuál es tu código postal?');
        expect(answerAtOnce(asks(QUESTIONS.find('').es), goods)).toContain('código postal');
    });
    it('leaves everything else to the team: own words, orders, its own answers, conversations from before', () => {
        for (const text of ['¿Hay existencia?', '¿Cuánto cuesta el envío a Mérida?', QUESTIONS.order('').es, '']) expect(answerAtOnce(asks(text), goods)).toBeNull();
        expect(answerAtOnce(asks('¿Hay existencia de M-33542?', { side: 'team' }), goods)).toBeNull();
        expect(answerAtOnce(asks('¿Hay existencia de M-33542?', { at: '2027-01-01T20:17:00Z' }), goods)).toBeNull();
    });
});

describe('the same in the words of the customer', () => {
    const at = '2027-02-01T20:33:00Z', mat = { title_es: 'Tapete olfativo para mascota', tiers: [{ min: 1, price: 211 }], pack: null, in_stock: true, box_units: 50 };
    const shelf: Record<string, typeof mat> = { 'M-44222': mat, 'M-0001': { ...mat, title_es: 'Caja de regalo', tiers: [{ min: 12, price: 9 }], box_units: 240 }, 'M-0002': { ...mat, in_stock: false } };
    let id = 0;
    const m = (text: string, more = {}) => ({ id: ++id, side: 'customer' as const, text, at, photo: null, about: 'M-44222' as string | null, order: null, ...more });
    const said = (...messages: ReturnType<typeof m>[]) => { const all = answersAtOnce(messages, code => shelf[code]); return messages.map(x => all.get(x.id) ?? null); };

    it('the price of a whole box and the way there, as somebody asked on 2027-01-01', () => {
        expect(said(m('Hola, precio de la caja? Envío a Tultitlan Estado de México'))[0]?.replace(/\s/g, ' ')).toBe('El producto cuesta $211 c/u, desde 1 pieza. La caja trae 50 piezas y sale en $10,550. El envío cuesta entre $220 y $300 por paquete de hasta 25 kg, a todo México, y pagas el costo real. Para descuentos y promociones, escríbenos por WhatsApp: 55 4585 4886. Antes de que pagues te confirmamos existencia y total. ¿Cuántas piezas quieres y cuál es tu código postal?');
    });
    it.each([['Precio?', 'El producto cuesta $211 c/u'], ['¿cuanto cuesta?', 'El producto cuesta'], ['a como sale', 'El producto cuesta'], ['¿Está disponible?', 'Aparece disponible: $211'], ['¿Hacen envíos a Mérida?', 'El envío cuesta entre $220 y $300'],
        ['How much is it?', 'The product is $211 each'], ['多少钱', '一件 211 比索'], ['Hola', '¡Hola! El producto cuesta $211'], ['Buenas tardes!', '¡Hola! El producto']])('%s', (text, start) => { expect(said(m(text))[0]).toContain(start); });
    it('a gift box is not a box of them, and what is gone is said', () => {
        expect(said(m('¿Precio de la caja?', { about: 'M-0001' }))[0]).toMatch(/^El producto cuesta \$9 c\/u, desde 12 piezas\. Antes/);
        expect(said(m('¿Precio?', { about: 'M-0002' }))[0]).toContain('agotado');
    });
    it('without a product it asks which one', () => {
        expect(said(m('Hola', { about: null }))[0]).toContain('¿Qué producto buscas');
        expect(said(m('precio de los termos', { about: null }))[0]).toContain('Mándanos una foto');
        expect(said(m('¿Envían a Oaxaca?', { about: null }))[0]).toContain('entre $220 y $300 por paquete');
        expect(said(m('¿Tienen promociones?', { about: null }))[0]).toBe('Para descuentos y promociones, escríbenos por WhatsApp: 55 4585 4886.');
    });
    it('sends to WhatsApp for discounts and offers', () => {
        expect(said(m('¿Me das descuento?'))[0]).toBe('Para descuentos y promociones, escríbenos por WhatsApp: 55 4585 4886.');
        expect(said(m('能便宜点吗'))[0]).toBe('折扣和优惠可以在 WhatsApp 上问：55 4585 4886。');
        const box = said(m('¿Me das descuento por caja?'))[0];
        expect(box).toContain('La caja trae 50 piezas'); expect(box).toContain('Para descuentos y promociones');
        const [a, b, c] = said(m('¿Hay descuento?'), m('¿cuánto sale el envío?'), m('¿y descuento por 20?'));
        expect(a).toContain('WhatsApp'); expect(b).toContain('entre $220 y $300'); expect(b).not.toContain('WhatsApp'); expect(c).toBeNull();
        expect(said(m('¿Me das descuento?', { about: 'M-0002' }))[0]).toContain('agotado');
    });
    it('still knows the product in the next message, and names it', () => {
        const none = { about: null };
        const [a, b, c] = said(m('¿Hacen envíos?'), m('¿y cuánto cuesta?', none), m('¿y la caja?', none));
        expect(a).toMatch(/^El envío cuesta/); expect(b).toMatch(/^Tapete olfativo para mascota: cuesta \$211 c\/u, desde 1 pieza\./); expect(c).toMatch(/^La caja trae 50 piezas/);
        expect(said(m('¿Hacen envíos?'), m('¿sigue disponible?', none))[1]).toMatch(/^Tapete olfativo para mascota: aparece disponible, \$211/);
        expect(said(m('Do you ship to Oaxaca?'), m('and the price?', none))[1]).toMatch(/^Tapete olfativo para mascota: \$211 each/);
        expect(said(m('Gracias', { about: 'M-9999' }), m('precio?', none))[1]).toBeNull();
    });
    it('another product has its own price; what the team needs is asked once', () => {
        const [a, b] = said(m('precio?'), m('¿y este cuánto cuesta?', { about: 'M-0001' }));
        expect(a).toContain('Antes de que pagues te confirmamos existencia y total'); expect(b).toBe('El producto cuesta $9 c/u, desde 12 piezas.');
        expect(said(m('¿Hay descuento?'), m('precio?'))[1]).toContain('Antes de que pagues');
        expect(said(m(QUESTIONS.find('').es), m('precio?'))[1]).toMatch(/^El producto cuesta \$211.*Antes de que pagues/);
    });
    it('says nothing twice', () => {
        const [a, b, c, d] = said(m('Hola'), m('precio?'), m('y por caja?'), m('¿y el envío?'));
        expect(a).toContain('$211'); expect(b).toBeNull();
        expect(c).toMatch(/^La caja trae 50 piezas/); expect(d).toMatch(/^El envío cuesta entre/);
        const ready = said(m(QUESTIONS.stock('M-44222').es), m('¿Está disponible?'), m('hola?'));
        expect(ready[0]).toContain('Aparece disponible'); expect(ready.slice(1)).toEqual([null, null]);
    });
    it('leaves to the team: money, orders, complaints, colours, and everything once a person answers', () => {
        for (const text of ['Ya hice el pago, ¿cuánto tarda el envío?', '¿Cuánto cuesta con factura?', '¿Está disponible en color rojo?', 'Gracias', 'Quiero 20']) expect(said(m(text))[0]).toBeNull();
        expect(said(m('precio?', { side: 'team' }), m('¿y el envío?'))).toEqual([null, null]);
        expect(said(m('', { order: '0101-WD2D' }), m('¿Cuánto cuesta el envío?'))).toEqual([null, null]);
        expect(said(m('', { photo: 'https://descu.ai/x.webp' }), m('¿Cuánto cuesta este?'))).toEqual([null, null]);
    });
    it('waits for the product, and keeps quiet about conversations from before', () => {
        expect(said(m('precio?', { about: 'M-9999' }))[0]).toBeNull();
        expect(said(m('precio?', { at: '2027-01-02T02:33:00Z' }))[0]).toBeNull();
    });
});
