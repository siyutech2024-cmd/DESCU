import { Router } from 'express';
import { requireAuth } from '../middleware/userAuth.js';
import { askListing, countView, getAssistantSettings, getInsights, listAssistants, saveAssistantSettings } from '../controllers/assistantController.js';
import { checkPrice } from '../controllers/aiController.js';

/** AI help around a listing: used price, answers for buyers, the seller's assistant. */
export const assistantRouter = Router();
const r = assistantRouter;

r.post('/api/price-check', requireAuth, checkPrice);
r.get('/api/assistants', requireAuth, listAssistants);
r.get('/api/products/:id/insights', getInsights);
r.post('/api/products/:id/ask', requireAuth, askListing);
r.post('/api/products/:id/view', countView);
r.get('/api/products/:id/assistant', requireAuth, getAssistantSettings);
r.put('/api/products/:id/assistant', requireAuth, saveAssistantSettings);
