import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type { User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useOrders, requiresAction } from '@/features/orders';
import { useBackNavigation } from '@/lib/useBackNavigation';
import OrderList from '@/features/orders/components/OrderList';
import { SignedOutPlaceholder } from '@/components/SignedOutPlaceholder';
import { Button, IconButton, Segmented } from '@/components/ui/primitives';

type Role = 'buyer' | 'seller';

/** /orders?role=buyer|seller and /orders?id=…: everything being bought or sold, and its next step. */
export const OrdersPage: React.FC<{ user: User | null }> = ({ user }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const goBack = useBackNavigation('/');
    const [params, setParams] = useSearchParams();
    const { orders, isLoading, failed } = useOrders();
    useSEO({ title: `${t('orders.title')} | DESCU`, noindex: true });

    const waiting = useMemo(() => {
        const todo = user ? orders.filter(o => requiresAction(o, user.id)) : [];
        return { buyer: todo.filter(o => o.buyer_id === user?.id).length, seller: todo.filter(o => o.seller_id === user?.id).length };
    }, [orders, user]);

    if (!user) return <SignedOutPlaceholder hintKey="auth.signed_out_hint_orders" />;

    const focus = orders.find(o => o.id === params.get('id'));
    const asked = focus ? (focus.seller_id === user.id ? 'seller' : 'buyer') : params.get('role');
    // Start on whichever side has something waiting.
    const role: Role = asked === 'seller' || asked === 'buyer' ? asked : waiting.buyer === 0 && waiting.seller > 0 ? 'seller' : 'buyer';
    const total = waiting.buyer + waiting.seller;

    return (
        <main className="mx-auto w-full min-w-0 max-w-2xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <h1 className="mt-1 text-[27px] font-semibold leading-9 tracking-[-0.015em] md:text-[34px] md:leading-[44px]">
                {focus ? (role === 'seller' ? c('Tu venta.', 'Your sale.', '你卖出的订单。') : c('Tu compra.', 'Your purchase.', '你买的订单。'))
                    : isLoading || failed ? t('orders.title')
                    : total === 0 ? c('Nada pendiente de tu parte.', 'Nothing pending on your side.', '没有等你处理的订单。')
                    : total === 1 ? c('Un pedido te espera.', 'One order is waiting for you.', '有 1 个订单等你处理。')
                    : c(`${total} pedidos te esperan.`, `${total} orders are waiting for you.`, `有 ${total} 个订单等你处理。`)}
            </h1>
            {!focus && (
                <Segmented<Role>
                    className="mt-5"
                    label={c('Mi papel', 'My role', '我的身份')}
                    value={role}
                    onChange={next => setParams({ role: next }, { replace: true })}
                    options={[{ value: 'buyer', label: c('Compré', 'Bought', '我买的'), badge: waiting.buyer }, { value: 'seller', label: c('Vendí', 'Sold', '我卖的'), badge: waiting.seller }]}
                />
            )}
            <div className="mt-5"><OrderList focusId={focus?.id} role={role} currentUser={user} /></div>
            {focus && <Button variant="secondary" block className="mt-4" onClick={() => setParams({ role }, { replace: true })}>{c('Ver todos los pedidos', 'See all orders', '查看全部订单')}</Button>}
        </main>
    );
};
