import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Order } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { api, ApiError } from '@/lib/api/client';
import { explainError } from '@/lib/errors';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/primitives';
import { CardPayment } from './CardPayment';

type Result = 'paid' | 'checking' | 'returned';

/** Finish paying an order that was left unpaid. The server returns the same payment for the same order, so it can never be charged twice. */
export const PayOrderSheet: React.FC<{ order: Order; onClose: () => void }> = ({ order, onClose }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const { formatCurrency } = useRegion();
    const [done, setDone] = useState<Result | null>(null);
    const { data, error, isLoading, isFetching, refetch } = useQuery({
        queryKey: ['order-payment', order.id],
        queryFn: () => api.post<{ clientSecret?: string; alreadyPaid?: boolean; processing?: boolean }>('/api/stripe/create-payment-intent', { orderId: order.id }, { auth: 'required' }),
        staleTime: Infinity,
        gcTime: 0,
        retry: 0,
    });
    const result: Result | null = done ?? (data?.alreadyPaid ? 'paid' : data?.processing ? 'checking' : null);
    const total = formatCurrency(Number(order.total_amount), order.currency || 'MXN');
    const gone = error instanceof ApiError && error.status === 409;
    return (
        <Sheet
            open onClose={onClose} variant="bottom" size="md" closeLabel={t('modal.close')}
            title={result === 'paid' ? c('Pago recibido', 'Payment received', '付款成功') : result === 'returned' ? c('Te devolvemos tu dinero', 'You get your money back', '钱会退给你') : gone ? c('Ya no está a la venta', 'It is no longer for sale', '这件已经不卖了') : t('checkout.secure_payment')}
        >
            {result ? (
                <div className="space-y-5" role="status">
                    <p className="text-[15px] leading-[22px]">
                        {result === 'paid' ? order.order_type === 'meetup'
                            ? c('Guardamos tu dinero hasta que confirmes que lo tienes. Acuerden lugar y hora.', 'We hold your money until you confirm you have it. Agree on a place and time.', '你确认拿到后，卖家才收到钱。去约个时间地点吧。')
                            : c('Si no lo envían en 5 días, te devolvemos todo. Te avisamos cuando salga.', 'If it is not sent within 5 days you get everything back. We tell you when it leaves.', '5 天内没寄出就全额退款，寄出时会通知你。')
                            : result === 'returned' ? c(`Otra persona lo pagó justo antes. Te devolvemos ${total} completos; el banco tarda de 5 a 10 días hábiles.`, `Somebody else paid for it just before you. You get all of ${total} back; banks take 5 to 10 business days.`, `刚好被别人先付款了。${total} 会全额退回，银行一般要 5 到 10 个工作日。`)
                            : c('Estamos confirmando tu pago. No vuelvas a pagar: el pedido se actualiza solo.', "We are confirming your payment. Don't pay again: the order updates by itself.", '正在确认付款，请勿重复支付，订单会自动更新。')}
                    </p>
                    <Button block size="lg" onClick={onClose}>{c('Ver mi pedido', 'See my order', '查看订单')}</Button>
                </div>
            ) : gone ? (
                <div className="space-y-5">
                    <p className="text-[15px] leading-[22px]">{c('Alguien se adelantó o el vendedor lo quitó. No se cobró nada.', 'Somebody was faster or the seller took it down. Nothing was charged.', '刚被别人买走，或卖家下架了。没有扣款。')}</p>
                    <Button block size="lg" onClick={onClose}>{t('modal.close')}</Button>
                </div>
            ) : error ? (
                <div className="space-y-4">
                    <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{c('No se pudo abrir el pago.', "Couldn't open the payment.", '无法打开付款。')} {explainError(error)}</p>
                    <Button block variant="secondary" loading={isFetching} onClick={() => refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>
                </div>
            ) : isLoading || !data?.clientSecret ? (
                <div className="h-40 animate-pulse rounded-3xl bg-gray-100" role="status" aria-label={t('common.loading')} />
            ) : (
                <>
                    <p className="mb-4 text-[15px] text-gray-600">{t('checkout.total')} <span className="font-bold text-gray-900">{total}</span></p>
                    <CardPayment orderId={order.id} clientSecret={data.clientSecret} onSuccess={() => setDone('paid')} onReturned={() => setDone('returned')} onPending={() => setDone('checking')} onCancel={onClose} />
                </>
            )}
        </Sheet>
    );
};
