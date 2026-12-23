import { Router } from 'express';
import { requireAdmin } from '../middleware/adminAuth.js';
import {
    adminListWholesale, createWholesale, deleteWholesale, importWholesale, listWholesale, suggestWholesale, toggleManyWholesale, toggleWholesale, updateWholesale, wholesaleFront,
} from '../controllers/wholesaleController.js';
import {
    adminDeleteWholesaleOrder, adminListWholesaleOrders, adminPlaceWholesaleOrder, adminUpdateWholesaleOrder, placeWholesaleOrder,
} from '../controllers/wholesaleOrderController.js';

/** Wholesale (Mayoreo): public catalogue, admin upkeep, and a record of the lists that go out by WhatsApp, where orders are closed. */
export const wholesaleRouter = Router();
const r = wholesaleRouter;

r.get('/api/mayoreo/products', listWholesale);
r.get('/api/mayoreo/front', wholesaleFront);
r.post('/api/mayoreo/orders', placeWholesaleOrder);
r.get('/api/admin/mayoreo/products', requireAdmin, adminListWholesale);
r.post('/api/admin/mayoreo/products', requireAdmin, createWholesale);
r.patch('/api/admin/mayoreo/products', requireAdmin, toggleManyWholesale);
r.post('/api/admin/mayoreo/import', requireAdmin, importWholesale);
r.post('/api/admin/mayoreo/suggest', requireAdmin, suggestWholesale);
r.put('/api/admin/mayoreo/products/:id', requireAdmin, updateWholesale);
r.patch('/api/admin/mayoreo/products/:id', requireAdmin, toggleWholesale);
r.delete('/api/admin/mayoreo/products/:id', requireAdmin, deleteWholesale);
r.get('/api/admin/mayoreo/orders', requireAdmin, adminListWholesaleOrders);
r.post('/api/admin/mayoreo/orders', requireAdmin, adminPlaceWholesaleOrder);
r.patch('/api/admin/mayoreo/orders/:id', requireAdmin, adminUpdateWholesaleOrder);
r.delete('/api/admin/mayoreo/orders/:id', requireAdmin, adminDeleteWholesaleOrder);
