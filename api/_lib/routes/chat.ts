import { Router } from 'express';
import { requireAuth } from '../middleware/userAuth.js';
import {
    createConversation,
    deleteConversation,
    deleteConversations,
    getConversation,
    getMessages,
    getUserConversations,
    listConversations,
    markConversations,
    markMessagesAsRead,
    sendMany,
    sendMessage,
} from '../controllers/chatController.js';
import { talkShipping } from '../controllers/shippingTalkController.js';

/** Conversations & messages. Every route requires a signed-in participant. */
export const chatRouter = Router();

chatRouter.post('/api/conversations', requireAuth, createConversation);
chatRouter.get('/api/conversations', requireAuth, listConversations);
chatRouter.post('/api/conversations/marks', requireAuth, markConversations);
chatRouter.post('/api/conversations/delete', requireAuth, deleteConversations);
chatRouter.post('/api/conversations/:conversationId/shipping', requireAuth, talkShipping);
chatRouter.get('/api/users/:userId/conversations', requireAuth, getUserConversations);
chatRouter.get('/api/conversations/:conversationId', requireAuth, getConversation);
chatRouter.post('/api/messages', requireAuth, sendMessage);
chatRouter.post('/api/messages/many', requireAuth, sendMany);
chatRouter.get('/api/messages/:conversationId', requireAuth, getMessages);
chatRouter.put('/api/messages/:conversationId/read', requireAuth, markMessagesAsRead);
chatRouter.delete('/api/conversations/:conversationId', requireAuth, deleteConversation);
