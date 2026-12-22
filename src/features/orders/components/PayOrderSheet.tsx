import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Order } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { api } from '@/lib/api/client';
import { explainError } from '@/lib/errors';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/primitives';
import { CardPayment } from './CardPayment';

/** Finish paying an order that was left unpaid. The server returns the same payment for the same order, so it can never be charged twice. */
export const PayOrderSheet: React.FC<{ order: Order; onClose: () => void }> = ({ order, onClose }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const { formatCurrency } = useRegion();
    const [result, setResult] = useState<'paid' | 'checking' | null>(null);
    const { data, error, isLoading, refetch } = useQuery({
        queryKey: ['order-payment', order.id],
        queryFn: () => api.post<{ clientSecret: string }>('/api/stripe/create-payment-intent', { orderId: order.id }, { auth: 'required' }),
        staleTime: Infinity,
        gcTime: 0,
        retry: 0,
    });
    return (
        <Sheet open onClose={onClose} variant="bottom" size="md" title={result === 'paid' ? c('Pago recibido', 'Payment received', '付款成功') : t('checkout.secure_payment')} closeLabel={t('modal.close')}>
            {result ? (
                <div className="space-y-5" role="status">
                    <p className="text-[15px] leading-[22px]">
                        {result === 'paid'
                            ? order.order_type === 'meetup' ? t('checkout.meetup_success') : t('checkout.shipping_success')
                            : c('Estamos confirmando tu pago. No vuelvas a pagar: el pedido se actualiza solo.', "We are confirming your payment. Don't pay again: the order updates by itself.", '正在确认付款，请勿重复支付，订单会自动更新。')}
                    </p>
                    <Button block size="lg" onClick={onClose}>{c('Ver mi pedido', 'See my order', '查看订单')}</Button>
                </div>
            ) : error ? (
                <div className="space-y-4">
                    <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{c('No se pudo abrir el pago.', "Couldn't open the payment.", '无法打开付款。')} {explainError(error)}</p>
                    <Button block variant="secondary" onClick={() => refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>
                </div>
            ) : isLoading || !data ? (
                <div className="h-40 animate-pulse rounded-3xl bg-gray-100" role="status" aria-label={t('common.loading')} />
            ) : (
                <>
                    <p className="mb-4 text-[15px] text-gray-600">{t('checkout.total')} <span className="font-bold text-gray-900">{formatCurrency(Number(order.total_amount), order.currency || 'MXN')}</span></p>
                    <CardPayment orderId={order.id} clientSecret={data.clientSecret} onSuccess={() => setResult('paid')} onPending={() => setResult('checking')} onCancel={onClose} />
                </>
            )}
        </Sheet>
    );
};
