import { useCopy } from '@/i18n/useCopy';
import React from 'react';
import { Home, Plus, User as UserIcon, MessageCircle, Heart } from 'lucide-react';
import { useLanguage } from '@/i18n';

export type NavTab = 'home' | 'saved' | 'chat-list' | 'profile' | 'product' | 'other';

interface BottomNavProps {
  currentView: NavTab;
  onChangeView: (view: 'home' | 'saved' | 'chat-list' | 'profile') => void;
  onSellClick: () => void;
  unreadCount: number;
  orderCount: number;
  user?: { avatar: string; name: string } | null;
}

const Badge: React.FC<{ n: number }> = ({ n }) =>
  n > 0 ? (
    <span className="absolute -top-1.5 -right-2.5 bg-brand-600 text-white text-[10px] font-bold min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full ring-2 ring-white tabular-nums">
      {n > 99 ? '99+' : n}
    </span>
  ) : null;

/**
 * Mobile tab bar: Inicio · Guardados · [Vender] · Tratos · Mi cuenta.
 * Every target is at least 48×48; the sell button is the one strong colour on the bar.
 */
export const BottomNav: React.FC<BottomNavProps> = ({
  currentView,
  onChangeView,
  onSellClick,
  unreadCount,
  orderCount,
  user,
}) => {
  const c = useCopy();
  const { t } = useLanguage();

  const tab = (
    view: 'home' | 'saved' | 'chat-list' | 'profile',
    label: string,
    icon: (active: boolean) => React.ReactNode,
    badge = 0,
  ) => {
    const active = currentView === view;
    return (
      <button
        type="button"
        onClick={() => onChangeView(view)}
        aria-current={active ? 'page' : undefined}
        className={`flex-1 min-w-0 min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors active:bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${active ? 'text-brand-700' : 'text-gray-500'}`}
      >
        <span className="relative">
          {icon(active)}
          <Badge n={badge} />
        </span>
        <span className={`text-[11px] leading-tight max-[360px]:text-[10px] ${active ? 'font-extrabold' : 'font-semibold'}`}>{label}</span>
      </button>
    );
  };

  return (
    <nav
      aria-label={t('nav.main')}
      className="md:hidden fixed bottom-0 inset-x-0 z-nav pb-safe bg-white/95 backdrop-blur-xl border-t border-gray-100 shadow-[0_-4px_16px_rgba(0,0,0,0.04)]"
    >
      <div className="grid grid-cols-5 items-stretch px-1 py-1">
        {tab('home', t('nav.home'), (a) => (
          <Home size={23} strokeWidth={a ? 2.5 : 2} />
        ))}
        {tab('saved', c('Guardados', 'Saved', '收藏'), (a) => (
          <Heart size={23} strokeWidth={a ? 2.5 : 2} />
        ))}

        <button type="button" onClick={onSellClick} aria-label={t('nav.sell')} className="flex flex-col items-center justify-center gap-0.5 active:scale-95">
          <span
            className={`h-10 px-3.5 rounded-[15px] bg-brand-600 hover:bg-brand-700 active:scale-95 text-white flex items-center gap-1  transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 `}
          >
            <Plus size={22} strokeWidth={2.75} />
          </span>
          <span className="text-[11px] font-bold">{c('Vender', 'Sell', '发布')}</span>
        </button>

        {tab(
          'chat-list',
          c('Tratos', 'Deals', '交易'),
          (a) => (
            <MessageCircle size={23} strokeWidth={a ? 2.5 : 2} />
          ),
          unreadCount + orderCount,
        )}
        {tab('profile', t('nav.account'), (a) =>
          user ? (
            <img
              src={user.avatar}
              alt=""
              className={`w-[23px] h-[23px] rounded-full object-cover ring-2 ${a ? 'ring-brand-500' : 'ring-gray-200'}`}
            />
          ) : (
            <UserIcon size={23} strokeWidth={a ? 2.5 : 2} />
          ),
        )}
      </div>
    </nav>
  );
};
