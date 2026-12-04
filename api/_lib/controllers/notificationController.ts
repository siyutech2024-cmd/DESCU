import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { asyncHandler, parseBody } from '../lib/http.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';

const PAGE_SIZE = 30;

/** GET /api/notifications?before=<iso> — newest first, plus the unread count for the badge. */
export const listNotifications = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const before = typeof req.query.before === 'string' && !Number.isNaN(Date.parse(req.query.before)) ? req.query.before : null;
    let query = supabase.from('notifications').select('*').eq('user_id', userId)
        .order('created_at', { ascending: false }).limit(PAGE_SIZE);
    if (before) query = query.lt('created_at', before);
    const [{ data, error }, unread] = await Promise.all([
        query,
        supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('is_read', false),
    ]);
    if (error) throw error;
    res.json({ notifications: data ?? [], unread: unread.count ?? 0, hasMore: (data?.length ?? 0) === PAGE_SIZE });
});

/** GET /api/notifications/unread-count — cheap poll for the nav badge. */
export const unreadCount = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true })
        .eq('user_id', req.user!.id).eq('is_read', false);
    if (error) throw error;
    res.json({ unread: count ?? 0 });
});

const MarkReadSchema = z.object({ ids: z.array(z.guid()).max(100).optional(), all: z.boolean().optional() })
    .refine(v => v.all === true || (v.ids && v.ids.length > 0), { message: 'ids or all required' });

/** POST /api/notifications/read { ids } | { all: true } — only ever touches the caller's rows. */
export const markRead = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { ids, all } = parseBody(MarkReadSchema, req.body);
    let query = supabase.from('notifications').update({ is_read: true }).eq('user_id', req.user!.id).eq('is_read', false);
    if (!all) query = query.in('id', ids!);
    const { error } = await query;
    if (error) throw error;
    res.json({ success: true });
});
