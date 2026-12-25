import { supabase } from '../db/supabase.js';
import { goneUntil, isAfter } from '../domain/chatDeletion.js';
import { SYSTEM_SENDER } from '../domain/chatMessages.js';
import { isPausedBySeller } from '../domain/sellerPause.js';
import { isUuid, uuidsOf } from '../lib/uuid.js';

/**
 * What the app shows of each chat: the thing, the other person, the last message, what is unread, the order and the offer.
 * What one person did with a chat (hidden, read up to where) stands in `chat_marks`; the other one never learns of it.
 */
export interface ConversationRow {
    id: string;
    product_id: string;
    user1_id: string;
    user2_id: string;
    updated_at: string;
    /** Who deleted it on their side, see domain/chatDeletion. Never sent to the app: it concerns the other person too. */
    deleted_by?: string[] | null;
    [key: string]: unknown;
}

export const forApp = ({ deleted_by: _by, deleted_at: _at, ...conversation }: ConversationRow) => conversation;
export const isParticipant = (conversation: Pick<ConversationRow, 'user1_id' | 'user2_id'>, userId: string): boolean =>
    conversation.user1_id === userId || conversation.user2_id === userId;
export const otherOf = (c: Pick<ConversationRow, 'user1_id' | 'user2_id'>, userId: string): string => (c.user1_id === userId ? c.user2_id : c.user1_id);
/** Rows from the first test version have people who never existed ("user-5"): nobody can answer there. */
export const betweenRealPeople = (c: Pick<ConversationRow, 'user1_id' | 'user2_id'>) => isUuid(c.user1_id) && isUuid(c.user2_id);

/** Tables and functions of migration 2026-12-25 that are not there yet: the chat works without them. */
const MISSING = new Set(['42P01', '42883', 'PGRST202', 'PGRST205']);
export const isMissing = (error: { code?: string } | null | undefined): boolean => !!error && MISSING.has(String(error.code));

export interface Mark { conversation_id: string; hidden_at: string | null; read_at: string | null; mailed_at?: string | null }
export const marksOf = async (userId: string, ids: string[]): Promise<Map<string, Mark>> => {
    if (ids.length === 0) return new Map();
    const { data, error } = await supabase.from('chat_marks').select('conversation_id, hidden_at, read_at, mailed_at').eq('user_id', userId).in('conversation_id', ids);
    if (error && !isMissing(error)) throw error;
    return new Map(((data ?? []) as Mark[]).map(m => [m.conversation_id, m]));
};
/** Writes part of the marks of some chats; the rest of each stays as it is. */
export const setMarks = async (userId: string, ids: string[], change: Partial<Omit<Mark, 'conversation_id'>>): Promise<void> => {
    if (ids.length === 0) return;
    const { error } = await supabase.from('chat_marks').upsert(ids.map(id => ({ user_id: userId, conversation_id: id, ...change })), { onConflict: 'user_id,conversation_id' });
    if (error && !isMissing(error)) throw error;
};

interface Overview { conversation_id: string; text: string | null; content: string | null; sender_id: string; message_type: string | null; created_at: string; unread: number }

/** The newest message of each chat and how many wait. One question to the database; without the function a bounded scan. */
const overviewOf = async (rows: ConversationRow[], userId: string, cleared: Map<string, string | null>, marks: Map<string, Mark>): Promise<Map<string, Overview>> => {
    const ids = rows.map(c => c.id), seen = (id: string) => marks.get(id)?.read_at ?? null;
    const answer = await supabase.rpc('chat_overview', { p_user: userId, p_ids: ids, p_cleared: ids.map(id => cleared.get(id) ?? null), p_read: ids.map(seen) });
    if (!answer.error) return new Map(((answer.data ?? []) as Overview[]).map(o => [o.conversation_id, o]));
    if (!isMissing(answer.error)) throw answer.error;

    const { data, error } = await supabase.from('messages').select('conversation_id, text, content, sender_id, message_type, created_at, is_read, deleted_at')
        .in('conversation_id', ids).order('created_at', { ascending: false }).limit(Math.min(ids.length * 25, 5000));
    if (error) throw error;
    const found = new Map<string, Overview>();
    for (const m of data ?? []) {
        if (m.deleted_at || !isAfter(m.created_at, cleared.get(m.conversation_id))) continue;
        const o = found.get(m.conversation_id) ?? { ...m, unread: 0 };
        const read = seen(m.conversation_id);
        const waits = m.sender_id === SYSTEM_SENDER && read ? isAfter(m.created_at, read) : m.sender_id !== userId && !m.is_read;
        found.set(m.conversation_id, { ...o, unread: o.unread + (waits ? 1 : 0) });
    }
    return found;
};

const OFFER = 'id, conversation_id, status, offered_price, counter_price, original_price, proposed_by, responded_at, expires_at, expired_at, created_at';

export const describeConversations = async (rows: ConversationRow[], userId: string) => {
    if (rows.length === 0) return [];
    const ids = rows.map(c => c.id), cleared = new Map(rows.map(c => [c.id, goneUntil(c, userId)]));
    const productIds = uuidsOf(rows.map(c => c.product_id)), userIds = uuidsOf(rows.flatMap(c => [c.user1_id, c.user2_id]));
    const marks = await marksOf(userId, ids);

    const [productsRes, usersRes, overview, ordersRes, offersRes] = await Promise.all([
        supabase.from('products').select('id, title, title_es, title_en, title_zh, images, seller_id, seller_name, seller_avatar, status, review_note, price, currency, delivery_type, city, deleted_at').in('id', productIds),
        supabase.from('users').select('id, name, avatar_url').in('id', userIds),
        overviewOf(rows, userId, cleared, marks),
        // The most recent order per (product, buyer) drives the order badge in the chat list.
        supabase.from('orders').select('id, status, product_id, buyer_id, seller_id, payment_method, created_at').in('product_id', productIds)
            .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`).order('created_at', { ascending: false }).limit(500),
        supabase.from('price_negotiations').select(OFFER).in('conversation_id', ids).order('created_at', { ascending: false }).limit(1000),
    ]);
    for (const r of [productsRes, usersRes, ordersRes, offersRes]) if (r.error) throw r.error;

    const productById = new Map((productsRes.data ?? []).map(p => [p.id, p])), userById = new Map((usersRes.data ?? []).map(u => [u.id, u]));
    const publicUser = (id: string) => {
        const u = userById.get(id);
        return { id, name: u?.name || id.slice(0, 8), avatar: u?.avatar_url ?? null };
    };
    // key: `${product_id}:${buyer_id}` → newest order. One that waits for the buyer's card is no news for the seller.
    const orderOf = new Map<string, { id: string; status: string }>();
    for (const o of ordersRes.data ?? []) {
        if (o.seller_id === userId && o.status === 'pending_payment' && o.payment_method === 'online') continue;
        const key = `${o.product_id}:${o.buyer_id}`;
        if (!orderOf.has(key)) orderOf.set(key, { id: o.id, status: o.status });
    }
    const offerOf = new Map<string, Record<string, unknown>>();
    for (const o of offersRes.data ?? []) if (!offerOf.has(o.conversation_id)) offerOf.set(o.conversation_id, o);

    return rows.map(conversation => {
        const product = productById.get(conversation.product_id);
        const sellerId = product?.seller_id;
        const buyerId = sellerId && conversation.user2_id === sellerId ? conversation.user1_id
            : sellerId && conversation.user1_id === sellerId ? conversation.user2_id
            : conversation.user1_id;
        const sellerInfo = sellerId
            ? { id: sellerId, name: product?.seller_name || publicUser(sellerId).name, avatar: product?.seller_avatar || publicUser(sellerId).avatar }
            : null;
        const order = orderOf.get(`${conversation.product_id}:${buyerId}`) ?? null;
        const last = overview.get(conversation.id), said = last?.created_at ? last : null;
        const hiddenAt = marks.get(conversation.id)?.hidden_at ?? null;

        return {
            ...forApp(conversation),
            cleared_at: cleared.get(conversation.id) ?? null,
            /** Out of the list until something newer is written in it. */
            hidden: !!hiddenAt && !(said && isAfter(said.created_at, hiddenAt)),
            productTitle: product?.title || null, // the client shows a localized placeholder
            productTitles: product ? { title_es: product.title_es ?? null, title_en: product.title_en ?? null, title_zh: product.title_zh ?? null } : null,
            productImage: product?.images?.[0] || '',
            product: product ? {
                status: product.deleted_at ? 'gone' : product.status === 'active' || product.status === 'sold' ? product.status : isPausedBySeller(product) ? 'paused' : 'gone',
                price: Number(product.price) || 0, currency: product.currency || 'MXN', delivery: product.delivery_type ?? 'both', city: product.city ?? null,
            } : null,
            sellerInfo,
            buyerInfo: publicUser(buyerId),
            buyer_id: buyerId,
            seller_id: sellerId ?? null,
            // The content of a card says what happened; a plain message needs none.
            last_message: said ? {
                text: said.text ?? '', sender_id: said.sender_id, message_type: said.message_type ?? 'text', created_at: said.created_at,
                ...(said.message_type && said.message_type !== 'text' && said.content ? { content: said.content } : {}),
            } : null,
            unread_count: Number(last?.unread) || 0,
            orderId: order?.id ?? null,
            orderStatus: order?.status ?? null,
            offer: offerOf.get(conversation.id) ?? null,
        };
    });
};
