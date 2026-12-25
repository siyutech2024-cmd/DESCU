import { db, resetDb } from './helpers/fakeSupabase';
import { getDashboardStats } from '../controllers/adminController';
import { getAdminProducts, updateAdminProduct } from '../controllers/adminProductController';
import { autoReviewPendingProducts } from '../services/auditService';
import { generateJson } from '../lib/gemini';
import { notify } from '../services/notificationService';

jest.mock('../db/supabase', () => ({
    supabase: require('./helpers/fakeSupabase').fakeSupabase,
    getSupabase: () => require('./helpers/fakeSupabase').fakeSupabase,
}));
jest.mock('@supabase/supabase-js', () => ({
    createClient: () => ({
        ...require('./helpers/fakeSupabase').fakeSupabase,
        rpc: async () => ({ data: null, error: { message: 'Unavailable' } }),
    }),
}));
jest.mock('../lib/stripe', () => ({}));
jest.mock('../services/escrowReleaseService', () => ({}));
jest.mock('../services/payoutService', () => ({}));
jest.mock('../services/orderTransitionService', () => ({}));
jest.mock('../services/notificationService', () => ({ createNotifications: jest.fn(), notify: jest.fn() }));
jest.mock('../services/productTranslation', () => ({ translateProductContent: async () => null }));
jest.mock('../lib/gemini', () => ({ isAiConfigured: () => true, generateJson: jest.fn() }));

const id = '00000000-0000-4000-8000-000000000003';
function run(handler: typeof getAdminProducts, query = {}, body = {}) {
    return new Promise<any>((resolve, reject) => handler({
        admin: { id: 'admin', email: 'test@example.org' }, body, query, params: { id }, get: () => '',
    } as any, { json: resolve } as any, reject));
}
beforeEach(() => {
    process.env.SUPABASE_URL = 'https://local.invalid';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture';
    jest.clearAllMocks();
    resetDb({
        products: [
            { id, seller_id: 's', title: 'Bike', price: 12, views_count: 8, status: 'pending_review', is_promoted: true },
            { id: 'second', title: 'Atlas', price: 0, views_count: 2, status: 'sold', is_promoted: false },
            { id: 'deleted', title: 'Book', status: 'active', deleted_at: 'yesterday' },
        ],
        users: [{ id: 's' }, { id: 'buyer' }, { id: 'other' }],
    });
});

test('dashboard and product list agree, zero active is valid, buyers count even without the RPC', async () => {
    const dashboard = await run(getDashboardStats);
    const list = await run(getAdminProducts);
    expect(dashboard.stats).toMatchObject({ totalProducts: 2, activeProducts: 0, totalUsers: 3 });
    expect(dashboard.stats.totalProducts).toBe(list.pagination.total);
    expect(dashboard.recentProducts).toHaveLength(2);
    expect(dashboard.weeklyTrend).toHaveLength(7);
    expect(dashboard).not.toHaveProperty('_debug');
});

test('admin title and view sorting, zero-price and non-promoted filters are honored', async () => {
    for (const sort of ['title', 'views_count']) {
        expect((await run(getAdminProducts, { sort, order: 'asc' })).products[0].id).toBe('second');
    }
    for (const query of [{ promotedOnly: 'false' }, { maxPrice: '0' }]) {
        expect((await run(getAdminProducts, query)).products.map((p: any) => p.id)).toEqual(['second']);
    }
});

test('a second reviewer cannot overwrite the first decision', async () => {
    await run(updateAdminProduct, {}, { status: 'inactive', review_note: 'manual' });
    await expect(run(updateAdminProduct, {}, { status: 'active', review_note: 'batch' })).rejects.toMatchObject({ status: 409 });
    expect(db.products[0].status).toBe('inactive');
});

test('late AI approval cannot overwrite a manual review or send a false notification', async () => {
    (generateJson as jest.Mock).mockImplementationOnce(async () => {
        Object.assign(db.products[0], { status: 'inactive', review_note: 'manual' });
        return { isSafe: true, confidence: 1, categoryCorrect: false, suggestedCategory: 'books' };
    });
    const result = await autoReviewPendingProducts();
    expect(generateJson).toHaveBeenCalled();
    expect(result).toMatchObject({ approved: 0, categoryCorrected: 0, errors: 0 });
    expect(db.products[0]).toMatchObject({ status: 'inactive', review_note: 'manual' });
    expect(notify).not.toHaveBeenCalled();
});
