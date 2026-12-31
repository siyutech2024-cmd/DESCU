import type { Request } from 'express';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { HttpError, asyncHandler, badRequest, conflict, notFound, parseBody, parseParams, parseQuery } from '../lib/http.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import { phoneShown } from '../domain/contact.js';
import { orderFromList, readList, unitPrice, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { goodsTotal, orderLines, type Behind, type OrderLine, type OrderStatus } from '../domain/wholesaleOrders.js';
import { PlaceOrderSchema, UpdateOrderSchema } from '../schemas/wholesaleOrders.js';
import { insideOf, isNotInstalled } from '../services/wholesaleCatalogue.js';

/** Orders of Mayoreo: written when a customer opens WhatsApp with a list, worked on in the back office until the goods are there. */

const TABLE = 'wholesale_orders', PARTNERS = 'wholesale_partners';
const notReady = () => new HttpError(503, 'Wholesale orders are not installed (database/migrations/2026-12-24_wholesale_orders_loop.sql)');
const DAY = 86_400_000;

/** Nobody sends this many real orders in ten minutes; beyond it the list only travels by WhatsApp. */
const MANY = 60;

type Goods = (WholesaleProduct & Behind)[];
const onSale = async (codes: string[]): Promise<Goods> => (await insideOf({ codes })).filter(p => p.status === 'active') as unknown as Goods;

/** The code, when a distributor who is active has it. */
const partnerOf = async (code: string | null): Promise<string | null> => {
    if (!code) return null;
    const { data } = await supabase.from(PARTNERS).select('code').eq('code', code).eq('status', 'active').maybeSingle();
    return data?.code ?? null;
};

/** Records a list at today's prices. The same number twice is the same order. */
const place = async (input: z.infer<typeof PlaceOrderSchema>): Promise<Record<string, unknown> | null> => {
    const items = readList(input.list);
    if (items.length === 0) throw badRequest('The list is empty');
    const [found, brought] = await Promise.all([onSale(items.map(i => i.code)), partnerOf(input.partner)]);
    const { order } = orderFromList(found, items), lines = orderLines(found, order);
    if (lines.length === 0) throw badRequest('Nothing on the list is on sale');

    const now = new Date().toISOString(), earlier = input.replaces && input.replaces !== input.number ? input.replaces : null;
    const { data, error } = await supabase.from(TABLE).insert({
        number: input.number, shop: input.shop, city: input.city, language: input.language, items: lines, total: goodsTotal(lines),
        status: 'new', history: [{ status: 'new', at: now, ...(input.from ? { from: input.from } : {}) }], ...(brought ? { partner: brought } : {}),
        ...(input.phone ? { customer: phoneShown(input.phone) } : {}),
    }).select().single();
    if (error?.code === '23505') return null;
    if (isNotInstalled(error)) throw notReady();
    if (error) throw error;

    // A changed list sent before anybody answered takes the place of the first one.
    if (earlier) {
        const { error: oldError } = await supabase.from(TABLE).update({ status: 'replaced', replaced_by: input.number, updated_at: now })
            .eq('number', earlier).eq('status', 'new').gt('created_at', new Date(Date.now() - 2 * DAY).toISOString());
        if (oldError) console.error('[wholesale] could not mark the earlier list:', oldError.message);
    }
    return data;
};

/** POST /api/mayoreo/orders — public, no account. The customer never waits for it: WhatsApp opens either way. */
export const placeWholesaleOrder = asyncHandler<Request>(async (req, res) => {
    const input = parseBody(PlaceOrderSchema, req.body);
    const { count, error } = await supabase.from(TABLE).select('id', { count: 'exact', head: true }).gt('created_at', new Date(Date.now() - 600_000).toISOString());
    if (isNotInstalled(error)) throw notReady();
    if (error) throw error;
    if ((count ?? 0) >= MANY) throw new HttpError(429, 'Too many orders right now');
    await place(input);
    res.status(201).json({ number: input.number });
});

const OPEN: OrderStatus[] = ['new', 'confirmed', 'paid', 'shipped'], CLOSED: OrderStatus[] = ['done', 'cancelled', 'replaced'];
/** Closed orders in one answer. */
const PAGE = 300;
const ListSchema = z.object({ count: z.enum(['new']).optional(), before: z.string().max(40).optional(), q: z.string().trim().max(80).optional() });

/**
 * GET /api/admin/mayoreo/orders — every order somebody has to do something about, and the last three hundred that are closed;
 * ?before=… three hundred older ones; ?q=… wherever a number, customer, city, address or tracking number says this;
 * ?count=new only how many wait, for the menu.
 */
export const adminListWholesaleOrders = asyncHandler<AdminRequest>(async (req, res) => {
    const { count: only, before, q } = parseQuery(ListSchema, req.query);
    if (only === 'new') {
        const { count, error } = await supabase.from(TABLE).select('id', { count: 'exact', head: true }).eq('status', 'new');
        if (error && !isNotInstalled(error)) throw error;
        return res.json({ count: count ?? 0 });
    }
    const say = (error: { code?: string } | null) => { if (error) throw isNotInstalled(error) ? notReady() : error; };
    if (q) {
        // Only what a search can be made of: the rest has a meaning of its own in this kind of filter.
        const word = q.replace(/[^\p{L}\p{N}\s@+.-]/gu, ' ').trim().replace(/\s+/g, '%');
        if (!word) return res.json({ ready: true, orders: [], more: false });
        const { data, error } = await supabase.from(TABLE).select('*').or(['number', 'customer', 'city', 'address', 'tracking', 'note', 'partner'].map(c => `${c}.ilike.%${word}%`).join(',')).order('created_at', { ascending: false }).limit(100);
        say(error);
        return res.json({ ready: true, orders: data ?? [], more: false });
    }
    const closed = supabase.from(TABLE).select('*').in('status', CLOSED);
    const [open, old] = await Promise.all([
        before ? { data: [], error: null } : supabase.from(TABLE).select('*').in('status', OPEN).order('created_at', { ascending: false }).limit(1000),
        (before ? closed.lt('created_at', before) : closed).order('created_at', { ascending: false }).limit(PAGE),
    ]);
    if (isNotInstalled(open.error ?? old.error)) return res.json({ ready: false, orders: [], more: false });
    say(open.error ?? old.error);
    const orders = [...(open.data ?? []), ...(old.data ?? [])].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
    res.json({ ready: true, orders, more: (old.data ?? []).length === PAGE });
});

/** POST /api/admin/mayoreo/orders — a list that came without a record, for example a shared link. */
export const adminPlaceWholesaleOrder = asyncHandler<AdminRequest>(async (req, res) => {
    const order = await place(parseBody(PlaceOrderSchema, req.body));
    if (!order) throw new HttpError(409, 'This order is already there');
    res.status(201).json(order);
});

const IdParam = z.object({ id: z.guid() });
const one = async (id: string) => {
    const { data, error } = await supabase.from(TABLE).select('*').eq('id', id).maybeSingle();
    if (isNotInstalled(error)) throw notReady();
    if (error) throw error;
    if (!data) throw notFound('Order not found');
    return data;
};

/** The list as it should be now. What was on it keeps its name and cost; what is new is looked up. */
const relined = async (before: OrderLine[], lines: { code: string; pieces: number; unit_price?: number; missing?: boolean }[]): Promise<OrderLine[]> => {
    const had = new Map(before.map(l => [l.code, l])), added = lines.filter(l => !had.has(l.code)).map(l => l.code);
    const goods = new Map((added.length > 0 ? await insideOf({ codes: added }) : []).map(p => [p.code, p as unknown as Goods[number]]));
    return lines.map(({ code, pieces, unit_price, missing }) => {
        const p = goods.get(code), old = had.get(code) ?? (p ? orderLines([p], { [p.id]: pieces })[0] : null);
        if (!old) throw badRequest(`There is no product ${code}`);
        const { missing: _was, ...line } = old, price = unit_price ?? (p ? unitPrice(p, pieces) : old.unit_price);
        return { ...line, pieces, unit_price: price, total: Math.round(price * pieces * 100) / 100, ...(missing ? { missing: true } : {}) };
    });
};

/** When each step was reached; a step taken back is forgotten. */
const STEPS = ['new', 'confirmed', 'paid', 'shipped', 'done'];
const stamps = (before: Record<string, any>, status: string, now: string) => {
    const at = STEPS.indexOf(status);
    return at < 0 ? {} : Object.fromEntries((['paid', 'shipped', 'done'] as const).map(s => [`${s}_at`, at >= STEPS.indexOf(s) ? before[`${s}_at`] ?? now : null]));
};

export const adminUpdateWholesaleOrder = asyncHandler<AdminRequest>(async (req, res) => {
    const { id } = parseParams(IdParam, req.params);
    const { missing, status, lines, seen, partner, ...change } = parseBody(UpdateOrderSchema, req.body);
    const before = await one(id);
    if (seen && before.updated_at && Date.parse(seen) !== Date.parse(before.updated_at)) throw conflict('Somebody else has just changed this order');
    if (partner && partner !== before.partner && !(await partnerOf(partner))) throw badRequest('There is no active distributor with this code');
    const now = new Date().toISOString();
    const items = lines ? await relined(before.items, lines)
        : missing ? (before.items as OrderLine[]).map(({ missing: _was, ...l }) => (missing.includes(l.code) ? { ...l, missing: true } : l)) : undefined;
    const written = supabase.from(TABLE).update({
        ...change,
        ...(partner !== undefined ? { partner } : {}),
        ...(items ? { items } : {}), ...(lines ? { total: goodsTotal((items as OrderLine[]).map(({ missing: _m, ...l }) => l)) } : {}),
        ...(status && status !== before.status ? { status, history: [...(before.history ?? []), { status, at: now }], ...stamps(before, status, now) } : {}),
        updated_at: now,
    }).eq('id', id);
    // Two people at the same moment: the second one is told, nothing is written over.
    const { data, error } = await (seen && before.updated_at ? written.eq('updated_at', before.updated_at) : written).select().maybeSingle();
    if (isNotInstalled(error)) throw notReady();
    if (error) throw error;
    if (!data) throw seen ? conflict('Somebody else has just changed this order') : notFound('Order not found');
    res.json(data);
});

/** Only for tests and mistakes: an order somebody is working on is cancelled, not deleted. */
export const adminDeleteWholesaleOrder = asyncHandler<AdminRequest>(async (req, res) => {
    const { id } = parseParams(IdParam, req.params);
    const { status, payments, payout } = await one(id);
    if (!['new', 'cancelled', 'replaced'].includes(status)) throw badRequest('Cancel the order first');
    if ((payments ?? []).length > 0 || payout) throw badRequest('This order has payments and stays in the books');
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw error;
    res.json({ success: true });
});
