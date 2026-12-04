import { Router } from 'express';
import { requireAuth } from '../middleware/userAuth.js';
import { listNotifications, markRead, unreadCount } from '../controllers/notificationController.js';

/** In-app notifications (the bell). */
export const notificationsRouter = Router();

notificationsRouter.get('/api/notifications', requireAuth, listNotifications);
notificationsRouter.get('/api/notifications/unread-count', requireAuth, unreadCount);
notificationsRouter.post('/api/notifications/read', requireAuth, markRead);
