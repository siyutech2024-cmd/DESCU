import { supabase } from '../db/supabase.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';
import { isBlockedBetween } from '../services/moderationService.js';
import { answerMessageLater } from '../services/sellerAssistantService.js';
import { goneUntil, isAfter, revived, withCleared } from '../domain/chatDeletion.js';
import { SYSTEM_SENDER, imagePrefixesFromEnv, validateMessagePayload } from '../domain/chatMessages.js';
import { asyncHandler, badRequest, forbidden, notFound, parseBody, parseParams, parseQuery } from '../lib/http.js';
import { isUuid } from '../lib/uuid.js';
import { betweenRealPeople, describeConversations, forApp, isParticipant, otherOf, setMarks, type ConversationRow } from '../services/chatListService.js';
import { tellNewMessage } from '../services/messageNotices.js';
import {
    ConversationIdParamSchema,
    CreateConversationSchema,
    DeleteConversationsSchema,
    GetMessagesQuerySchema,
    ListConversationsQuerySchema,
    MarkConversationsSchema,
    SendManySchema,
    SendMessageSchema,
} from '../schemas/chat.js';

export { isParticipant };

/**
 * Chat controller.
 *
 * All handlers run behind `requireAuth` and use the service-role client, so RLS does
 * NOT protect these queries — every handler must verify that `req.user.id` is a
 * participant of the conversation it touches. Identifiers coming from the client are
 * validated as UUIDs (zod schemas) before being used in any filter (PostgREST `.or()`
 * filters are strings, so unvalidated input there is an injection vector).
 */

/** Load a conversation (id already validated as a UUID) and assert the caller participates; throws 404/403. */
export const loadOwnConversation = async (conversationId: string, userId: string): Promise<ConversationRow> => {
    const { data, error } = await supabase
        .from('conversations')
        .select('id, product_id, user1_id, user2_id, updated_at, deleted_by, deleted_at')
        .eq('id', conversationId)
        .maybeSingle();

    if (error) throw error;
    if (!data) throw notFound('Conversation not found');
    if (!isParticipant(data, userId)) throw forbidden('Not a participant of this conversation');
    return data as ConversationRow;
};

// 创建（或获取已存在的）对话 —— 调用者必须是双方之一
export const createConversation = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { product_id, user1_id, user2_id } = parseBody(CreateConversationSchema, req.body);

    if (user1_id === user2_id) throw badRequest('Cannot start a conversation with yourself');
    if (userId !== user1_id && userId !== user2_id) throw forbidden('You must be a participant of the conversation');

    const { data: product, error: productError } = await supabase
        .from('products')
        .select('id, seller_id')
        .eq('id', product_id)
        .maybeSingle();
    if (productError) throw productError;
    if (!product) throw notFound('Product not found');

    const otherId = userId === user1_id ? user2_id : user1_id;
    if (product.seller_id !== userId && product.seller_id !== otherId) {
        throw badRequest('Conversation must include the product seller');
    }
    if (await isBlockedBetween(userId, otherId)) throw forbidden('You cannot message this user');

    // ids are validated UUIDs above, so interpolation into the filter is safe
    const { data: existing, error: existingError } = await supabase
        .from('conversations')
        .select('*')
        .eq('product_id', product_id)
        .or(`and(user1_id.eq.${user1_id},user2_id.eq.${user2_id}),and(user1_id.eq.${user2_id},user2_id.eq.${user1_id})`)
        .limit(1)
        .maybeSingle();
    if (existingError) throw existingError;
    if (existing) return res.json(forApp(existing));

    const { data, error } = await supabase
        .from('conversations')
        .insert([{ product_id, user1_id, user2_id }])
        .select()
        .single();
    if (error) throw error;

    res.status(201).json(forApp(data));
});

const PAGE = 200;
/** One page of somebody's chats, newest first. A chat this person deleted stays away until something new is written in it. */
const pageOf = async (userId: string, before?: string) => {
    let query = supabase.from('conversations').select('*').or(`user1_id.eq.${userId},user2_id.eq.${userId}`).order('updated_at', { ascending: false }).limit(PAGE);
    if (before) query = query.lt('updated_at', before);
    const { data, error } = await query;
    if (error) throw error;
    const rows = (data ?? []) as ConversationRow[];
    const conversations = await describeConversations(rows.filter(betweenRealPeople), userId);
    return { conversations: conversations.filter(c => !c.cleared_at || c.last_message), next: rows.length === PAGE ? rows[rows.length - 1].updated_at : null };
};

// 获取当前用户的所有对话（URL 中的 userId 必须等于登录用户）—— 旧版 App 用
export const getUserConversations = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    if (req.params.userId !== userId) throw forbidden('Cannot read another user\'s conversations');
    res.json((await pageOf(userId)).conversations);
});

/** GET /api/conversations?before=<updated_at> — `next` is the cursor of the page after this one, null at the end. */
export const listConversations = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { before } = parseQuery(ListConversationsQuerySchema, req.query);
    res.json(await pageOf(req.user!.id, before));
});

// 获取单个对话（仅参与者）：从通知、下单页或链接直接打开时用，不必等整张列表。
// 自己删过的对话也能打开（再次联系同一个卖家时会用到），只是没有删除之前的消息
export const getConversation = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { conversationId } = parseParams(ConversationIdParamSchema, req.params);
    const conversation = await loadOwnConversation(conversationId, userId);
    if (!betweenRealPeople(conversation)) throw notFound('Conversation not found');
    res.json((await describeConversations([conversation], userId))[0]);
});

/** Stores a message and tells the other person; `tell` false when a notice of its own does that. */
export const writeMessage = async (conversation: ConversationRow, senderId: string, value: { text: string; message_type: string; content: string | null }, tell = true) => {
    const row: Record<string, unknown> = {
        conversation_id: conversation.id,
        sender_id: senderId,
        text: value.text,
        message_type: value.message_type,
        is_read: false,
    };
    if (value.content !== null) row.content = value.content;
    const { data: message, error: msgError } = await supabase
        .from('messages')
        .insert([row])
        .select()
        .single();
    if (msgError) throw msgError;

    // Best effort: a stale updated_at only affects list ordering, never the sent message.
    const { error: convError } = await supabase
        .from('conversations')
        .update({ updated_at: new Date().toISOString(), ...revived(conversation) })
        .eq('id', conversation.id);
    if (convError) console.error('Error updating conversation:', convError);

    if (tell) tellNewMessage({ conversation, senderId, message });
    return message;
};

// 发送消息 —— sender 永远是登录用户
export const sendMessage = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { conversation_id } = parseBody(SendMessageSchema, req.body);

    const conversation = await loadOwnConversation(conversation_id, userId);

    // Text and rich cards (images / location / meetup_time) share this endpoint; the
    // server decides the card shape and stamps sender/timestamps.
    const validated = validateMessagePayload(req.body, {
        senderId: userId,
        participants: [conversation.user1_id, conversation.user2_id],
        allowedImagePrefixes: imagePrefixesFromEnv(process.env.SUPABASE_URL),
    });
    if (!validated.ok) throw badRequest(validated.error);

    const otherId = otherOf(conversation, userId);
    if (isUuid(otherId) && await isBlockedBetween(userId, otherId)) {
        throw forbidden('You cannot message this user');
    }

    const message = await writeMessage(conversation, userId, validated.value);
    res.status(201).json(message);

    // If the seller switched on their assistant for this listing it may answer after the response is out.
    if (validated.value.message_type === 'text' && message?.id) {
        answerMessageLater({ conversationId: conversation.id, productId: conversation.product_id, buyerId: userId, messageId: message.id });
    }
});

// 获取对话消息（仅参与者）
export const getMessages = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { conversationId } = parseParams(ConversationIdParamSchema, req.params);
    // `order=desc` + `before=<ISO timestamp>` is the cursor API used by the chat window
    // (newest page first, "load earlier" walks backwards). Default stays asc + offset.
    const { limit, offset, order, before } = parseQuery(GetMessagesQuerySchema, req.query);
    const conversation = await loadOwnConversation(conversationId, userId);
    const descending = order === 'desc';

    let query = supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conversation.id)
        // What support took down is gone for both.
        .is('deleted_at', null)
        .order('created_at', { ascending: !descending })
        .order('id', { ascending: !descending });
    if (before) query = query.lt('created_at', before);
    const cleared = goneUntil(conversation, userId);
    if (cleared) query = query.gt('created_at', cleared);
    query = before ? query.limit(limit) : query.range(offset, offset + limit - 1);

    const { data, error } = await query;
    if (error) throw error;

    res.json(data ?? []);
});

// 标记消息为已读（仅参与者；只能标记对方发来的消息）
export const markMessagesAsRead = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { conversationId } = parseParams(ConversationIdParamSchema, req.params);
    await readChat(await loadOwnConversation(conversationId, userId), userId);
    res.json({ success: true });
});

const readChat = async (conversation: ConversationRow, userId: string): Promise<void> => {
    let query = supabase
        .from('messages')
        .update({ is_read: true })
        .eq('conversation_id', conversation.id)
        .neq('sender_id', userId)
        // What the system writes has two readers, so each has a mark of their own.
        .neq('sender_id', SYSTEM_SENDER)
        .eq('is_read', false);
    // What was deleted unread was not read.
    const cleared = goneUntil(conversation, userId);
    if (cleared) query = query.gt('created_at', cleared);
    const { error } = await query;
    if (error) throw error;
    await setMarks(userId, [conversation.id], { read_at: new Date().toISOString() });
};

/** An order or a report may still need the messages, even when both people deleted the chat. */
const neededBySupport = async (c: ConversationRow): Promise<boolean> => {
    const [orders, reports] = await Promise.all([
        supabase.from('orders').select('id', { count: 'exact', head: true }).eq('product_id', c.product_id).in('buyer_id', [c.user1_id, c.user2_id]),
        supabase.from('reports').select('id', { count: 'exact', head: true }).eq('target_type', 'conversation').eq('target_id', c.id),
    ]);
    return !!orders.error || !!reports.error || (orders.count ?? 0) > 0 || (reports.count ?? 0) > 0;
};

/** Deletes a chat on this person's side. Once both did and no order or report needs it, it is gone for good. */
const deleteFor = async (conversation: ConversationRow, userId: string): Promise<void> => {
    const { data: newest, error: newestError } = await supabase
        .from('messages').select('created_at').eq('conversation_id', conversation.id)
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (newestError) throw newestError;

    const otherCleared = goneUntil(conversation, otherOf(conversation, userId));
    const goneForOther = !!otherCleared && !(newest && isAfter(newest.created_at, otherCleared));

    if (goneForOther && !(await neededBySupport(conversation))) {
        const { error: msgError } = await supabase.from('messages').delete().eq('conversation_id', conversation.id);
        if (msgError) throw msgError;
        const { error: convError } = await supabase.from('conversations').delete().eq('id', conversation.id);
        if (convError) throw convError;
        return;
    }

    // The clocks of the server and the database differ a little: never earlier than the last message.
    const now = new Date().toISOString();
    const at = newest && Date.parse(newest.created_at) >= Date.parse(now) ? newest.created_at : now;
    const { error } = await supabase.from('conversations')
        .update({ deleted_by: withCleared(conversation.deleted_by, userId, at) })
        .eq('id', conversation.id);
    if (error) throw error;
};

// 删除对话（仅参与者）：只从自己这边删除，对方保留。双方都删了、又没有订单或举报要用到，才真正清除
export const deleteConversation = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { conversationId } = parseParams(ConversationIdParamSchema, req.params);
    await deleteFor(await loadOwnConversation(conversationId, userId), userId);
    res.json({ success: true });
});

/** The chats among these ids that this person takes part in; the others are left out without a word. */
const loadOwn = async (ids: string[], userId: string): Promise<ConversationRow[]> => {
    const { data, error } = await supabase.from('conversations').select('id, product_id, user1_id, user2_id, updated_at, deleted_by, deleted_at').in('id', ids);
    if (error) throw error;
    return ((data ?? []) as ConversationRow[]).filter(c => isParticipant(c, userId));
};

/** POST /api/conversations/delete — several at once, each as if deleted by itself. */
export const deleteConversations = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { ids } = parseBody(DeleteConversationsSchema, req.body);
    const deleted: string[] = [];
    for (const conversation of await loadOwn(ids, userId)) { await deleteFor(conversation, userId); deleted.push(conversation.id); }
    res.json({ success: true, deleted });
});

/** POST /api/conversations/marks — puts chats out of this person's list, or back into it. */
export const markConversations = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { ids, hidden } = parseBody(MarkConversationsSchema, req.body);
    const mine = (await loadOwn(ids, userId)).map(c => c.id);
    // Never earlier than the newest message, or it would be back at once.
    await setMarks(userId, mine, { hidden_at: hidden ? new Date().toISOString() : null });
    res.json({ success: true, ids: mine });
});

/** POST /api/messages/many — the same words to several people, each in their own chat; nobody sees the others. */
export const sendMany = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const { conversation_ids, text } = parseBody(SendManySchema, req.body);
    const sent: string[] = [];
    for (const conversation of await loadOwn(conversation_ids, userId)) {
        const other = otherOf(conversation, userId);
        if (!isUuid(other) || await isBlockedBetween(userId, other)) continue;
        await writeMessage(conversation, userId, { text, message_type: 'text', content: null });
        // Whoever answers from the list has read what was asked there.
        await readChat(conversation, userId);
        sent.push(conversation.id);
    }
    res.status(201).json({ success: true, sent });
});
