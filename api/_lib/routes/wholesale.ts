import { Router } from 'express';
import { requireAdmin } from '../middleware/adminAuth.js';
import { requireAuth } from '../middleware/userAuth.js';
import { listWholesale, wholesaleFront, wholesaleProduct, wholesaleProposal, wholesaleShelf } from '../controllers/wholesaleController.js';
import {
    absentWholesale, adminListWholesale, changeManyWholesale, changeWholesale, createWholesale, deleteWholesale, importWholesale, knownWholesale, repriceWholesale, sortWholesale, suggestWholesale, updateWholesale,
} from '../controllers/wholesaleAdminController.js';
import {
    adminDeleteWholesaleOrder, adminListWholesaleOrders, adminPlaceWholesaleOrder, adminUpdateWholesaleOrder, placeWholesaleOrder,
} from '../controllers/wholesaleOrderController.js';
import { adminChangePartner, adminListPartners, adminPayPartner, joinPartners, myPartnership } from '../controllers/wholesalePartnerController.js';
import {
    adminAnswerChat, adminChangeChat, adminDeleteChat, adminListChats, adminOpenChat, adminReadChat, adminTranslate, adminWatchChats, lookIntoChat, reachMe, sayInChat,
} from '../controllers/wholesaleChatController.js';

/** Wholesale (Mayoreo): public catalogue, admin upkeep, and a record of the lists that go out by WhatsApp, where orders are closed. */
export const wholesaleRouter = Router();
const r = wholesaleRouter;

r.get('/api/mayoreo/front', wholesaleFront);
r.get('/api/mayoreo/shelf', wholesaleShelf);
r.get('/api/mayoreo/products', listWholesale);
r.get('/api/mayoreo/products/:code', wholesaleProduct);
r.get('/api/mayoreo/proposal', wholesaleProposal);
r.post('/api/mayoreo/orders', placeWholesaleOrder);
r.get('/api/mayoreo/partner', requireAuth, myPartnership);
r.post('/api/mayoreo/partner', requireAuth, joinPartners);
r.get('/api/admin/mayoreo/products', requireAdmin, adminListWholesale);
r.post('/api/admin/mayoreo/products', requireAdmin, createWholesale);
r.patch('/api/admin/mayoreo/products', requireAdmin, changeManyWholesale);
r.post('/api/admin/mayoreo/import', requireAdmin, importWholesale);
r.post('/api/admin/mayoreo/known', requireAdmin, knownWholesale);
r.post('/api/admin/mayoreo/absent', requireAdmin, absentWholesale);
r.post('/api/admin/mayoreo/reprice', requireAdmin, repriceWholesale);
r.post('/api/admin/mayoreo/sort', requireAdmin, sortWholesale);
r.post('/api/admin/mayoreo/suggest', requireAdmin, suggestWholesale);
r.put('/api/admin/mayoreo/products/:id', requireAdmin, updateWholesale);
r.patch('/api/admin/mayoreo/products/:id', requireAdmin, changeWholesale);
r.delete('/api/admin/mayoreo/products/:id', requireAdmin, deleteWholesale);
r.get('/api/admin/mayoreo/orders', requireAdmin, adminListWholesaleOrders);
r.post('/api/admin/mayoreo/orders', requireAdmin, adminPlaceWholesaleOrder);
r.patch('/api/admin/mayoreo/orders/:id', requireAdmin, adminUpdateWholesaleOrder);
r.delete('/api/admin/mayoreo/orders/:id', requireAdmin, adminDeleteWholesaleOrder);
r.get('/api/admin/mayoreo/partners', requireAdmin, adminListPartners);
r.patch('/api/admin/mayoreo/partners/:id', requireAdmin, adminChangePartner);
r.post('/api/admin/mayoreo/partners/:id/payout', requireAdmin, adminPayPartner);

// Customer service on the site: customers write from the pages of Mayoreo, the team answers in the back office.
r.post('/api/mayoreo/chat', lookIntoChat);
r.post('/api/mayoreo/chat/messages', sayInChat);
r.post('/api/mayoreo/chat/reach', reachMe);
r.get('/api/admin/mayoreo/chats', requireAdmin, adminListChats);
r.post('/api/admin/mayoreo/chats', requireAdmin, adminOpenChat);
r.post('/api/admin/mayoreo/chats/translate', requireAdmin, adminTranslate);
r.put('/api/admin/mayoreo/chats/watch', requireAdmin, adminWatchChats);
r.get('/api/admin/mayoreo/chats/:id', requireAdmin, adminReadChat);
r.patch('/api/admin/mayoreo/chats/:id', requireAdmin, adminChangeChat);
r.delete('/api/admin/mayoreo/chats/:id', requireAdmin, adminDeleteChat);
r.post('/api/admin/mayoreo/chats/:id/messages', requireAdmin, adminAnswerChat);
