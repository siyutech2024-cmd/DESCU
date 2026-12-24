import type { Request, Response } from 'express';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { HttpError, asyncHandler, conflict, notFound, parseBody, parseParams } from '../lib/http.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';
import { COMMISSION, commissionBase, commissionOf, newPartnerCode, nextPayday, type Issue, type OrderLine, type OrderStatus } from '../domain/wholesaleOrders.js';
import { PartnerChangeSchema, PartnerSchema, PayoutSchema } from '../schemas/wholesaleOrders.js';
import { isNotInstalled } from '../services/wholesaleCatalogue.js';

/**
 * Distributors of Mayoreo: anybody with an account shares a link and gets 2 % of the goods its customers order. It is earned
 * when the customer has received the goods, and paid by hand every second Friday. No account numbers are kept here.
 */
const PARTNERS = 'wholesale_partners', ORDERS = 'wholesale_orders', PAYOUTS = 'wholesale_payouts';
const notReady = () => new HttpError(503, 'Distributors are not installed (database/migrations/2026-12-24_wholesale_orders_loop.sql)');
const ok = (error: { code?: string } | null) => { if (error) throw isNotInstalled(error) ? notReady() : error; };

interface PartnerRow { id: string; code: string; user_id: string; name: string; phone: string; city: string; about: string; status: 'active' | 'paused'; rate: number; note: string; created_at: string }
interface OrderRow { id: string; number: string; status: OrderStatus; partner: string; items: OrderLine[]; shipping: number | null; adjust: number; issues: Issue[]; payout: string | null; created_at: string; done_at: string | null }
const ORDER_COLUMNS = 'id, number, status, partner, items, shipping, adjust, issues, payout, created_at, done_at';

/** `earned`: can be paid now. `open`: the customer has not received everything yet, or something is still being settled. */
type Stage = 'open' | 'earned' | 'paid' | 'lost';
const stageOf = (o: OrderRow): Stage => (o.payout ? 'paid' : o.status === 'cancelled' || o.status === 'replaced' ? 'lost' : o.status === 'done' && !(o.issues ?? []).some(i => !i.solved_at) ? 'earned' : 'open');
const lineFor = (o: OrderRow, rate: number) => ({ id: o.id, number: o.number, at: o.created_at, status: o.status, stage: stageOf(o), goods: commissionBase(o), commission: commissionOf(o, rate) });
const cents = (n: number) => Math.round(n * 100) / 100;
const total = (lines: ReturnType<typeof lineFor>[], stage: Stage) => cents(lines.filter(l => l.stage === stage).reduce((n, l) => n + l.commission, 0));

/** What a distributor sees of an order: never who the customer is or what they bought. */
const overview = async (p: PartnerRow) => {
    const [orders, payouts] = await Promise.all([
        supabase.from(ORDERS).select(ORDER_COLUMNS).eq('partner', p.code).order('created_at', { ascending: false }).limit(500),
        supabase.from(PAYOUTS).select('id, amount, orders, created_at').eq('partner', p.code).order('created_at', { ascending: false }).limit(100),
    ]);
    ok(orders.error);
    ok(payouts.error);
    const lines = ((orders.data ?? []) as unknown as OrderRow[]).filter(o => o.status !== 'replaced').map(o => lineFor(o, Number(p.rate)));
    return {
        partner: { code: p.code, name: p.name, phone: p.phone, city: p.city, about: p.about, status: p.status, rate: Number(p.rate) },
        orders: lines.map(({ id: _id, ...l }) => l), sums: { open: total(lines, 'open'), earned: total(lines, 'earned'), paid: cents((payouts.data ?? []).reduce((n, x) => n + Number(x.amount), 0)) },
        payouts: (payouts.data ?? []).map(x => ({ at: x.created_at, amount: Number(x.amount), orders: (x.orders ?? []).length })), next: nextPayday(),
    };
};
const own = async (userId: string): Promise<PartnerRow | null> => {
    const { data, error } = await supabase.from(PARTNERS).select('*').eq('user_id', userId).maybeSingle();
    ok(error);
    return data as PartnerRow | null;
};

/** GET /api/mayoreo/partner — my link, what it brought and what I am paid. `partner` is null while I am not one. */
export const myPartnership = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const partner = await own(req.user!.id);
    res.set('Cache-Control', 'private, no-store');
    res.json(partner ? await overview(partner) : { partner: null, rate: COMMISSION, next: nextPayday() });
});

/** POST /api/mayoreo/partner — becomes a distributor at once, or corrects name, phone and city. */
export const joinPartners = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const input = parseBody(PartnerSchema, req.body), there = await own(req.user!.id);
    if (there) {
        const { error } = await supabase.from(PARTNERS).update({ ...input, updated_at: new Date().toISOString() }).eq('id', there.id);
        ok(error);
        return res.json(await overview({ ...there, ...input }));
    }
    for (let turn = 0; turn < 5; turn++) {
        const { data, error } = await supabase.from(PARTNERS).insert({ ...input, user_id: req.user!.id, code: newPartnerCode(), status: 'active', rate: COMMISSION, note: '' }).select().single();
        if (error?.code === '23505') {
            // Pressed twice, or the code is taken: another one.
            const now = await own(req.user!.id);
            if (now) return res.json(await overview(now));
            continue;
        }
        ok(error);
        return res.status(201).json(await overview(data as PartnerRow));
    }
    throw new HttpError(503, 'No free code, try again');
});

/** GET /api/admin/mayoreo/partners — everybody, what they are owed today and what is under way. */
export const adminListPartners = asyncHandler<AdminRequest>(async (_req: Request, res: Response) => {
    const { data, error } = await supabase.from(PARTNERS).select('*').order('created_at', { ascending: false }).limit(2000);
    if (isNotInstalled(error)) return res.json({ ready: false, partners: [], next: nextPayday() });
    ok(error);
    const partners = (data ?? []) as PartnerRow[];
    const [orders, payouts] = await Promise.all([
        supabase.from(ORDERS).select(ORDER_COLUMNS).not('partner', 'is', null).is('payout', null).order('created_at', { ascending: false }).limit(5000),
        supabase.from(PAYOUTS).select('*').order('created_at', { ascending: false }).limit(1000),
    ]);
    ok(orders.error);
    ok(payouts.error);
    const by = new Map<string, OrderRow[]>();
    for (const o of (orders.data ?? []) as unknown as OrderRow[]) if (o.status !== 'replaced') by.set(o.partner, [...(by.get(o.partner) ?? []), o]);
    res.json({
        ready: true, next: nextPayday(),
        partners: partners.map(p => {
            const lines = (by.get(p.code) ?? []).map(o => lineFor(o, Number(p.rate))), paid = (payouts.data ?? []).filter(x => x.partner === p.code);
            const { user_id: _user, ...shown } = p;
            return {
                ...shown, rate: Number(p.rate), orders: lines.filter(l => l.stage !== 'lost'), sums: { open: total(lines, 'open'), earned: total(lines, 'earned'), paid: cents(paid.reduce((n, x) => n + Number(x.amount), 0)) },
                payouts: paid.map(x => ({ id: x.id, at: x.created_at, amount: Number(x.amount), note: x.note, orders: x.orders })),
            };
        }),
    });
});

const IdParam = z.object({ id: z.guid() });
const byId = async (id: string): Promise<PartnerRow> => {
    const { data, error } = await supabase.from(PARTNERS).select('*').eq('id', id).maybeSingle();
    ok(error);
    if (!data) throw notFound('Distributor not found');
    return data as PartnerRow;
};

/** PATCH /api/admin/mayoreo/partners/:id — pause or let go on, and a note of our own. A paused link brings no more commissions; what was earned stays. */
export const adminChangePartner = asyncHandler<AdminRequest>(async (req, res) => {
    const { id } = parseParams(IdParam, req.params), change = parseBody(PartnerChangeSchema, req.body);
    await byId(id);
    const { error } = await supabase.from(PARTNERS).update({ ...change, updated_at: new Date().toISOString() }).eq('id', id);
    ok(error);
    res.json({ success: true });
});

/** POST /api/admin/mayoreo/partners/:id/payout — the money was sent: these orders are settled. `amount` is what the person saw; when it is no longer right, nothing is written. */
export const adminPayPartner = asyncHandler<AdminRequest>(async (req, res) => {
    const { id } = parseParams(IdParam, req.params), { orders: ids, note, amount } = parseBody(PayoutSchema, req.body);
    const partner = await byId(id);
    const { data, error } = await supabase.from(ORDERS).select(ORDER_COLUMNS).eq('partner', partner.code).in('id', ids);
    ok(error);
    const lines = ((data ?? []) as unknown as OrderRow[]).map(o => lineFor(o, Number(partner.rate)));
    if (lines.length !== new Set(ids).size || lines.some(l => l.stage !== 'earned') || Math.abs(total(lines, 'earned') - amount) > 0.01) throw conflict('These orders have changed');
    const { error: failed } = await supabase.rpc('wholesale_pay_partner', {
        p_partner: partner.code, p_orders: ids, p_amount: total(lines, 'earned'), p_detail: lines.map(l => ({ number: l.number, goods: l.goods, commission: l.commission })), p_note: note, p_by: req.admin!.id,
    });
    if (failed?.code === '40001') throw conflict('These orders have changed');
    ok(failed);
    res.status(201).json({ amount: total(lines, 'earned') });
});
