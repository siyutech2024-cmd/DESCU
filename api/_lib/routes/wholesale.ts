import { Router } from 'express';
import { requireAdmin } from '../middleware/adminAuth.js';
import {
    adminListWholesale, createWholesale, deleteWholesale, listWholesale, suggestWholesale, toggleWholesale, updateWholesale,
} from '../controllers/wholesaleController.js';

/** Wholesale catalogue (Mayoreo): public list, admin upkeep. Orders are closed over WhatsApp. */
export const wholesaleRouter = Router();
const r = wholesaleRouter;

r.get('/api/mayoreo/products', listWholesale);
r.get('/api/admin/mayoreo/products', requireAdmin, adminListWholesale);
r.post('/api/admin/mayoreo/products', requireAdmin, createWholesale);
r.post('/api/admin/mayoreo/suggest', requireAdmin, suggestWholesale);
r.put('/api/admin/mayoreo/products/:id', requireAdmin, updateWholesale);
r.patch('/api/admin/mayoreo/products/:id', requireAdmin, toggleWholesale);
r.delete('/api/admin/mayoreo/products/:id', requireAdmin, deleteWholesale);
