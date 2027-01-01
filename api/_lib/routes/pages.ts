import { Router, type RequestHandler } from 'express';
import { chatgptLink } from '../domain/askChatGPT.js';
import { requireAdmin } from '../middleware/adminAuth.js';
import { requireAuth } from '../middleware/userAuth.js';
import {
    adminChinesePage, adminCreatePage, adminDeletePage, adminDraftPage, adminHotWords, adminListPages, adminPreviewPage, adminUpdatePage, cover, listPages, listWanted, readPage,
} from '../controllers/pageController.js';
import { noteOpened } from '../services/chatgptService.js';
import { adminDropPromo, adminListPromos, adminSavePromos, readPromo } from '../controllers/promoController.js';
import { adminChangeRequest, adminListRequests, closeRequest, myRequests, postRequest } from '../controllers/requestController.js';

/** Guides, wanted pages and themes, the requests people post on them, and the promotions of other shops. */
export const pagesRouter = Router();
const r = pagesRouter;

/** Short addresses to say, print and send; where they lead can change without printing anything again. */
const toChatGPT: RequestHandler = (req, res) => { noteOpened(req); res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }); res.redirect(302, chatgptLink(req.params.shop)); };

r.get('/api/pages', listPages);
r.get('/api/pages/:kind/:slug', readPage);
r.get('/portada/:kind/:file', cover);
r.get('/chatgpt', toChatGPT);
r.get('/chatgpt/:shop', toChatGPT);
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
r.get('/api/promo', readPromo);
r.get('/api/admin/promo', requireAdmin, adminListPromos);
r.post('/api/admin/promo', requireAdmin, adminSavePromos);
r.delete('/api/admin/promo/:id', requireAdmin, adminDropPromo);
