import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, Loader2 } from 'lucide-react';
import type { User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage, useLocale } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useAuth } from '@/features/auth';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { queryKeys } from '@/lib/queryClient';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { compressImage } from '@/services/utils';
import { uploadAvatarImage } from '@/services/supabase';
import { getUserRatingStats } from '@/services/ratingService';
import { VerifySheet, useVerification } from '@/features/growth';
import { PartnerCard } from '@/features/mayoreo/PartnerCard';
import { NoticeSwitches } from '@/features/notifications';
import { SellerPayoutCard } from '@/features/orders/components/SellerPayoutCard';
import { SignedOutPlaceholder } from '@/components/SignedOutPlaceholder';
import { Sheet } from '@/components/ui/Sheet';
import { Button, Field, IconButton, LinkRow, inputClass } from '@/components/ui/primitives';

interface ProfilePageProps {
    user: User | null;
    onUpdateUser: (user: User) => void;
    onVerifyUser: () => void;
}
interface Trust { score?: number; completedSales?: number; completedPurchases?: number; memberSince?: string | null }

/** /profile: who the person is on DESCU, how they get paid, and their identity check. */
export const ProfilePage: React.FC<ProfilePageProps> = ({ user, onUpdateUser, onVerifyUser }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const locale = useLocale();
    const navigate = useNavigate();
    const goBack = useBackNavigation('/');
    const { logout } = useAuth();
    const [params, setParams] = useSearchParams();
    const [name, setName] = useState('');
    const [editing, setEditing] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [verifying, setVerifying] = useState(params.get('verify') === '1');
    const file = useRef<HTMLInputElement>(null);
    useSEO({ title: `${t('nav.account')} | DESCU`, noindex: true });

    const { data: verification } = useVerification(!!user);
    const { data: trust } = useQuery({ queryKey: ['trust', user?.id], queryFn: () => api.get<Trust>(`/api/users/${user!.id}/credit`), enabled: !!user, staleTime: 60_000 });
    const { data: stats } = useQuery({ queryKey: queryKeys.ratings(user?.id ?? ''), queryFn: () => getUserRatingStats(user!.id), enabled: !!user });

    // Back from Stripe after connecting a bank account.
    useEffect(() => {
        if (!params.get('onboarding_success')) return;
        notify.success(t('payout.connected'));
        setParams({}, { replace: true });
    }, [params, setParams, t]);

    if (!user) return <SignedOutPlaceholder hintKey="auth.signed_out_hint_profile" />;

    const identity = user.isVerified ? 'approved' : verification?.status ?? 'none';

    const changeAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const chosen = e.target.files?.[0];
        e.target.value = '';
        if (!chosen) return;
        setUploading(true);
        try {
            // Compress and upload to Storage, never a data URL (it would end up inside every JWT).
            const url = await uploadAvatarImage(await compressImage(chosen, 512, 0.8, 120), user.id);
            if (!url) throw new Error('upload failed');
            onUpdateUser({ ...user, avatar: url });
        } catch {
            notify.error(t('toast.upload_failed'));
        } finally {
            setUploading(false);
        }
    };
    const saveName = (e: React.FormEvent) => {
        e.preventDefault();
        const next = name.trim();
        if (!next) return;
        if (next !== user.name) onUpdateUser({ ...user, name: next });
        setEditing(false);
    };

    const facts = [
        { label: t('trust.sales'), value: trust ? String(trust.completedSales ?? 0) : '–' },
        { label: t('trust.purchases'), value: trust ? String(trust.completedPurchases ?? 0) : '–' },
        { label: c('Reseñas', 'Reviews', '评价'), value: !stats ? '–' : stats.total_reviews > 0 ? `${Number(stats.average_rating).toFixed(1)} (${stats.total_reviews})` : '0' },
    ];
    const arrow = <ChevronRight size={18} className="flex-shrink-0 text-gray-400" />;

    return (
        <main className="mx-auto w-full min-w-0 max-w-2xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>

            <section className="mt-2 flex items-center gap-4">
                <button type="button" onClick={() => file.current?.click()} disabled={uploading} aria-label={t('profile.change_avatar')} className="relative h-20 w-20 flex-shrink-0 overflow-hidden rounded-full bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                    <img src={user.avatar} alt="" className="h-full w-full object-cover" />
                    {uploading && <span className="absolute inset-0 grid place-items-center bg-gray-900/50 text-white"><Loader2 size={22} className="animate-spin" /></span>}
                </button>
                <input ref={file} type="file" accept="image/*" className="hidden" tabIndex={-1} aria-hidden="true" onChange={changeAvatar} />
                <div className="min-w-0 flex-1">
                    <h1 className="truncate text-[27px] font-semibold leading-9 tracking-[-0.015em]">{user.name}</h1>
                    <p className="truncate text-sm text-gray-500">{user.email}</p>
                    <button type="button" className="min-h-11 text-sm font-bold text-brand-700" onClick={() => { setName(user.name); setEditing(true); }}>{c('Cambiar nombre', 'Change name', '修改名字')}</button>
                </div>
            </section>

            <dl className="mt-3 grid grid-cols-3 rounded-3xl bg-gray-100 py-4">
                {facts.map(f => (
                    <div key={f.label} className="px-4 [&+&]:border-l [&+&]:border-gray-300">
                        <dt className="text-[13px] text-gray-600">{f.label}</dt>
                        <dd className="mt-0.5 text-xl font-bold">{f.value}</dd>
                    </div>
                ))}
            </dl>
            {trust?.memberSince && <p className="mt-3 text-sm text-gray-600">{t('trust.member_since')} {new Date(trust.memberSince).toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</p>}

            <PartnerCard userId={user.id} className="mt-6" />

            <section className="mt-9">
                <h2 className="mb-3 text-base font-bold">{c('Cobrar tus ventas', 'Getting paid', '收款')}</h2>
                <SellerPayoutCard userId={user.id} />
            </section>

            <NoticeSwitches />

            <section className="mt-9 border-b border-gray-200">
                <LinkRow
                    onClick={() => setVerifying(true)}
                    detail={identity === 'approved' ? t('verify.approved_hint') : identity === 'pending' ? t('verify.pending_hint') : identity === 'rejected' ? t('verify.rejected') : t('verify.why')}
                    end={arrow}
                >
                    {identity === 'approved' ? t('profile.is_verified') : identity === 'pending' ? c('Identidad en revisión', 'Identity under review', '实名审核中') : t('verify.title')}
                </LinkRow>
                <LinkRow onClick={() => navigate('/ventas')} end={arrow}>{c('Mis ventas', 'My listings', '我在卖的')}</LinkRow>
                <LinkRow onClick={() => navigate('/orders')} end={arrow}>{c('Pedidos', 'Orders', '订单')}</LinkRow>
                <LinkRow onClick={() => navigate('/contacto')} end={arrow}>{t('footer.contact')}</LinkRow>
                <LinkRow onClick={() => navigate('/envios-y-devoluciones')} end={arrow}>{t('footer.returns')}</LinkRow>
                <LinkRow onClick={() => navigate('/terminos')} end={arrow}>{t('footer.terms')}</LinkRow>
                <LinkRow onClick={() => navigate('/privacy-policy')} end={arrow}>{t('profile.privacy_policy')}</LinkRow>
                <LinkRow onClick={() => navigate('/eliminar-cuenta')} end={arrow}>{c('Eliminar mi cuenta', 'Delete my account', '注销账号')}</LinkRow>
                <LinkRow onClick={() => { void logout().then(() => navigate('/')); }}>{t('nav.logout')}</LinkRow>
            </section>

            <Sheet open={editing} onClose={() => setEditing(false)} size="sm" title={c('Tu nombre', 'Your name', '你的名字')} closeLabel={t('modal.close')}>
                <form onSubmit={saveName} className="space-y-4">
                    <Field htmlFor="profile-name" hint={c('Así te ven compradores y vendedores.', 'This is how buyers and sellers see you.', '买家和卖家看到的名字。')}>
                        <input id="profile-name" aria-label={t('profile.name')} value={name} onChange={e => setName(e.target.value)} maxLength={60} className={inputClass} data-autofocus />
                    </Field>
                    <Button type="submit" block disabled={!name.trim()}>{t('profile.save')}</Button>
                </form>
            </Sheet>
            <VerifySheet open={verifying} onClose={() => { setVerifying(false); if (params.get('verify')) setParams({}, { replace: true }); }} onVerified={onVerifyUser} />
        </main>
    );
};
