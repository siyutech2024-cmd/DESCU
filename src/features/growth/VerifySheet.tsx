import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Contact, CreditCard, UserRound } from 'lucide-react';
import { useLanguage } from '@/i18n';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { supabase } from '@/services/supabase';
import { compressImage } from '@/services/utils';
import { Sheet } from '@/components/ui/Sheet';
import { Button, ChoiceChip } from '@/components/ui/primitives';

type DocType = 'ine' | 'passport';
type Kind = 'front' | 'back' | 'selfie';
export interface VerificationState { status: 'none' | 'pending' | 'approved' | 'rejected'; verifiedAt: string | null; latest: { reject_reason?: string | null } | null }

export const useVerification = (enabled: boolean) =>
    useQuery({
        queryKey: ['verification'],
        queryFn: () => api.get<VerificationState>('/api/verification', { auth: 'required' }),
        enabled,
        staleTime: 60_000,
    });

const PhotoSlot: React.FC<{ label: string; hint: string; icon: React.ReactNode; file: File | null; capture?: 'user' | 'environment'; onPick: (f: File) => void }> = ({ label, hint, icon, file, capture, onPick }) => {
    const [preview, setPreview] = useState<string | null>(null);
    useEffect(() => {
        if (!file) { setPreview(null); return; }
        const url = URL.createObjectURL(file);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [file]);
    return (
        <label className="flex min-h-[76px] cursor-pointer items-center gap-3 rounded-3xl border-[1.5px] border-gray-300 bg-white p-2.5 pr-4 hover:border-gray-900 focus-within:ring-4 focus-within:ring-brand-200">
            <span className="flex h-14 w-14 flex-shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gray-100 text-gray-500">
                {preview ? <img src={preview} alt="" className="w-full h-full object-cover" /> : icon}
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-gray-900">{label}</span>
                <span className="line-clamp-2 text-[13px] leading-[18px] text-gray-500">{file ? file.name : hint}</span>
            </span>
            <Camera size={18} className="flex-shrink-0 text-gray-900" />
            <input type="file" accept={capture ? 'image/*' : 'image/jpeg,image/png,image/webp'} capture={capture} className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) onPick(f); }} />
        </label>
    );
};

/**
 * "Vendedor verificado": photo of an official ID (INE both sides, or passport) plus a selfie.
 * Files go straight to a private bucket through one-shot signed URLs; a person reviews them,
 * and they are deleted 30 days after the decision.
 */
export const VerifySheet: React.FC<{ open: boolean; onClose: () => void; onVerified?: () => void }> = ({ open, onClose, onVerified }) => {
    const { t } = useLanguage();
    const qc = useQueryClient();
    const { data: state } = useVerification(open);
    const [docType, setDocType] = useState<DocType>('ine');
    const [files, setFiles] = useState<Record<Kind, File | null>>({ front: null, back: null, selfie: null });
    const [busy, setBusy] = useState(false);

    useEffect(() => { if (state?.status === 'approved') onVerified?.(); }, [state?.status, onVerified]);

    const ready = !!files.front && !!files.selfie && (docType === 'passport' || !!files.back);

    const submit = async () => {
        setBusy(true);
        try {
            const kinds = (['front', 'back', 'selfie'] as Kind[]).filter(k => files[k] && (k !== 'back' || docType === 'ine'));
            const compressed: Partial<Record<Kind, File>> = {};
            for (const k of kinds) compressed[k] = await compressImage(files[k]!, 1600, 0.85, 900);
            const types = Object.fromEntries(kinds.map(k => [k, 'image/jpeg']));
            const { targets } = await api.post<{ targets: Record<Kind, { path: string; token: string }> }>('/api/verification/upload-urls', types, { auth: 'required' });
            for (const k of kinds) {
                const { error } = await supabase.storage.from('identity').uploadToSignedUrl(targets[k].path, targets[k].token, compressed[k]!, { contentType: 'image/jpeg' });
                if (error) throw error;
            }
            await api.post('/api/verification', {
                docType, frontPath: targets.front.path, selfiePath: targets.selfie.path,
                ...(docType === 'ine' ? { backPath: targets.back.path } : {}),
            }, { auth: 'required' });
            notify.success(t('verify.sent'));
            setFiles({ front: null, back: null, selfie: null });
            qc.invalidateQueries({ queryKey: ['verification'] });
        } catch (err) {
            notify.fromError(err, t('verify.failed'));
        } finally {
            setBusy(false);
        }
    };

    const status = state?.status ?? 'none';

    return (
        <Sheet open={open} onClose={onClose} variant="bottom" size="md" title={status === 'approved' ? t('profile.is_verified') : status === 'pending' ? t('verify.pending') : t('verify.title')} closeLabel={t('modal.close')}>
            {status === 'approved' ? (
                <p className="pb-2 text-[15px] leading-[22px]">{t('verify.approved_hint')}</p>
            ) : status === 'pending' ? (
                <p className="pb-2 text-[15px] leading-[22px]">{t('verify.pending_hint')}</p>
            ) : (
                <div className="space-y-4">
                    {status === 'rejected' && (
                        <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{t('verify.rejected')}{state?.latest?.reject_reason ? `: ${state.latest.reject_reason}` : ''}</p>
                    )}
                    <p className="text-[15px] leading-[22px] text-gray-600">{t('verify.why')}</p>
                    <div className="flex gap-2">
                        <ChoiceChip selected={docType === 'ine'} onClick={() => setDocType('ine')}>{t('verify.doc_ine')}</ChoiceChip>
                        <ChoiceChip selected={docType === 'passport'} onClick={() => setDocType('passport')}>{t('verify.doc_passport')}</ChoiceChip>
                    </div>
                    <div className="space-y-2">
                        <PhotoSlot label={docType === 'ine' ? t('verify.front') : t('verify.passport_page')} hint={t('verify.photo_hint')} icon={<Contact size={22} />} capture="environment" file={files.front} onPick={f => setFiles(s => ({ ...s, front: f }))} />
                        {docType === 'ine' && <PhotoSlot label={t('verify.back')} hint={t('verify.photo_hint')} icon={<CreditCard size={22} />} capture="environment" file={files.back} onPick={f => setFiles(s => ({ ...s, back: f }))} />}
                        <PhotoSlot label={t('verify.selfie')} hint={t('verify.selfie_hint')} icon={<UserRound size={22} />} capture="user" file={files.selfie} onPick={f => setFiles(s => ({ ...s, selfie: f }))} />
                    </div>
                    <p className="text-[13px] leading-[19px] text-gray-500">{t('verify.privacy')}</p>
                    <Button size="lg" block loading={busy} disabled={!ready} onClick={submit}>{t('verify.submit')}</Button>
                </div>
            )}
        </Sheet>
    );
};
