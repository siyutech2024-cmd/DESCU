import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { asyncHandler, badRequest, notFound, parseBody, parseParams } from '../lib/http.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import {
    IDENTITY_BUCKET, IDENTITY_CONTENT_TYPES, createUploadTargets, decideVerification, isOwnIdentityPath, signedViewUrl,
} from '../services/verificationService.js';

const contentType = z.enum(IDENTITY_CONTENT_TYPES as [string, ...string[]]);

/** GET /api/verification — the caller's current state: none | pending | approved | rejected. */
export const getMyVerification = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const [{ data: user }, { data: latest }] = await Promise.all([
        supabase.from('users').select('verified_at').eq('id', userId).maybeSingle(),
        supabase.from('identity_verifications').select('id, status, doc_type, reject_reason, submitted_at, reviewed_at')
            .eq('user_id', userId).order('submitted_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    const status = user?.verified_at ? 'approved' : latest?.status ?? 'none';
    res.json({ status, verifiedAt: user?.verified_at ?? null, latest: latest ?? null });
});

const UploadSchema = z.object({ front: contentType, back: contentType.optional(), selfie: contentType });

/** POST /api/verification/upload-urls — signed one-shot upload targets in the caller's private folder. */
export const getUploadUrls = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const types = parseBody(UploadSchema, req.body);
    const targets = await createUploadTargets(req.user!.id, types);
    res.json({ bucket: IDENTITY_BUCKET, targets });
});

const SubmitSchema = z.object({
    docType: z.enum(['ine', 'passport', 'other']),
    frontPath: z.string().max(200),
    backPath: z.string().max(200).optional(),
    selfiePath: z.string().max(200),
});

/** POST /api/verification — submit uploaded photos for review (one open request at a time). */
export const submitVerification = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const body = parseBody(SubmitSchema, req.body);
    const userId = req.user!.id;
    if (!isOwnIdentityPath(userId, body.frontPath, 'front') || !isOwnIdentityPath(userId, body.selfiePath, 'selfie')
        || (body.backPath !== undefined && !isOwnIdentityPath(userId, body.backPath, 'back'))) {
        throw badRequest('Invalid file reference');
    }
    if (body.docType === 'ine' && !body.backPath) throw badRequest('INE needs both sides');

    const [{ data: user }, { data: open }] = await Promise.all([
        supabase.from('users').select('verified_at').eq('id', userId).maybeSingle(),
        supabase.from('identity_verifications').select('id').eq('user_id', userId).eq('status', 'pending').limit(1).maybeSingle(),
    ]);
    if (user?.verified_at) throw badRequest('Already verified');
    if (open) throw badRequest('A request is already under review');

    // The files must really exist (the upload URL was used) before a reviewer is asked to look.
    const folder = body.frontPath.split('/').slice(0, 2).join('/');
    const { data: listed } = await supabase.storage.from(IDENTITY_BUCKET).list(folder);
    const names = new Set((listed ?? []).map(f => `${folder}/${f.name}`));
    for (const p of [body.frontPath, body.selfiePath, body.backPath].filter(Boolean) as string[]) {
        if (!names.has(p)) throw badRequest('Upload not found, please try again');
    }

    const { data, error } = await supabase.from('identity_verifications').insert({
        user_id: userId, doc_type: body.docType, status: 'pending',
        front_path: body.frontPath, back_path: body.backPath ?? null, selfie_path: body.selfiePath,
    }).select('id, status, submitted_at').single();
    if (error) throw error;
    res.status(201).json(data);
});

// ---------------- admin ----------------

/** GET /api/admin/verifications?status=pending — queue with 10-minute signed photo URLs. */
export const listVerifications = asyncHandler<AdminRequest>(async (req, res) => {
    const status = ['pending', 'approved', 'rejected'].includes(String(req.query.status)) ? String(req.query.status) : 'pending';
    const { data, error } = await supabase.from('identity_verifications')
        .select('*').eq('status', status).order('submitted_at', { ascending: status === 'pending' }).limit(50);
    if (error) throw error;

    const userIds = [...new Set((data ?? []).map(r => r.user_id))];
    const { data: users } = userIds.length
        ? await supabase.from('users').select('id, name, email, avatar_url').in('id', userIds)
        : { data: [] as any[] };
    const byId = new Map((users ?? []).map(u => [u.id, u]));

    const items = await Promise.all((data ?? []).map(async r => ({
        ...r,
        user: byId.get(r.user_id) ?? null,
        frontUrl: r.files_deleted_at ? null : await signedViewUrl(r.front_path),
        backUrl: r.files_deleted_at ? null : await signedViewUrl(r.back_path),
        selfieUrl: r.files_deleted_at ? null : await signedViewUrl(r.selfie_path),
    })));
    res.json({ items });
});

const IdParam = z.object({ id: z.guid() });
const DecideSchema = z.object({ decision: z.enum(['approved', 'rejected']), reason: z.string().trim().max(300).optional() });

/** POST /api/admin/verifications/:id/decide */
export const decide = asyncHandler<AdminRequest>(async (req, res) => {
    const { id } = parseParams(IdParam, req.params);
    const { decision, reason } = parseBody(DecideSchema, req.body);
    if (decision === 'rejected' && !reason) throw badRequest('A reason is required to reject');
    const row = await decideVerification(id, req.admin!.id, decision, reason ?? null);
    if (!row) throw notFound('Request not found or already decided');
    res.json({ success: true });
});
