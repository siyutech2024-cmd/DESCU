import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { queryKeys } from '@/lib/queryClient';
import { useOrders } from '@/features/orders';
import { waitingFirst } from '@/features/orders/orderActions';
import { useLanguage } from '@/i18n';
import { useCopy } from '@/i18n/useCopy';
import { User } from '@/types';
import { OrderStatusCard } from './OrderStatusCard';
import { DisputeModal } from './DisputeModal';
import { ShipmentModal } from './ShipmentModal';
import { PayOrderSheet } from './PayOrderSheet';
import { LoadFailed } from '@/components/LoadFailed';
import { ConfirmSheet } from '@/components/ui/Sheet';
import { Button, EmptyState } from '@/components/ui/primitives';
import type { Order } from '@/types';

interface OrderListProps {
    role: 'buyer' | 'seller';
    currentUser: User;
    focusId?:string;
}

const OrderList: React.FC<OrderListProps> = ({ role, currentUser, focusId }) => {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { t } = useLanguage();
    const c = useCopy();
    // Single source of truth: the shared, polled orders query (no second fetch here).
    const { orders: allOrders, isLoading, failed, isFetching, refetch } = useOrders();

    const orders = useMemo(
        () => waitingFirst(allOrders.filter(o => (!focusId || o.id===focusId) && (role === 'seller' ? o.seller_id === currentUser.id : o.buyer_id === currentUser.id)), currentUser.id),
        [allOrders, role, currentUser.id, focusId]
    );

    const [showShipModal, setShowShipModal] = useState(false);
    const [showDisputeModal, setShowDisputeModal] = useState(false);
    const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
    const [confirmingId, setConfirmingId] = useState<string | null>(null);
    // Two-tap confirmation (replaces the blocking `confirm()` dialog) for the irreversible receipt confirmation.
    const [armedOrderId, setArmedOrderId] = useState<string | null>(null);
    const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
    const [isCancelling, setIsCancelling] = useState(false);
    const [paying, setPaying] = useState<Order | null>(null);

    // Mirrors the server rule (domain/orderStatus.cancelBlockReason): buyer cancels unpaid online
    // orders; either party cancels a cash order that has not been completed.
    const canCancel = (order: Order): boolean => {
        if (order.payment_method === 'online') return role === 'buyer' && order.status === 'pending_payment';
        const confirmed = role === 'buyer' ? order.buyer_confirmed_at : order.seller_confirmed_at;
        return !confirmed && (order.status === 'paid' || order.status === 'meetup_arranged');
    };

    const handleCancel = async () => {
        if (!cancelTarget) return;
        setIsCancelling(true);
        try {
            await api.post(`/api/orders/${cancelTarget.id}/cancel`, {}, { auth: 'required' });
            notify.success(t('orders.cancel_success'));
            setCancelTarget(null);
            refreshOrders();
        } catch (err) {
            notify.fromError(err, t('orders.cancel_failed'));
        } finally {
            setIsCancelling(false);
        }
    };

    const refreshOrders = () => {
        queryClient.invalidateQueries({ queryKey: queryKeys.orders(currentUser.id) });
    };

    const handleOpenShipModal = (orderId: string) => {
        setSelectedOrderId(orderId);
        setShowShipModal(true);
    };

    const handleConfirmReceipt = async (orderId: string) => {
        if (armedOrderId !== orderId) {
            setArmedOrderId(orderId);
            notify.info(t('orders.confirm_receipt_hint'));
            return;
        }
        setArmedOrderId(null);
        setConfirmingId(orderId);
        try {
            await api.post('/api/orders/confirm', { orderId }, { auth: 'required' });
            notify.success(t('orders.confirm_success'));
            refreshOrders();
        } catch (err) {
            notify.fromError(err, t('orders.confirm_failed'));
        } finally {
            setConfirmingId(null);
        }
    };

    if (isLoading) return <div className="animate-pulse space-y-3" role="status" aria-label={t('orders.loading')}>{[0, 1].map(i => <div key={i} className="h-36 rounded-[28px] bg-gray-100" />)}</div>;
    if (failed) return <LoadFailed className="!pt-4" title={c('No pude cargar tus pedidos.', "I couldn't load your orders.", '订单没加载出来。')} retry={refetch} busy={isFetching} />;

    return (
        <div className="space-y-3">
            {orders.length === 0 && <EmptyState className="!pt-4" title={role === 'seller' ? c('Todavía no te compran nada.', 'Nobody has bought from you yet.', '还没有人下单。') : c('Todavía no compras nada.', "You haven't bought anything yet.", '你还没有买过东西。')} hint={role === 'seller' ? c('Cuando alguien compre algo tuyo, aquí verás el siguiente paso.', 'When somebody buys from you, the next step shows up here.', '有人购买后，这里会显示下一步。') : c('Cuando compres algo, aquí verás el siguiente paso.', 'When you buy something, the next step shows up here.', '购买后，这里会显示下一步。')} />}

            {orders.map(order => {
                const productId = order.product_id || order.product?.id;
                const actions: React.ReactNode[] = [];
                if (role === 'buyer' && order.payment_method === 'online' && order.status === 'pending_payment') {
                    actions.push(<Button key="pay" size="sm" onClick={() => setPaying(order)}>{c('Pagar', 'Pay', '去付款')}</Button>);
                }
                if (role === 'seller' && (order.status === 'paid' || order.status === 'escrow_held') && order.order_type === 'shipping') {
                    actions.push(<Button key="ship" size="sm" onClick={() => handleOpenShipModal(order.id)}>{t('orders.ship_item')}</Button>);
                }
                if (role === 'buyer' && order.status === 'shipped') {
                    actions.push(
                        <Button key="confirm" size="sm" variant={armedOrderId === order.id ? 'danger' : 'primary'} loading={confirmingId === order.id} onClick={() => handleConfirmReceipt(order.id)}>
                            {armedOrderId === order.id ? t('orders.confirm_receipt_again') : t('orders.confirm_receipt')}
                        </Button>,
                    );
                }
                if (canCancel(order)) {
                    actions.push(<Button key="cancel" size="sm" variant="ghost" onClick={() => setCancelTarget(order)}>{t('orders.cancel')}</Button>);
                }
                if (role === 'buyer' && ['paid', 'escrow_held', 'meetup_arranged', 'shipped'].includes(order.status)) {
                    actions.push(<Button key="dispute" size="sm" variant="ghost" className="!text-red-700" onClick={() => { setSelectedOrderId(order.id); setShowDisputeModal(true); }}>{t('orders.dispute')}</Button>);
                }
                return (
                    <OrderStatusCard
                        key={order.id}
                        order={order}
                        currentUser={currentUser}
                        onStatusChange={refreshOrders}
                        onOpenProduct={() => { if (productId) navigate(`/product/${productId}`); else notify.error(t('orders.product_unavailable')); }}
                        actions={actions.length > 0 ? actions : undefined}
                    />
                );
            })}

            {paying && <PayOrderSheet order={paying} onClose={() => { setPaying(null); refreshOrders(); }} />}

            <ShipmentModal
                isOpen={showShipModal}
                orderId={selectedOrderId || ''}
                onClose={() => setShowShipModal(false)}
                onSuccess={refreshOrders}
            />

            <DisputeModal
                isOpen={showDisputeModal}
                orderId={selectedOrderId || ''}
                onClose={() => setShowDisputeModal(false)}
                onSuccess={refreshOrders}
            />

            <ConfirmSheet
                open={cancelTarget !== null}
                onClose={() => setCancelTarget(null)}
                onConfirm={handleCancel}
                busy={isCancelling}
                destructive
                title={t('orders.cancel_confirm_title')}
                description={cancelTarget?.payment_method === 'online' ? t('orders.cancel_confirm_body_unpaid') : t('orders.cancel_confirm_body_cash')}
                confirmLabel={t('orders.cancel')}
                cancelLabel={t('orders.cancel_keep')}
            />
        </div>
    );
};

export default OrderList;
