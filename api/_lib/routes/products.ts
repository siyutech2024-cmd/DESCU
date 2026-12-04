import { Router } from 'express';
import { analyzeImage } from '../controllers/aiController.js';
import { createProduct, deleteOwnProduct, getProducts, getProductById, updateOwnProduct, updateOwnProductStatus } from '../controllers/productController.js';
import { requireAuth } from '../middleware/userAuth.js';

/** Product catalogue + AI image analysis. */
export const productsRouter = Router();

productsRouter.post('/api/analyze', requireAuth, analyzeImage);
productsRouter.post('/api/products', requireAuth, createProduct);
productsRouter.get('/api/products', getProducts);
productsRouter.get('/api/products/:id', getProductById);
productsRouter.patch('/api/products/:id/status', requireAuth, updateOwnProductStatus);
productsRouter.patch('/api/products/:id', requireAuth, updateOwnProduct);
productsRouter.delete('/api/products/:id', requireAuth, deleteOwnProduct);
