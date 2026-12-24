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
