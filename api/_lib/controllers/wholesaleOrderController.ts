import type { Request } from 'express';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { HttpError, asyncHandler, badRequest, notFound, parseBody, parseParams } from '../lib/http.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import { isMissingTable } from '../services/sellerAssistantService.js';
import { publicWholesale } from '../domain/wholesale.js';
import { orderFromList, orderTotal, readList, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { orderLines, type OrderLine } from '../domain/wholesaleOrders.js';
import { PlaceOrderSchema, UpdateOrderSchema } from '../schemas/wholesaleOrders.js';

/** Orders of Mayoreo: written when a customer opens WhatsApp with a list, worked on in the back office. */

const TABLE = 'wholesale_orders';
const notReady = () => new HttpError(503, 'Wholesale orders are not installed (database/migrations/2026-12-22_wholesale_orders.sql)');
const DAY = 86_400_000;

/** Nobody sends this many real orders in ten minutes; beyond it the list only travels by WhatsApp. */
const MANY = 60;

/** Records a list at today's prices. The same number twice is the same order. */
const place = async (input: z.infer<typeof PlaceOrderSchema>): Promise<Record<string, unknown> | null> => {
    const items = readList(input.list);
    if (items.length === 0) throw badRequest('The list is empty');
    const { data: products, error: readError } = await supabase.from('wholesale_products').select('*').eq('status', 'active').in('code', items.map(i => i.code));
    if (readError) throw readError;
    const found = (products ?? []).map(publicWholesale) as unknown as WholesaleProduct[];
    const { order } = orderFromList(found, items);
    const lines = orderLines(found, order);
    if (lines.length === 0) throw badRequest('Nothing on the list is on sale');

    const { data, error } = await supabase.from(TABLE).insert({
        number: input.number, shop: input.shop, city: input.city, language: input.language, items: lines, total: orderTotal(found, order),
        status: 'new', history: [{ status: 'new', at: new Date().toISOString(), ...(input.from ? { from: input.from } : {}) }],
    }).select().single();
    if (error?.code === '23505') return null;
    if (isMissingTable(error)) throw notReady();
    if (error) throw error;

    // A changed list sent before anybody answered takes the place of the first one.
    if (input.replaces && input.replaces !== input.number) {
        const { error: oldError } = await supabase.from(TABLE).update({ status: 'replaced', replaced_by: input.number, updated_at: new Date().toISOString() })
            .eq('number', input.replaces).eq('status', 'new').gt('created_at', new Date(Date.now() - 2 * DAY).toISOString());
        if (oldError) console.error('[wholesale] could not mark the earlier list:', oldError.message);
    }
    return data;
};

/** POST /api/mayoreo/orders — public, no account. The customer never waits for it: WhatsApp opens either way. */
export const placeWholesaleOrder = asyncHandler<Request>(async (req, res) => {
    const input = parseBody(PlaceOrderSchema, req.body);
    const { count, error } = await supabase.from(TABLE).select('id', { count: 'exact', head: true }).gt('created_at', new Date(Date.now() - 600_000).toISOString());
    if (isMissingTable(error)) throw notReady();
    if (error) throw error;
    if ((count ?? 0) >= MANY) throw new HttpError(429, 'Too many orders right now');
    await place(input);
    res.status(201).json({ number: input.number });
});

/** GET /api/admin/mayoreo/orders — the last thousand; with ?count=new only how many wait, for the menu. */
export const adminListWholesaleOrders = asyncHandler<AdminRequest>(async (req, res) => {
    if (req.query.count === 'new') {
        const { count, error } = await supabase.from(TABLE).select('id', { count: 'exact', head: true }).eq('status', 'new');
        if (error && !isMissingTable(error)) throw error;
        return res.json({ count: count ?? 0 });
    }
    const { data, error } = await supabase.from(TABLE).select('*').order('created_at', { ascending: false }).limit(1000);
    if (isMissingTable(error)) return res.json({ ready: false, orders: [] });
    if (error) throw error;
    res.json({ ready: true, orders: data ?? [] });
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
    if (isMissingTable(error)) throw notReady();
    if (error) throw error;
    if (!data) throw notFound('Order not found');
    return data;
};

export const adminUpdateWholesaleOrder = asyncHandler<AdminRequest>(async (req, res) => {
    const { id } = parseParams(IdParam, req.params);
    const { missing, status, ...change } = parseBody(UpdateOrderSchema, req.body);
    const before = await one(id);
    const now = new Date().toISOString();
    const { data, error } = await supabase.from(TABLE).update({
        ...change,
        ...(missing ? { items: (before.items as OrderLine[]).map(({ missing: _was, ...l }) => (missing.includes(l.code) ? { ...l, missing: true } : l)) } : {}),
        ...(status && status !== before.status ? { status, history: [...(before.history ?? []), { status, at: now }] } : {}),
        updated_at: now,
    }).eq('id', id).select().maybeSingle();
    if (error) throw error;
    if (!data) throw notFound('Order not found');
    res.json(data);
});

/** Only for tests and mistakes: an order somebody is working on is cancelled, not deleted. */
export const adminDeleteWholesaleOrder = asyncHandler<AdminRequest>(async (req, res) => {
    const { id } = parseParams(IdParam, req.params);
    const { status } = await one(id);
    if (!['new', 'cancelled', 'replaced'].includes(status)) throw badRequest('Cancel the order first');
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw error;
    res.json({ success: true });
});
