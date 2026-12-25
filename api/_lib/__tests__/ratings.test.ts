import { db, postgres, resetDb } from './helpers/fakeSupabase';

jest.mock('../db/supabase', () => ({ supabase: jest.requireActual('./helpers/fakeSupabase').fakeSupabase }));
import { canRateUser, submitRating } from '../controllers/ratingController';
import { errorMiddleware } from '../lib/http';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ME = id(1), ANA = id(2), LEO = id(3);
const run = (handler: any, req: object) => new Promise<{ status: number; body: any }>(resolve => {
    const res: any = { headersSent: false, code: 200, status(c: number) { this.code = c; return this; }, json(body: any) { resolve({ status: this.code, body }); return this; } };
    const full = { method: 'POST', path: '/x', originalUrl: '/x', query: {}, params: {}, body: {}, user: { id: ME }, ...req };
    handler(full, res, (err: unknown) => errorMiddleware(err, full as any, res, () => undefined));
});
const rate = (body: object) => run(submitRating, { body });
const mine = async (userId: string) => (await run(canRateUser, { params: { userId } })).body;

beforeEach(() => {
    postgres.strict = true;
    resetDb({ ratings: [], orders: [{ id: id(41), buyer_id: ME, seller_id: ANA, status: 'completed' }, { id: id(42), buyer_id: ME, seller_id: LEO, status: 'paid' }] });
});
afterEach(() => { postgres.strict = false; });

it('a second rating replaces the first, and what was said is there to be changed', async () => {
    expect(await mine(ANA)).toEqual({ canRate: true, mine: null });
    expect((await rate({ target_user_id: ANA, score: 5, comment: 'Todo bien' })).status).toBe(200);
    expect(await mine(ANA)).toEqual({ canRate: true, mine: { score: 5, comment: 'Todo bien' } });
    expect((await rate({ target_user_id: ANA, score: 3 })).status).toBe(200);
    expect(db.ratings).toHaveLength(1);
    expect(db.ratings[0]).toMatchObject({ rater_id: ME, target_user_id: ANA, score: 3, comment: null });
});
it('only after a deal, and never oneself', async () => {
    expect((await rate({ target_user_id: LEO, score: 1 })).status).toBe(403);
    expect((await rate({ target_user_id: ME, score: 5 })).status).toBe(400);
    expect(await mine(LEO)).toEqual({ canRate: false, mine: null });
    expect(db.ratings).toHaveLength(0);
});
