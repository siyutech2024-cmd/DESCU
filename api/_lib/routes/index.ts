import type { Express } from 'express';
import { productsRouter } from './products.js';
import { chatRouter } from './chat.js';
import { ordersRouter } from './orders.js';
import { stripeRouter } from './stripe.js';
import { usersRouter } from './users.js';
import { adminRouter } from './admin.js';
import { cronRouter } from './cron.js';
import { seoLocationRouter } from './seoLocation.js';
import { ratingsRouter } from './ratings.js';
import { negotiationsRouter } from './negotiations.js';
import { systemRouter } from './system.js';
import { moderationRouter } from './moderation.js';
import { notificationsRouter } from './notifications.js';
import { growthRouter } from './growth.js';
import { marketsRouter } from './markets.js';
import { agentsRouter } from './agents.js';
import { assistantRouter } from './assistant.js';
import { eventsRouter } from './events.js';
import { wholesaleRouter } from './wholesale.js';
import { pagesRouter } from './pages.js';

/**
 * Mount every feature router. Order matters only where paths overlap:
 * ordersRouter must precede anything else matching /api/orders/*.
 */
export const registerRoutes = (app: Express): void => {
    app.use(productsRouter);
    app.use(chatRouter);
    app.use(ordersRouter);
    app.use(stripeRouter);
    app.use(usersRouter);
    app.use(adminRouter);
    app.use(cronRouter);
    app.use(seoLocationRouter);
    app.use(ratingsRouter);
    app.use(negotiationsRouter);
    app.use(moderationRouter);
    app.use(notificationsRouter);
    app.use(growthRouter);
    app.use(marketsRouter);
    app.use(agentsRouter);
    app.use(assistantRouter);
    app.use(wholesaleRouter);
    app.use(pagesRouter);
    app.use(eventsRouter);
    app.use(systemRouter);
};
