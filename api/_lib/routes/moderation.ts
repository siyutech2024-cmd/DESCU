import { Router } from 'express';
import { requireAuth } from '../middleware/userAuth.js';
import { requireAdmin } from '../middleware/adminAuth.js';
import { createReport, blockUser, unblockUser, getMyBlocks, listUserReports, decideUserReport } from '../controllers/moderationController.js';

/** Reports & blocks. All routes require a signed-in user; reading and closing reports requires an admin. */
export const moderationRouter = Router();

moderationRouter.post('/api/reports', requireAuth, createReport);
moderationRouter.get('/api/blocks', requireAuth, getMyBlocks);
moderationRouter.post('/api/blocks', requireAuth, blockUser);
moderationRouter.delete('/api/blocks/:userId', requireAuth, unblockUser);

moderationRouter.get('/api/admin/user-reports', requireAdmin, listUserReports);
moderationRouter.patch('/api/admin/user-reports/:id', requireAdmin, decideUserReport);
