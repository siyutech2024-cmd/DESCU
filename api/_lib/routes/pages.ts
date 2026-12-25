import { Router } from 'express';
import { requireAdmin } from '../middleware/adminAuth.js';
import { requireAuth } from '../middleware/userAuth.js';
import {
    adminChinesePage, adminCreatePage, adminDeletePage, adminDraftPage, adminHotWords, adminListPages, adminPreviewPage, adminUpdatePage, cover, listPages, listWanted, readPage,
} from '../controllers/pageController.js';
import { adminChangeRequest, adminListRequests, closeRequest, myRequests, postRequest } from '../controllers/requestController.js';

/** Guides, wanted pages and themes, and the requests people post on them. */
export const pagesRouter = Router();
const r = pagesRouter;

r.get('/api/pages', listPages);
r.get('/api/pages/:kind/:slug', readPage);
r.get('/portada/:kind/:file', cover);
r.get('/api/busco', listWanted);
r.post('/api/busco', postRequest);
r.get('/api/busco/mine', requireAuth, myRequests);
r.post('/api/busco/:id/close', closeRequest);
r.get('/api/admin/pages', requireAdmin, adminListPages);
r.post('/api/admin/pages', requireAdmin, adminCreatePage);
r.post('/api/admin/pages/preview', requireAdmin, adminPreviewPage);
r.post('/api/admin/pages/chinese', requireAdmin, adminChinesePage);
r.post('/api/admin/pages/draft', requireAdmin, adminDraftPage);
r.put('/api/admin/pages/:id', requireAdmin, adminUpdatePage);
r.delete('/api/admin/pages/:id', requireAdmin, adminDeletePage);
r.get('/api/admin/hot-words', requireAdmin, adminHotWords);
r.get('/api/admin/busco', requireAdmin, adminListRequests);
r.patch('/api/admin/busco/:id', requireAdmin, adminChangeRequest);
