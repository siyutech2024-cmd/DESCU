import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useAuth } from '@/features/auth';
import { ApiError, api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { ConfirmSheet } from '@/components/ui/Sheet';
import { AgentLine, Button, IconButton } from '@/components/ui/primitives';
import { ACCOUNT_DELETION } from '@/content/accountDeletion';
import { RichText } from '@/content/RichText';

/** Drafts, hidden chats, places… of the person who leaves. The language of the page is not about them. */
const forgetOnThisDevice = () => {
    try {
        for (const key of Object.keys(localStorage)) if (key !== 'app_language' && key !== 'app_region') localStorage.removeItem(key);
        sessionStorage.clear();
    } catch { /* storage blocked: nothing was kept */ }
};

const List: React.FC<{ title: string; items: string[] }> = ({ title, items }) => (
    <section className="mt-8">
        <h2 className="text-base font-bold">{title}</h2>
        <ul className="mt-2 border-b border-gray-200">
            {items.map(item => <li key={item} className="border-t border-gray-200 py-3 text-[15px] leading-[22px] text-gray-700">{item}</li>)}
        </ul>
    </section>
);

/** /eliminar-cuenta: what is deleted, what stays and why, and the button. Open to everybody: Google Play links here. */
export const DeleteAccountPage: React.FC = () => {
    const c = useCopy();
    const { t, language } = useLanguage();
    const text = ACCOUNT_DELETION[language];
    const navigate = useNavigate();
    const goBack = useBackNavigation('/');
    const client = useQueryClient();
    const { user, isInitialising, logout, openLoginModal } = useAuth();
    const [asking, setAsking] = useState(false);
    const [busy, setBusy] = useState(false);
    const [gone, setGone] = useState(false);
    useSEO({ title: `${text.title} | DESCU` });

    const check = useQuery({
        queryKey: ['account-deletion', user?.id],
        queryFn: () => api.get<{ openOrders: number }>('/api/users/me/deletion', { auth: 'required' }),
        enabled: !!user && !gone,
        staleTime: 0,
    });
    const open = check.data?.openOrders ?? 0;

    const erase = async () => {
        setBusy(true);
        try {
            await api.delete('/api/users/me', { auth: 'required' });
            setGone(true);
            await logout().catch(() => undefined); // the session ended together with the account
            forgetOnThisDevice();
            client.clear();
        } catch (error) {
            if (error instanceof ApiError && error.status === 409) void check.refetch();
            else if (error instanceof ApiError && error.status === 403) notify.error(c('Esta cuenta administra DESCU. No se puede eliminar aquí.', 'This account manages DESCU. It cannot be deleted here.', '这是管理员账号，不能在这里注销。'));
            else notify.error(c('No se pudo eliminar. Inténtalo otra vez.', "It couldn't be deleted. Try again.", '没有注销成功，请再试一次。'));
        } finally {
            setBusy(false);
            setAsking(false);
        }
    };

    if (gone) {
        return (
            <main className="mx-auto w-full min-w-0 max-w-2xl px-4 pb-16 pt-10 md:px-6 md:pt-16">
                <h1 className="text-[31px] font-semibold leading-[40px] tracking-[-0.02em]">{c('Listo. Tu cuenta ya no existe.', 'Done. Your account is gone.', '好了，账号已经注销。')}</h1>
                <p className="mt-2 text-[17px] leading-[26px] text-gray-600">{c('Si un día vuelves, entra con Google y empiezas de cero.', 'If you come back one day, sign in with Google and start fresh.', '以后想回来，用 Google 登录就是一个新账号。')}</p>
                <Button size="lg" className="mt-7" onClick={() => navigate('/')}>{c('Ir al inicio', 'Go to the home page', '回到首页')}</Button>
            </main>
        );
    }

    return (
        <main className="mx-auto w-full min-w-0 max-w-2xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <h1 className="mt-1 text-[31px] font-semibold leading-[40px] tracking-[-0.02em]">{text.heading}</h1>
            <p className="mt-2 text-[17px] leading-[26px] text-gray-600">{text.steps}</p>
            {user && <p className="mt-1 truncate text-[15px] text-gray-600">{user.email}</p>}

            <List title={text.deletedTitle} items={text.deleted} />
            <List title={text.keptTitle} items={text.kept} />

            <div className="mt-8">
                {isInitialising ? <div className="h-14" aria-busy="true" /> : !user ? (
                    <>
                        <Button size="lg" onClick={openLoginModal}>{t('nav.login')}</Button>
                        <p className="mt-6 text-sm leading-[21px] text-gray-600"><RichText>{text.locked}</RichText></p>
                    </>
                ) : (
                    <>
                        {open > 0 && (
                            <div className="mb-5">
                                <AgentLine className="!text-[15px] !leading-[21px]">
                                    {c(`Tienes ${open} ${open === 1 ? 'pedido' : 'pedidos'} sin terminar. Cuando se ${open === 1 ? 'cierre' : 'cierren'} podrás eliminar tu cuenta.`, `You have ${open} unfinished ${open === 1 ? 'order' : 'orders'}. Once ${open === 1 ? 'it is' : 'they are'} closed you can delete your account.`, `你还有 ${open} 笔订单没有完成，完成后就可以注销。`)}
                                </AgentLine>
                                <Button variant="secondary" className="mt-3" onClick={() => navigate('/orders')}>{c('Ver mis pedidos', 'See my orders', '查看订单')}</Button>
                            </div>
                        )}
                        <Button size="lg" variant="danger" disabled={open > 0} loading={check.isPending} onClick={() => setAsking(true)}>{text.title}</Button>
                    </>
                )}
            </div>

            <ConfirmSheet
                open={asking}
                onClose={() => setAsking(false)}
                onConfirm={() => void erase()}
                busy={busy}
                destructive
                title={c('¿Eliminar tu cuenta para siempre?', 'Delete your account for good?', '确定永久注销账号？')}
                description={c('Se elimina en este momento y no se puede recuperar.', 'It is deleted right now and cannot be recovered.', '立即生效，无法恢复。')}
                confirmLabel={c('Eliminar para siempre', 'Delete for good', '永久注销')}
                cancelLabel={t('chat.cancel')}
            />
        </main>
    );
};
