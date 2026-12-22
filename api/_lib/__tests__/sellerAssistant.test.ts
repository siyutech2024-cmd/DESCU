process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import { db, resetDb } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: require('./helpers/fakeSupabase').fakeSupabase }));
const generateJson = jest.fn();
jest.mock('../lib/gemini', () => ({ generateJson: (...a: unknown[]) => generateJson(...a), isAiConfigured: () => true }));

import { checkedReply, decideOffer, introduction, mayReply, MAX_REPLIES_PER_DAY, SELLER_ACTIVE_MS } from '../domain/sellerAssistant';
import { answerMessage, answerOffer } from '../services/sellerAssistantService';

describe('offers', () => {
    const deal = { asking: 3200, floor: 2900, countersSoFar: 0 };
    it('counters below the minimum, giving way a little each time and never under it', () => {
        const prices = [0, 1, 2].map(countersSoFar => decideOffer({ ...deal, offer: 2000, countersSoFar }));
        expect(prices.map(p => (p.action === 'counter' ? p.price : null))).toEqual([3100, 3000, 2900]);
    });
    it('leaves offers at or above the minimum to the seller', () => {
        expect(decideOffer({ ...deal, offer: 2900 })).toEqual({ action: 'ask_seller' });
        expect(decideOffer({ ...deal, offer: 3100 })).toEqual({ action: 'ask_seller' });
    });
    it('stops after three counters, and when there is no room', () => {
        expect(decideOffer({ ...deal, offer: 2000, countersSoFar: 3 }).action).toBe('ask_seller');
        expect(decideOffer({ asking: 3200, floor: 3200, offer: 2000, countersSoFar: 0 }).action).toBe('ask_seller');
    });
    it('rounding never crosses the minimum', () => {
        for (let floor = 101; floor < 199; floor += 7) {
            const d = decideOffer({ asking: 200, floor, offer: 60, countersSoFar: 2 });
            expect(d.action === 'counter' && d.price).toBeGreaterThanOrEqual(floor);
        }
    });
});

describe('when it may speak', () => {
    const now = 1_000_000_000;
    it('keeps quiet while the seller is in the chat, when switched off, and after enough replies', () => {
        const ok = { enabled: true, now, sellerWroteAt: null, repliesToday: 0 };
        expect(mayReply(ok)).toBe(true);
        expect(mayReply({ ...ok, enabled: false })).toBe(false);
        expect(mayReply({ ...ok, sellerWroteAt: now - 60_000 })).toBe(false);
        expect(mayReply({ ...ok, sellerWroteAt: now - SELLER_ACTIVE_MS })).toBe(true);
        expect(mayReply({ ...ok, repliesToday: MAX_REPLIES_PER_DAY })).toBe(false);
    });
    it('blocks replies that name another price or lead off the platform', () => {
        const at = { asking: 3200 };
        expect(checkedReply('Sí, incluye el casco. Cuesta MX$3,200.', at)).toBeTruthy();
        expect(checkedReply('Te la dejo en MX$2,900.', at)).toBeNull();
        expect(checkedReply('Son 2900 pesos', at)).toBeNull();
        expect(checkedReply('Escríbeme al 55 4585 4886', at)).toBeNull();
        expect(checkedReply('Mira https://x.com', at)).toBeNull();
        expect(checkedReply('Te paso la CLABE', at)).toBeNull();
        expect(checkedReply('Mide 2.10 m y es del 2021.', at)).toBeTruthy();
        expect(checkedReply('', at)).toBeNull();
        expect(checkedReply(42, at)).toBeNull();
    });
    it('says what it is', () => {
        expect(introduction('Ana', 'es')).toContain('asistente de Ana');
        expect(introduction('Ana', 'zh')).toContain('助手');
    });
});

const listing = { id: 'p1', seller_id: 'seller', seller_name: 'Ana', title: 'Bici', description: 'Rodada 29', price: 3200, currency: 'MXN', status: 'active', images: [], deleted_at: null };
const settings = { product_id: 'p1', seller_id: 'seller', enabled: true, floor_price: 2900, answer_questions: true, negotiate: true, meetup_note: null };
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

describe('answering an offer', () => {
    const negotiation = { id: 'n1', conversation_id: 'c1', product_id: 'p1', buyer_id: 'buyer', seller_id: 'seller', original_price: 3200, offered_price: 2000, status: 'pending' };
    const seed = (over: Record<string, any[]> = {}) => resetDb({
        products: [{ ...listing }], listing_assistants: [{ ...settings }], price_negotiations: [{ ...negotiation }], messages: [], notifications: [], conversations: [{ id: 'c1' }], ...over,
    });

    it('counters, labels the card and tells both sides without leaking the minimum', async () => {
        seed();
        const changed = await answerOffer({ negotiation, product: listing });
        expect(changed).toMatchObject({ status: 'countered', counter_price: 3100 });
        const card = JSON.parse(db.messages[0].content);
        expect(card).toMatchObject({ assistant: true, counterPrice: 3100, status: 'countered' });
        expect(db.messages[0].sender_id).toBe('seller');
        expect(db.notifications.map(n => n.user_id).sort()).toEqual(['buyer', 'seller']);
        const toBuyer = JSON.stringify([db.messages, db.notifications.filter(n => n.user_id === 'buyer')]);
        expect(toBuyer).not.toContain('2900');
    });
    it('leaves good offers, switched-off listings and active sellers alone', async () => {
        seed();
        expect(await answerOffer({ negotiation: { ...negotiation, offered_price: 2950 }, product: listing })).toBeNull();
        seed({ listing_assistants: [{ ...settings, negotiate: false }] });
        expect(await answerOffer({ negotiation, product: listing })).toBeNull();
        seed({ listing_assistants: [] });
        expect(await answerOffer({ negotiation, product: listing })).toBeNull();
        seed({ messages: [{ id: 'm', conversation_id: 'c1', sender_id: 'seller', text: 'Hola', content: null, message_type: 'text', created_at: ago(60_000) }] });
        expect(await answerOffer({ negotiation, product: listing })).toBeNull();
        expect(db.price_negotiations[0].status).toBe('pending');
    });
});

describe('answering a message', () => {
    const question = { id: 'm1', conversation_id: 'c1', sender_id: 'buyer', text: '¿Qué rodada es?', content: null, message_type: 'text', created_at: ago(1000) };
    const ask = () => answerMessage({ conversationId: 'c1', productId: 'p1', buyerId: 'buyer', messageId: 'm1', settleMs: 0 });
    const seed = (over: Record<string, any[]> = {}) => resetDb({
        products: [{ ...listing }], listing_assistants: [{ ...settings }], messages: [{ ...question }], notifications: [], conversations: [{ id: 'c1' }], ...over,
    });
    beforeEach(() => generateJson.mockReset());

    it('answers as the assistant, introducing itself once', async () => {
        seed();
        generateJson.mockResolvedValue({ reply: 'Es rodada 29.', needsSeller: false, question: '', language: 'es' });
        expect(await ask()).toBe('answered');
        const sent = db.messages[1];
        expect(sent.text).toBe('Hola, soy el asistente de Ana en DESCU. Es rodada 29.');
        expect(JSON.parse(sent.content)).toEqual({ assistant: true });
        // The model never learns that a minimum exists.
        expect(JSON.stringify(generateJson.mock.calls)).not.toMatch(/2900|floor|m[ií]nimo/i);
    });
    it('passes on what the listing does not say', async () => {
        seed();
        generateJson.mockResolvedValue({ reply: 'Le pregunto a Ana.', needsSeller: true, question: '¿Tiene factura?', language: 'es' });
        expect(await ask()).toBe('asked_seller');
        expect(db.notifications[0]).toMatchObject({ user_id: 'seller', body: '¿Tiene factura?' });
    });
    it('sends nothing when the reply breaks a rule, but tells the seller', async () => {
        seed();
        generateJson.mockResolvedValue({ reply: 'Va, te la dejo en MX$2,000', needsSeller: false, question: '', language: 'es' });
        expect(await ask()).toBe('asked_seller');
        expect(db.messages).toHaveLength(1);
        expect(db.notifications).toHaveLength(1);
    });
    it('stays quiet for switched-off listings, sold items, newer messages and active sellers', async () => {
        generateJson.mockResolvedValue({ reply: 'Sí.', needsSeller: false, question: '', language: 'es' });
        seed({ listing_assistants: [{ ...settings, enabled: false }] });
        expect(await ask()).toBe('quiet');
        seed({ products: [{ ...listing, status: 'sold' }] });
        expect(await ask()).toBe('quiet');
        seed({ messages: [{ ...question }, { ...question, id: 'm2', created_at: ago(10) }] });
        expect(await ask()).toBe('quiet');
        seed({ messages: [{ ...question, id: 'm0', sender_id: 'seller', text: 'Voy', created_at: ago(5000) }, { ...question }] });
        expect(await ask()).toBe('quiet');
        expect(generateJson).not.toHaveBeenCalled();
    });
});
