import { supabase } from '../db/supabase.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import { listBlockedIds } from '../services/moderationService.js';
import { HttpError, asyncHandler, badRequest, notFound, parseBody, parseParams, parseQuery } from '../lib/http.js';
import { logAdminAction } from './adminController.js';
import {
    BlockUserSchema,
    BlockedUserIdParamSchema,
    CreateReportSchema,
    DecideUserReportSchema,
    REPORT_REASONS,
    REPORT_TARGET_TYPES,
    UserReportIdSchema,
    UserReportsQuerySchema,
} from '../schemas/moderation.js';

/**
 * Reports & blocks (the "Report user" / "Block user" actions in chat and product pages).
 * Rows are written with the service-role client, so ownership is enforced here.
 * Input shapes live in schemas/moderation.ts.
 */

export { REPORT_REASONS, REPORT_TARGET_TYPES };

const isMissingTable = (error: unknown) => (error as { code?: string } | null)?.code === '42P01';
const isForeignKeyViolation = (error: unknown) => (error as { code?: string } | null)?.code === '23503';

// POST /api/reports  { target_type, target_id, reason, description? }
export const createReport = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const reporterId = req.user!.id;
    const { target_type: type, target_id, reason, description } = parseBody(CreateReportSchema, req.body);
    if (type === 'user' && target_id === reporterId) throw badRequest('You cannot report yourself');

    try {
        // One open report per (reporter, target); re-submitting just acknowledges the existing one.
        const { data: existing, error: existingError } = await supabase
            .from('reports')
            .select('id, status')
            .eq('reporter_id', reporterId)
            .eq('target_type', type)
            .eq('target_id', target_id)
            .in('status', ['open', 'pending', 'reviewing'])
            .maybeSingle();
        if (existingError) throw existingError;
        if (existing) return res.json({ id: existing.id, status: existing.status, duplicate: true });

        const { data: report, error } = await supabase
            .from('reports')
            .insert({
                reporter_id: reporterId,
                target_type: type,
                target_id,
                reason,
                description: typeof description === 'string' ? description.trim() || null : null,
                status: 'open',
            })
            .select('id, status')
            .single();
        if (error) throw error;

        if (type === 'product') {
            // Surface heavily-reported listings in the admin review queue.
            const { data: product } = await supabase.from('products').select('reported_count').eq('id', target_id).maybeSingle();
            if (product) {
                await supabase.from('products')
                    .update({ reported_count: (Number(product.reported_count) || 0) + 1 })
                    .eq('id', target_id);
            }
        }

        res.status(201).json({ id: report.id, status: report.status, duplicate: false });
    } catch (error) {
        // The reports table ships in a later migration; until it exists the feature is "down", not broken.
        if (isMissingTable(error)) throw new HttpError(503, 'Reporting is temporarily unavailable');
        throw error;
    }
});

// POST /api/blocks  { blocked_id }
export const blockUser = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const blockerId = req.user!.id;
    const { blocked_id } = parseBody(BlockUserSchema, req.body);
    if (blocked_id === blockerId) throw badRequest('You cannot block yourself');

    const { error } = await supabase
        .from('blocks')
        .upsert({ blocker_id: blockerId, blocked_id }, { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true });
    if (error) {
        if (isMissingTable(error)) throw new HttpError(503, 'Blocking is temporarily unavailable');
        if (isForeignKeyViolation(error)) throw notFound('User not found');
        throw error;
    }

    res.status(201).json({ success: true, blocked_id });
});

// DELETE /api/blocks/:userId
export const unblockUser = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const blockerId = req.user!.id;
    const { userId: blockedId } = parseParams(BlockedUserIdParamSchema, req.params);

    const { error } = await supabase.from('blocks').delete().eq('blocker_id', blockerId).eq('blocked_id', blockedId);
    if (error) throw error;

    res.json({ success: true });
});

// GET /api/blocks → { blocked_ids: string[] }
export const getMyBlocks = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const blockedIds = await listBlockedIds(req.user!.id);
    res.json({ blocked_ids: blockedIds });
});

// ---------------- admin ----------------

const OPEN_REPORTS = ['open', 'pending', 'reviewing'];

// GET /api/admin/user-reports?status=open|closed → { reports } with the names a person needs to decide
export const listUserReports = asyncHandler<AdminRequest>(async (req, res) => {
    const { status } = parseQuery(UserReportsQuerySchema, req.query);
    const { data, error } = await supabase
        .from('reports')
        .select('*')
        .in('status', status === 'open' ? OPEN_REPORTS : ['resolved', 'dismissed'])
        .order('created_at', { ascending: false })
        .limit(100);
    if (error) {
        if (isMissingTable(error)) return res.json({ reports: [] });
        throw error;
    }
    const rows = data ?? [];
    const idsOf = (type: string) => [...new Set(rows.filter(r => r.target_type === type).map(r => r.target_id as string))];
    const productIds = idsOf('product');
    const [{ data: products }, { data: chats }] = await Promise.all([
        productIds.length ? supabase.from('products').select('id, title, title_es, images, status, seller_id, reported_count').in('id', productIds) : { data: [] },
        idsOf('conversation').length ? supabase.from('conversations').select('id, user1_id, user2_id, product_id').in('id', idsOf('conversation')) : { data: [] },
    ]);
    const productById = new Map((products ?? []).map(p => [p.id, p]));
    const chatById = new Map((chats ?? []).map(c => [c.id, c]));
    const people = [...new Set([
        ...rows.map(r => r.reporter_id as string), ...idsOf('user'), ...(products ?? []).map(p => p.seller_id as string),
        ...(chats ?? []).flatMap(c => [c.user1_id as string, c.user2_id as string]),
    ].filter(Boolean))];
    const { data: users } = people.length ? await supabase.from('users').select('id, name, email, avatar_url').in('id', people) : { data: [] };
    const userById = new Map((users ?? []).map(u => [u.id, u]));

    res.json({
        reports: rows.map(r => {
            const product = r.target_type === 'product' ? productById.get(r.target_id) ?? null : null;
            const chat = r.target_type === 'conversation' ? chatById.get(r.target_id) ?? null : null;
            const reportedId = r.target_type === 'user' ? r.target_id : product?.seller_id ?? (chat ? (chat.user1_id === r.reporter_id ? chat.user2_id : chat.user1_id) : null);
            return {
                id: r.id, target_type: r.target_type, target_id: r.target_id, reason: r.reason, description: r.description ?? null,
                status: r.status, admin_notes: r.admin_notes ?? null, created_at: r.created_at, resolved_at: r.resolved_at ?? null,
                reporter: userById.get(r.reporter_id) ?? null,
                reported: reportedId ? userById.get(reportedId) ?? null : null,
                product: product && { id: product.id, title: product.title_es || product.title, image: product.images?.[0] ?? null, status: product.status, times: Number(product.reported_count) || 0 },
            };
        }),
    });
});

// PATCH /api/admin/user-reports/:id  { status: 'resolved' | 'dismissed' | 'open', note? }
export const decideUserReport = asyncHandler<AdminRequest>(async (req, res) => {
    const { id } = parseParams(UserReportIdSchema, req.params);
    const { status, note } = parseBody(DecideUserReportSchema, req.body);
    const closed = status !== 'open';
    const { data, error } = await supabase
        .from('reports')
        .update({ status, resolved_by: closed ? req.admin!.id : null, resolved_at: closed ? new Date().toISOString() : null, ...(note ? { admin_notes: note } : {}) })
        .eq('id', id)
        .select('id, status')
        .maybeSingle();
    if (error) throw error;
    if (!data) throw notFound('Report not found');
    await logAdminAction(req.admin!.id, req.admin!.email, 'user_report_' + status, 'report', id, note ? { note } : undefined, req.ip, req.headers['user-agent']);
    res.json(data);
});
