import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type { User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useOrders, requiresAction } from '@/features/orders';
import { useBankReturn } from '@/features/orders/useBankReturn';
import { useBackNavigation } from '@/lib/useBackNavigation';
import OrderList from '@/features/orders/components/OrderList';
import { SignedOutPlaceholder } from '@/components/SignedOutPlaceholder';
import { AgentLine, Button, IconButton, Segmented } from '@/components/ui/primitives';

type Role = 'buyer' | 'seller';

/** /orders?role=buyer|seller and /orders?id=…: everything being bought or sold, and its next step. */
export const OrdersPage: React.FC<{ user: User | null }> = ({ user }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const goBack = useBackNavigation('/');
    const [params, setParams] = useSearchParams();
    const { orders, isLoading, failed } = useOrders();
    const bank = useBankReturn(user?.id);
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
            {bank && (
                <div role="status" className="mt-4 rounded-3xl bg-blush p-4">
                    <AgentLine>{bank === 'booking' ? c('Estoy registrando tu pago…', 'Recording your payment…', '正在登记你的付款…')
                        : bank === 'paid' ? c('Recibimos tu pago. Lo guardamos hasta que confirmes que lo tienes.', 'We have your payment. We hold it until you confirm you have it.', '已收到付款，由平台保管，你确认收货后才给卖家。')
                        : bank === 'returned' ? c('El pedido ya estaba cerrado: te devolvemos todo. El banco tarda de 5 a 10 días hábiles.', 'The order was already closed: you get everything back. Banks take 5 to 10 business days.', '订单已经关闭，钱会全额退回，银行一般要 5 到 10 个工作日。')
                        : bank === 'checking' ? c('Tu banco todavía lo está confirmando. No vuelvas a pagar: el pedido se actualiza solo.', "Your bank is still confirming it. Don't pay again: the order updates by itself.", '银行还在确认，请勿重复支付，订单会自动更新。')
                        : c('Tu banco no aprobó el pago y no se cobró nada. Inténtalo otra vez o usa otra tarjeta.', 'Your bank did not approve the payment and nothing was charged. Try again or use another card.', '银行没有批准这笔付款，没有扣款。可以再试一次，或者换一张卡。')}</AgentLine>
                </div>
            )}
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
