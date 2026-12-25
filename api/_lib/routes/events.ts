import { Router } from 'express';
import { requireAdmin } from '../middleware/adminAuth.js';
import { eventNumbers, takeEvents } from '../controllers/eventsController.js';

/** What visitors do (src/lib/events.ts), and the numbers the back office shows. */
export const eventsRouter = Router();
eventsRouter.post('/api/e', takeEvents);
eventsRouter.get('/api/admin/numbers', requireAdmin, eventNumbers);
