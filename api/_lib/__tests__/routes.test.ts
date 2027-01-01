/**
 * Route-table regression test.
 * Guards against accidentally dropping an endpoint while moving routes between
 * feature routers. Update EXPECTED_ROUTES deliberately when the API changes.
 */
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import { createApp } from '../app';

type Route = { method: string; path: string };

const collectRoutes = (app: any): Route[] => {
    const routes: Route[] = [];
    const walk = (stack: any[]) => {
        for (const layer of stack) {
            if (layer.route) {
                for (const method of Object.keys(layer.route.methods)) {
                    routes.push({ method: method.toUpperCase(), path: layer.route.path });
                }
            } else if (layer.name === 'router' && layer.handle?.stack) {
                walk(layer.handle.stack);
            }
        }
    };
    walk(app._router?.stack ?? app.router?.stack ?? []);
    return routes;
};

const EXPECTED_ROUTES = [
    // Guides, wanted pages, themes and buy requests
    'GET /api/pages', 'GET /api/pages/:kind/:slug', 'GET /portada/:kind/:file', 'GET /chatgpt', 'GET /chatgpt/:shop', 'GET /api/busco', 'POST /api/busco', 'GET /api/busco/mine', 'POST /api/busco/:id/close',
    'GET /api/admin/pages', 'POST /api/admin/pages', 'POST /api/admin/pages/preview', 'POST /api/admin/pages/draft', 'POST /api/admin/pages/chinese', 'PUT /api/admin/pages/:id', 'DELETE /api/admin/pages/:id',
    'GET /api/promo', 'GET /api/admin/promo', 'POST /api/admin/promo', 'DELETE /api/admin/promo/:id',
    'GET /api/admin/hot-words', 'GET /api/admin/busco', 'PATCH /api/admin/busco/:id', 'GET /api/cron/hot-words', 'POST /api/cron/hot-words', 'GET /api/cron/daily-draft', 'POST /api/cron/daily-draft', 'GET /api/login-ways',
    'POST /api/search-intent','GET /api/saved-searches','POST /api/saved-searches','PATCH /api/saved-searches/:id','DELETE /api/saved-searches/:id','GET /api/cron/saved-searches',
    'GET /', 'GET /api/health', 'POST /api/e', 'GET /api/admin/numbers', 'GET /api/admin/numbers/chatgpt', 'POST /api/cron/rank', 'GET /api/cron/rank',
    // AI help around a listing + wholesale catalogue
    'POST /api/price-check', 'GET /api/assistants', 'GET /api/products/:id/insights', 'POST /api/products/:id/ask', 'POST /api/products/:id/view',
    'GET /api/products/:id/assistant', 'PUT /api/products/:id/assistant',
    'GET /api/mayoreo/shelf', 'GET /api/mayoreo/products/:code', 'GET /api/mayoreo/proposal', 'POST /api/admin/mayoreo/known', 'POST /api/admin/mayoreo/sort',
    'GET /api/mayoreo/products', 'GET /api/admin/mayoreo/products', 'POST /api/admin/mayoreo/products', 'POST /api/admin/mayoreo/suggest',
    'POST /api/admin/mayoreo/import', 'PATCH /api/admin/mayoreo/products',
    'PUT /api/admin/mayoreo/products/:id', 'PATCH /api/admin/mayoreo/products/:id', 'DELETE /api/admin/mayoreo/products/:id',
    'GET /api/mayoreo/front', 'POST /api/mayoreo/orders', 'GET /api/admin/mayoreo/orders', 'POST /api/admin/mayoreo/orders',
    'PATCH /api/admin/mayoreo/orders/:id', 'DELETE /api/admin/mayoreo/orders/:id',
    'POST /api/admin/mayoreo/absent', 'POST /api/admin/mayoreo/reprice',
    'POST /api/mayoreo/chat', 'POST /api/mayoreo/chat/messages', 'POST /api/mayoreo/chat/reach', 'GET /api/admin/mayoreo/chats', 'POST /api/admin/mayoreo/chats', 'POST /api/admin/mayoreo/chats/translate',
    'PUT /api/admin/mayoreo/chats/watch', 'GET /api/admin/mayoreo/chats/:id', 'PATCH /api/admin/mayoreo/chats/:id', 'DELETE /api/admin/mayoreo/chats/:id', 'POST /api/admin/mayoreo/chats/:id/messages',
    'GET /api/cron/mayoreo-chats', 'POST /api/cron/mayoreo-chats',
    'GET /api/mayoreo/partner', 'POST /api/mayoreo/partner', 'GET /api/admin/mayoreo/partners', 'PATCH /api/admin/mayoreo/partners/:id', 'POST /api/admin/mayoreo/partners/:id/payout',
    'POST /api/analyze', 'GET /api/products', 'POST /api/products', 'GET /api/products/:id', 'PATCH /api/products/:id/status', 'PATCH /api/products/:id', 'DELETE /api/products/:id',
    'POST /api/conversations', 'GET /api/conversations/:conversationId', 'DELETE /api/conversations/:conversationId',
    'GET /api/users/:userId/conversations', 'POST /api/messages', 'GET /api/messages/:conversationId', 'PUT /api/messages/:conversationId/read',
    'GET /api/orders', 'POST /api/orders/create', 'GET /api/orders/:id', 'POST /api/orders/:id/confirm', 'POST /api/orders/:id/arrange-meetup', 'POST /api/orders/:id/cancel',
    'POST /api/orders/ship', 'POST /api/orders/confirm', 'POST /api/disputes',
    'GET /api/orders/open/:id', 'POST /api/orders/:id/cancel-answer', 'POST /api/orders/:id/more-time',
    'GET /api/conversations', 'POST /api/conversations/marks', 'POST /api/conversations/delete', 'POST /api/conversations/:conversationId/shipping', 'POST /api/messages/many',
    'GET /api/products/mine', 'POST /api/products/bulk', 'GET /api/shipping-prices', 'GET /foto/:file', 'GET /api/index',
    'GET /api/notices/settings', 'PUT /api/notices/settings', 'POST /api/notices/devices', 'POST /api/notices/devices/remove', 'GET /api/notices/stop', 'POST /api/notices/stop',
    'GET /api/admin/notices', 'POST /api/admin/notices/test', 'GET /api/admin/attention', 'GET /api/admin/refunds', 'POST /api/admin/orders/:id/refund-again', 'POST /api/admin/orders/:id/refund-settled',
    'GET /api/cron/notices', 'POST /api/cron/notices',
    'POST /api/payment/webhook',
    'POST /api/stripe/v2/create-account', 'GET /api/stripe/v2/account-status', 'GET /api/stripe/v2/dashboard-link', 'POST /api/stripe/v2/webhook',
    'POST /api/stripe/create-payment-intent', 'POST /api/stripe/confirm-payment',
    'GET /api/users/:userId/credit', 'GET /api/users/payouts', 'POST /api/users/update-location', 'GET /api/users/bank-info', 'POST /api/users/bank-info',
    'GET /api/users/addresses', 'POST /api/users/addresses', 'PUT /api/users/addresses/:id', 'DELETE /api/users/addresses/:id',
    'POST /api/users/me', 'GET /api/users/me/deletion', 'DELETE /api/users/me', 'GET /api/users/favorites', 'POST /api/users/favorites/:productId/toggle', 'GET /api/users/:userId',
    'POST /api/negotiations/propose', 'POST /api/negotiations/:id/respond', 'GET /api/negotiations/product/:productId',
    'POST /api/ratings', 'GET /api/ratings/:userId/stats', 'GET /api/ratings/:userId/can-rate',
    // notifications
    'GET /api/notifications', 'GET /api/notifications/unread-count', 'POST /api/notifications/read',
    // promotion + identity verification
    'GET /api/promotions/plans', 'POST /api/promotions/intent', 'POST /api/promotions/confirm', 'GET /api/promotions/mine',
    'POST /api/admin/promotions/grant',
    'GET /api/verification', 'POST /api/verification/upload-urls', 'POST /api/verification',
    'GET /api/admin/verifications', 'POST /api/admin/verifications/:id/decide',
    'GET /api/markets', 'GET /api/stripe/config', 'GET /api/admin/stripe-status',
    'GET /api/agent/search', 'GET /api/agent/listings/:id', 'POST /api/mcp', 'GET /api/mcp', 'DELETE /api/mcp', 'GET /api/chatgpt/mcp', 'POST /api/chatgpt/mcp', 'DELETE /api/chatgpt/mcp', 'GET /api/openapi.json',
    'GET /api/search-understand', 'GET /api/search-pick',
    'POST /api/reports', 'GET /api/blocks', 'POST /api/blocks', 'DELETE /api/blocks/:userId',
    'GET /api/admin/user-reports',
    'PATCH /api/admin/user-reports/:id',
    'GET /api/location/reverse', 'GET /api/location/ip', 'GET /api/location/search',
    'GET /api/cron/auto-review', 'POST /api/cron/auto-review', 'GET /api/cron/expire-orders', 'POST /api/cron/expire-orders', 'GET /api/cron/announce', 'POST /api/cron/announce',
    'GET /api/admin/dashboard/stats', 'GET /api/admin/auth/me', 'GET /api/admin/logs', 'GET /api/admin/orders', 'POST /api/admin/orders/:id/mark-paid',
    'GET /api/admin/disputes', 'POST /api/admin/disputes/resolve',
    'GET /api/admin/products', 'GET /api/admin/products/:id', 'PUT /api/admin/products/:id', 'DELETE /api/admin/products/:id',
    'POST /api/admin/products/:id/restore', 'PATCH /api/admin/products/:id/status', 'PATCH /api/admin/products/:id/promote', 'POST /api/admin/products/batch',
    'GET /api/admin/users', 'GET /api/admin/users/:id', 'PATCH /api/admin/users/:id/verify', 'DELETE /api/admin/users/:id',
    'GET /api/admin/conversations', 'GET /api/admin/conversations/:id', 'POST /api/admin/conversations/:id/messages', 'DELETE /api/admin/conversations/:id', 'DELETE /api/admin/messages/:id', 'PATCH /api/admin/messages/:id/flag',
    'GET /api/admin/reports', 'GET /api/admin/settings', 'PUT /api/admin/settings', 'POST /api/admin/settings/batch',
    'POST /api/admin/trigger-review', 'GET /api/admin/ai-status', 'POST /api/admin/ai-test', 'GET /api/admin/batch-translate', 'POST /api/admin/batch-translate',
    'GET /api/admin/payouts', 'POST /api/admin/payouts/:orderId/complete', 'POST /api/admin/payouts/:orderId/processing',
];

/** Endpoints deliberately removed; they must not silently come back. */
const REMOVED_ROUTES = [
    'GET /api/test_ping', 'GET /api/products/health', 'GET /api/orders/health',
    'GET /sitemap.xml', 'GET /llms-full.txt',
    'GET /api/conversations/:conversationId/messages',
    'POST /api/payment/create-intent', 'POST /api/payment/verify', 'POST /api/payment/bank-info', 'POST /api/payment/connect', 'GET /api/payment/dashboard/:userId',
    'POST /api/stripe/add-bank-account', 'GET /api/stripe/account-status', 'POST /api/stripe/create-express-account', 'GET /api/stripe/express-status',
    'POST /api/stripe/v2/checkout-session', 'POST /api/stripe/v2/account-link',
    'GET /api/stripe/seller-balance', 'POST /api/stripe/seller-payout', 'GET /api/stripe/seller-payouts',
];

describe('API route table', () => {
    const app = createApp();
    const registered = new Set(collectRoutes(app).map(r => `${r.method} ${r.path}`));

    it('registers every expected endpoint', () => {
        const missing = EXPECTED_ROUTES.filter(r => !registered.has(r));
        expect(missing).toEqual([]);
    });

    it('has no unexpected endpoints', () => {
        const expected = new Set(EXPECTED_ROUTES);
        const extra = [...registered].filter(r => !expected.has(r));
        expect(extra).toEqual([]);
    });

    it('does not re-register a deliberately removed endpoint', () => {
        const resurrected = REMOVED_ROUTES.filter(r => registered.has(r));
        expect(resurrected).toEqual([]);
    });

    it('serves GET /api/orders before any /api/orders/:id matcher steals it', () => {
        const routes = collectRoutes(app);
        const list = routes.findIndex(r => r.method === 'GET' && r.path === '/api/orders');
        const byId = routes.findIndex(r => r.method === 'GET' && r.path === '/api/orders/:id');
        expect(list).toBeGreaterThanOrEqual(0);
        expect(list).toBeLessThan(byId);
    });
});
