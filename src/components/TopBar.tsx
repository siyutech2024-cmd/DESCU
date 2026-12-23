import React from 'react';
import { Link } from 'react-router-dom';
import { Menu, MessageCircle } from 'lucide-react';
import type { User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { DescuLogo } from '@/components/DescuLogo';
import { buttonClass, Button, CountBadge } from '@/components/ui/primitives';

interface TopBarProps {
    user: User | null;
    onLogin: () => void;
    onSell: () => void;
    onMenu: () => void;
    /** Chats and orders waiting for an answer. */
    waiting: number;
    /** Unread notices, shown on the menu. */
    notices: number;
    /** Pages with their own header on phones (a listing, an open chat). */
    hideOnMobile?: boolean;
}

const badge = 'absolute -right-0.5 top-0 ring-2 ring-white';

/** The only fixed navigation: home, sell, chats and the account menu. */
export const TopBar: React.FC<TopBarProps> = ({ user, onLogin, onSell, onMenu, waiting, notices, hideOnMobile = false }) => {
    const c = useCopy();
    const { t } = useLanguage();
    return (
        <header className={`sticky top-0 z-nav bg-white pt-safe md:border-b md:border-gray-200 ${hideOnMobile ? 'hidden md:block' : ''}`}>
            <nav aria-label={t('nav.main')} className="mx-auto flex h-14 max-w-6xl items-center gap-1 px-4 md:h-16 md:px-6">
                <Link to="/" aria-label="DESCU" className="group -ml-1 mr-auto flex min-h-11 items-center gap-2 rounded-xl px-1 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                    <DescuLogo wordmark="responsive" />
                </Link>
                <Link to="/mayoreo" className={buttonClass('ghost', 'sm', 'mr-1 !hidden md:!inline-flex')}>{c('Mayoreo', 'Wholesale', '批发')}</Link>
                <Button variant="secondary" size="sm" onClick={onSell} className="mr-1">{t('nav.sell')}</Button>
                {user ? (
                    <Link
                        to="/chat"
                        aria-label={waiting > 0 ? c(`Mensajes: ${waiting} por responder`, `Messages: ${waiting} waiting`, `消息：${waiting} 条待回复`) : t('nav.chat')}
                        className="relative grid h-11 w-11 place-items-center rounded-full text-gray-900 transition-colors hover:bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
                    >
                        <MessageCircle size={22} />
                        <CountBadge n={waiting} className={badge} />
                    </Link>
                ) : (
                    <button type="button" onClick={onLogin} className={buttonClass('primary', 'sm')}>{t('nav.login')}</button>
                )}
                <button
                    type="button"
                    onClick={onMenu}
                    aria-haspopup="dialog"
                    aria-label={notices > 0 ? c(`Menú: ${notices} avisos`, `Menu: ${notices} notices`, `菜单：${notices} 条通知`) : c('Menú', 'Menu', '菜单')}
                    className="relative -mr-1.5 grid h-11 w-11 place-items-center rounded-full text-gray-900 transition-colors hover:bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
                >
                    {user ? <img src={user.avatar} alt="" className="h-8 w-8 rounded-full bg-gray-100 object-cover" /> : <Menu size={22} />}
                    <CountBadge n={notices} className={badge} />
                </button>
            </nav>
        </header>
    );
};
