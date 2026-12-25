import { Router } from 'express';
import { requireAuth } from '../middleware/userAuth.js';
import { requireAdmin } from '../middleware/adminAuth.js';
import { listNotifications, markRead, unreadCount } from '../controllers/notificationController.js';
import { addDevice, getSettings, noticeStatus, putSettings, removeDevice, stopMails, testMail } from '../controllers/noticeSettingsController.js';

/** In-app notifications (the bell). */
export const notificationsRouter = Router();

notificationsRouter.get('/api/notifications', requireAuth, listNotifications);
notificationsRouter.get('/api/notifications/unread-count', requireAuth, unreadCount);
notificationsRouter.post('/api/notifications/read', requireAuth, markRead);

// How else a person is told: by e-mail, and on their browsers and phones.
notificationsRouter.get('/api/notices/settings', requireAuth, getSettings);
notificationsRouter.put('/api/notices/settings', requireAuth, putSettings);
notificationsRouter.post('/api/notices/devices', requireAuth, addDevice);
notificationsRouter.post('/api/notices/devices/remove', requireAuth, removeDevice);
notificationsRouter.get('/api/notices/stop', stopMails);
notificationsRouter.post('/api/notices/stop', stopMails);
notificationsRouter.get('/api/admin/notices', requireAdmin, noticeStatus);
notificationsRouter.post('/api/admin/notices/test', requireAdmin, testMail);
