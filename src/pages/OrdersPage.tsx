import React, { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ShoppingBag } from 'lucide-react';
import { useLanguage } from '@/i18n';
import { useOrders, requiresAction } from '@/features/orders';
import { useBackNavigation } from '@/lib/useBackNavigation';
import OrderList from '@/features/orders/components/OrderList';
import { SignedOutPlaceholder } from '@/components/SignedOutPlaceholder';
import type { User } from '../types';
import { Button, IconButton } from '@/components/ui/primitives';

type Role = 'buyer' | 'seller';

interface OrdersPageProps {
    user: User | null;
}

/**
 * /orders?role=buyer|seller — one place for everything the user is buying or selling.
 * Linked from the profile tabs and the bottom-nav order badge.
 */
export const OrdersPage: React.FC<OrdersPageProps> = ({ user }) => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const goBack = useBackNavigation('/profile');
    const [params, setParams] = useSearchParams();
    const { orders } = useOrders();

    const counts = useMemo(() => {
        if (!user) return { buyer: 0, seller: 0 };
        return {
            buyer: orders.filter(o => o.buyer_id === user.id && requiresAction(o, user.id)).length,
            seller: orders.filter(o => o.seller_id === user.id && requiresAction(o, user.id)).length,
        };
    }, [orders, user]);

    const focus = orders.find(o=>o.id===params.get('id'));
    const requested = focus ? focus.seller_id===user?.id?'seller':'buyer' : params.get('role');
    // Default to whichever side has something waiting on the user.
    const role: Role = requested === 'seller' || requested === 'buyer'
        ? requested
        : counts.buyer === 0 && counts.seller > 0 ? 'seller' : 'buyer';

    if (!user) return <SignedOutPlaceholder hintKey="auth.signed_out_hint_orders" icon={ShoppingBag} />;

    const setRole = (next: Role) => setParams({ role: next }, { replace: true });

    return (
        <div className="max-w-3xl mx-auto w-full px-4 pt-4 pb-8 animate-fade-in">
            <div className="flex items-center gap-2 mb-4">
                <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2"><ArrowLeft size={22} /></IconButton>
                <h1 className="text-2xl font-black text-gray-900 tracking-tight">{t('orders.title')}</h1>
            </div>

            <div className="flex gap-2 mb-5" role="tablist">
                {(['buyer', 'seller'] as Role[]).map(r => {
                    const active = role === r;
                    const badge = counts[r];
                    return (
                        <button
                            key={r}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setRole(r)}
                            className={`flex-1 h-10 rounded-full text-sm font-bold transition-colors flex items-center justify-center gap-2 border ${active ? 'bg-brand-600 text-white border-brand-600 shadow-sm shadow-brand-500/25' : 'bg-white text-gray-600 border-gray-200 hover:border-brand-200 hover:text-brand-700'}`}
                        >
                            {r === 'buyer' ? t('profile.buying') : t('profile.selling')}
                            {badge > 0 && (
                                <span className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center ${active ? 'bg-white/25 text-white' : 'bg-brand-600 text-white'}`}>{badge}</span>
                            )}
                        </button>
                    );
                })}
            </div>

            <OrderList focusId={focus?.id} role={role} currentUser={user} />

            <div className="mt-8 flex justify-center">
                <Button variant="secondary" onClick={() => navigate('/')}>{t('orders.keep_shopping')}</Button>
            </div>
        </div>
    );
};
