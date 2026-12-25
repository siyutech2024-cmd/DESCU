import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import type { Language, User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { supabase } from '@/services/supabase';
import { notify } from '@/lib/toast';
import { Sheet } from '@/components/ui/Sheet';
import { Button, CountBadge, LinkRow, Segmented } from '@/components/ui/primitives';

interface AccountMenuProps {
    open: boolean;
    onClose: () => void;
    user: User | null;
    onLogin: () => void;
    onRegion: () => void;
    regionName: string;
    orders: number;
    notices: number;
}

/** Everything that is not buying or selling right now. A sheet on phones, a corner panel on desktop. */
export const AccountMenu: React.FC<AccountMenuProps> = ({ open, onClose, user, onLogin, onRegion, regionName, orders, notices }) => {
    const c = useCopy();
    const { t, language, setLanguage } = useLanguage();
    const navigate = useNavigate();
    const go = (to: string) => { onClose(); navigate(to); };

    const signOut = async () => {
        onClose();
        const { error } = await supabase.auth.signOut();
        if (error) notify.fromError(error, t('toast.action_failed'));
    };

    const row = (label: string, to: string, n = 0) => (
        <LinkRow onClick={() => go(to)} end={<span className="flex items-center gap-1.5"><CountBadge n={n} /><ChevronRight size={18} className="text-gray-400" /></span>}>{label}</LinkRow>
    );

    return (
        <Sheet
            open={open}
            onClose={onClose}
            variant="bottom"
            size="sm"
            title={user ? user.name : c('Menú', 'Menu', '菜单')}
            closeLabel={t('modal.close')}
            className="md:ml-auto md:mr-[max(0px,calc((100vw-74rem)/2))] md:mt-12 md:self-start"
        >
            {!user && (
                <div className="pb-5">
                    <p className="mb-3 text-[15px] leading-snug text-gray-600">{c('Entra para vender, guardar y hablar con vendedores.', 'Sign in to sell, save and talk to sellers.', '登录后可以卖东西、收藏和联系卖家。')}</p>
                    <Button block onClick={() => { onClose(); onLogin(); }}>{t('nav.login')}</Button>
                </div>
            )}
            {user && (
                <>
                    {row(c('Mis ventas', 'My listings', '我在卖的'), '/ventas')}
                    {row(c('Pedidos', 'Orders', '订单'), '/orders', orders)}
                    {row(c('Guardados y alertas', 'Saved and alerts', '收藏和提醒'), '/saved')}
                    {row(c('Avisos', 'Notices', '通知'), '/notifications', notices)}
                    {row(t('nav.account'), '/profile')}
                </>
            )}
            {row(c('Publicar lo que busco', 'Post what I want', '发布求购'), '/busco')}
            {row(c('Mayoreo para tu tienda', 'Wholesale for your shop', '小店批发进货'), '/mayoreo')}
            {row(c('Recomienda y gana 2%', 'Recommend and earn 2%', '推荐店主，赚 2% 佣金'), '/mayoreo/socios')}
            {row(t('footer.how_it_works'), '/como-funciona')}
            <LinkRow onClick={() => { onClose(); onRegion(); }} detail={regionName} end={<ChevronRight size={18} className="text-gray-400" />}>{c('País y zona', 'Country and area', '国家和区域')}</LinkRow>
            <div className="border-t border-gray-200 py-3.5">
                <Segmented<Language>
                    label={c('Idioma', 'Language', '语言')}
                    value={language}
                    onChange={setLanguage}
                    options={[{ value: 'es', label: 'Español' }, { value: 'en', label: 'English' }, { value: 'zh', label: '中文' }]}
                />
            </div>
            {user && <LinkRow onClick={signOut}>{t('nav.logout')}</LinkRow>}
        </Sheet>
    );
};
