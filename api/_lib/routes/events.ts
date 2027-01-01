import { Router } from 'express';
import { requireAdmin } from '../middleware/adminAuth.js';
import { chatgptNumbers, eventNumbers, takeEvents } from '../controllers/eventsController.js';

/** What visitors do (src/lib/events.ts), and the numbers the back office shows. */
export const eventsRouter = Router();
eventsRouter.post('/api/e', takeEvents);
eventsRouter.get('/api/admin/numbers', requireAdmin, eventNumbers);
eventsRouter.get('/api/admin/numbers/chatgpt', requireAdmin, chatgptNumbers);
