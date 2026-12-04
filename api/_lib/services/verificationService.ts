import { randomUUID } from 'node:crypto';
import { supabase } from '../db/supabase.js';
import { notify } from './notificationService.js';

/**
 * Identity verification ("Vendedor verificado").
 *
 * Photos live in the private `identity` bucket under <userId>/<submission>/<kind>.<ext>.
 * Users upload through short-lived signed upload URLs issued here (no client storage
 * policy exists), reviewers see them through 10-minute signed view URLs, and the files
 * are deleted RETENTION_DAYS after the decision — only the outcome is kept.
 */
export const IDENTITY_BUCKET = 'identity';
export const RETENTION_DAYS = 30;
export const VIEW_URL_SECONDS = 600;

export type IdentityFileKind = 'front' | 'back' | 'selfie';
const EXT_BY_TYPE: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };
export const IDENTITY_CONTENT_TYPES = Object.keys(EXT_BY_TYPE);

/** A path the given user may submit: their own folder, a known kind, a known extension. */
export const isOwnIdentityPath = (userId: string, path: unknown, kind: IdentityFileKind): path is string =>
    typeof path === 'string'
    && new RegExp(`^${userId}/[0-9a-f-]{36}/${kind}\\.(jpg|png|webp|heic)$`).test(path);

export const createUploadTargets = async (userId: string, contentTypes: Partial<Record<IdentityFileKind, string>>) => {
    const submission = randomUUID();
    const targets: Partial<Record<IdentityFileKind, { path: string; token: string; signedUrl: string }>> = {};
    for (const [kind, type] of Object.entries(contentTypes) as [IdentityFileKind, string][]) {
        const ext = EXT_BY_TYPE[type];
        if (!ext) continue;
        const path = `${userId}/${submission}/${kind}.${ext}`;
        const { data, error } = await supabase.storage.from(IDENTITY_BUCKET).createSignedUploadUrl(path);
        if (error || !data) throw error ?? new Error('Could not create upload URL');
        targets[kind] = { path, token: data.token, signedUrl: data.signedUrl };
    }
    return targets;
};

export const signedViewUrl = async (path: string | null | undefined): Promise<string | null> => {
    if (!path) return null;
    const { data } = await supabase.storage.from(IDENTITY_BUCKET).createSignedUrl(path, VIEW_URL_SECONDS);
    return data?.signedUrl ?? null;
};

/** Apply a reviewer's decision. Approval marks the user and all their listings as verified. */
export const decideVerification = async (id: string, reviewerId: string, decision: 'approved' | 'rejected', reason?: string | null) => {
    const now = new Date().toISOString();
    const { data: rows, error } = await supabase.from('identity_verifications')
        .update({ status: decision, reviewed_by: reviewerId, reviewed_at: now, reject_reason: decision === 'rejected' ? (reason ?? null) : null })
        .eq('id', id).eq('status', 'pending').select('id, user_id');
    if (error) throw error;
    const row = rows?.[0];
    if (!row) return null;

    if (decision === 'approved') {
        await supabase.from('users').update({ verified_at: now }).eq('id', row.user_id);
        await supabase.from('products').update({ seller_verified: true }).eq('seller_id', row.user_id);
    }
    notify({
        userId: row.user_id, type: 'verification_result',
        title: decision === 'approved' ? 'Tu identidad fue verificada' : 'No pudimos verificar tu identidad',
        body: decision === 'approved' ? 'Tus anuncios ya muestran la insignia de vendedor verificado.' : (reason ?? 'Vuelve a intentarlo con fotos más claras.'),
        data: { result: decision, reason: reason ?? null },
    });
    return row;
};

/** Cron: delete ID photos RETENTION_DAYS after the decision (the row and outcome stay). */
export const purgeReviewedIdentityFiles = async (limit = 20): Promise<number> => {
    const cutoff = new Date(Date.now() - RETENTION_DAYS * 86400_000).toISOString();
    const { data, error } = await supabase.from('identity_verifications')
        .select('id, front_path, back_path, selfie_path')
        .neq('status', 'pending').is('files_deleted_at', null).lt('reviewed_at', cutoff).limit(limit);
    if (error) {
        if (error.code !== '42P01') console.error('[Identity] purge query failed:', error.message);
        return 0;
    }
    let purged = 0;
    for (const row of data ?? []) {
        const paths = [row.front_path, row.back_path, row.selfie_path].filter(Boolean) as string[];
        const { error: removeError } = await supabase.storage.from(IDENTITY_BUCKET).remove(paths);
        if (removeError) { console.error('[Identity] remove failed for', row.id, removeError.message); continue; }
        await supabase.from('identity_verifications').update({ files_deleted_at: new Date().toISOString() }).eq('id', row.id);
        purged++;
    }
    return purged;
};
