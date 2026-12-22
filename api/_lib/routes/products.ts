import { Router } from 'express';
import { analyzeImage } from '../controllers/aiController.js';
import {
    createProduct,
    deleteOwnProduct,
    getProducts,
    getProductById,
    updateOwnProduct,
    updateOwnProductStatus,
} from '../controllers/productController.js';
import { requireAuth } from '../middleware/userAuth.js';
import { interpret, listSaved, pickSearch, save, understandSearch, updateSaved, matchSaved } from '../controllers/discoveryController.js';
import { requireCronSecret } from '../controllers/cronController.js';

/** Product catalogue + AI image analysis. */
export const productsRouter = Router();

productsRouter.post('/api/analyze', requireAuth, analyzeImage);
productsRouter.post('/api/products', requireAuth, createProduct);
productsRouter.get('/api/products', getProducts);
productsRouter.get('/api/products/:id', getProductById);
productsRouter.patch('/api/products/:id/status', requireAuth, updateOwnProductStatus);
productsRouter.patch('/api/products/:id', requireAuth, updateOwnProduct);
productsRouter.delete('/api/products/:id', requireAuth, deleteOwnProduct);

// Photos and the first Android versions use the POST; words go through the cacheable GET.
productsRouter.post('/api/search-intent', requireAuth, interpret);
productsRouter.get('/api/search-understand', understandSearch);
productsRouter.get('/api/search-pick', pickSearch);
productsRouter.get('/api/saved-searches', requireAuth, listSaved);
productsRouter.post('/api/saved-searches', requireAuth, save);
productsRouter.patch('/api/saved-searches/:id', requireAuth, updateSaved);
productsRouter.delete('/api/saved-searches/:id', requireAuth, updateSaved);
productsRouter.get('/api/cron/saved-searches', requireCronSecret, matchSaved);
