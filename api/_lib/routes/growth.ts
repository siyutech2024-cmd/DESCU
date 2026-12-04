import { Router } from 'express';
import { requireAuth } from '../middleware/userAuth.js';
import { requireAdmin } from '../middleware/adminAuth.js';
import { confirmPromotion, createPromotionIntent, getPlans, grantPromotion, myPromotions } from '../controllers/promotionController.js';
import { decide, getMyVerification, getUploadUrls, listVerifications, submitVerification } from '../controllers/verificationController.js';

/** Paid promotion ("Destacar") and identity verification ("Vendedor verificado"). */
export const growthRouter = Router();
const r = growthRouter;

r.get('/api/promotions/plans', getPlans);
r.post('/api/promotions/intent', requireAuth, createPromotionIntent);
r.post('/api/promotions/confirm', requireAuth, confirmPromotion);
r.get('/api/promotions/mine', requireAuth, myPromotions);
r.post('/api/admin/promotions/grant', requireAdmin, grantPromotion);

r.get('/api/verification', requireAuth, getMyVerification);
r.post('/api/verification/upload-urls', requireAuth, getUploadUrls);
r.post('/api/verification', requireAuth, submitVerification);
r.get('/api/admin/verifications', requireAdmin, listVerifications);
r.post('/api/admin/verifications/:id/decide', requireAdmin, decide);
