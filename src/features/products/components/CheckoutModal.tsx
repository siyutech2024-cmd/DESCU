import { localTitle } from '@/lib/localTitle';
import { about } from '@/lib/events';
import { useCopy } from '@/i18n/useCopy';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { notify } from '@/lib/toast';
import { CardPayment } from '@/features/orders/components/CardPayment';
import { Product, User } from '@/types';
import { api } from '@/lib/api/client';
import { createOrGetConversation } from '@/services/chatService';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { AddressList } from './AddressList';
import { previewOrderAmounts } from '@/lib/pricing';
import { Sheet } from '@/components/ui/Sheet';
import { Choices, Sentence } from '@/components/ui/Sentence';
import { AgentLine, Button } from '@/components/ui/primitives';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';

interface CheckoutModalProps {
    initialAgreement?: number | null;
    returnToChat?: () => void;
    isOpen: boolean;
    onClose: () => void;
    product: Product;
    user: User;
}

type OrderType = 'meetup' | 'shipping';
type PaymentMethod = 'online' | 'cash';
type Step = 'details' | 'payment' | 'success' | 'verifying' | 'unpaid';

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
    isOpen,
    onClose,
    product,
    user,
    returnToChat,
    initialAgreement = null,
}) => {
    const c = useCopy();
    const client = useQueryClient();
    const navigate = useNavigate();
    const { t, language } = useLanguage();
    const { formatCurrency } = useRegion();
    const productCurrency = product.currency || 'MXN';
    const isPesoListing = productCurrency.toUpperCase() === 'MXN';
    // Outside pesos a meetup is the only way to close the deal, whatever the listing says.
    const canMeet = product.deliveryType === 'meetup' || product.deliveryType === 'both' || !isPesoListing;
    // Shipping is paid online, and online payment exists for peso listings only (server enforces it too).
    const canShip = (product.deliveryType === 'shipping' || product.deliveryType === 'both') && isPesoListing;
    const firstType: OrderType = canMeet ? 'meetup' : 'shipping';
    const [step, setStep] = useState<Step>('details');
    const [orderType, setOrderType] = useState<OrderType>(firstType);
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(firstType === 'shipping' ? 'online' : 'cash');
    const [shippingAddress, setShippingAddress] = useState<any>(null); // Changed to hold full address object
    const [isLoading, setIsLoading] = useState(false);
    const [clientSecret, setClientSecret] = useState<string | null>(null);
    const [createdOrder, setCreatedOrder] = useState<any>(null);
    const [conversationId, setConversationId] = useState<string | null>(null);
    // Price the seller accepted for this buyer in the chat (valid 7 days); the server applies the same rule.
    const [agreedPrice, setAgreedPrice] = useState<number | null>(initialAgreement);
    const unitPrice = agreedPrice ?? initialAgreement ?? product.price;

    useEffect(() => {
        if (step === 'success' || step === 'verifying' || step === 'unpaid') {
            client.invalidateQueries({ queryKey: queryKeys.orders(user.id) });
            client.invalidateQueries({ queryKey: queryKeys.conversations(user.id) });
        }
    }, [step, user.id, client]);

    // Reset state on open
    useEffect(() => {
        let cancelled = false;
        if (isOpen) {
            setStep('details');
            setOrderType(firstType);
            setPaymentMethod(firstType === 'shipping' ? 'online' : 'cash');
            setClientSecret(null);
            setCreatedOrder(null);
            setConversationId(null);
            setIsLoading(false);
            setAgreedPrice(null);
            api.get<{
                negotiations?: Array<{
                    buyer_id: string;
                    status: string;
                    offered_price: number;
                    responded_at: string | null;
                }>;
            }>(`/api/negotiations/product/${product.id}`, { auth: 'required' })
                .then((data) => {
                    const since = Date.now() - 7 * 24 * 60 * 60 * 1000;
                    const deal = (data.negotiations ?? [])
                        .filter(
                            (n) =>
                                n.buyer_id === user.id &&
                                n.status === 'accepted' &&
                                n.responded_at &&
                                new Date(n.responded_at).getTime() >= since,
                        )
                        .sort(
                            (a, b) => new Date(b.responded_at!).getTime() - new Date(a.responded_at!).getTime(),
                        )[0];
                    if (!cancelled && deal && Number(deal.offered_price) > 0)
                        setAgreedPrice(Number(deal.offered_price));
                })
                .catch(() => undefined);
        }
        return () => {
            cancelled = true;
        };
    }, [isOpen, product.id, user.id, firstType]);

    const handleCreateOrder = async () => {
        setIsLoading(true);
        try {
            const payload: any = {
                productId: product.id,
                expectedTotal: previewOrderAmounts(
                    Number(unitPrice),
                    orderType,
                    orderType === 'shipping' ? 'online' : paymentMethod,
                ).total,
                expectedCurrency: product.currency || 'MXN',
                orderType,
                paymentMethod: orderType === 'shipping' ? 'online' : paymentMethod,
            };

            if (orderType === 'shipping') {
                payload.shippingAddress = shippingAddress;
            }

            const data = await api.post<{ order: any; requiresPayment?: boolean; conversationId?: string | null }>('/api/orders/create', payload, { auth: 'required' });
            setCreatedOrder(data.order);

            // The server creates (or reuses) the buyer↔seller conversation and posts the
            // "order created" card itself; we only need the id to open the chat afterwards.
            if (data.conversationId) {
                setConversationId(data.conversationId);
            } else {
                try {
                    const conversation = await createOrGetConversation(
                        product.id,
                        user.id,
                        product.seller.id,
                    );
                    const convId = conversation.id || conversation.conversation?.id;
                    if (convId) setConversationId(convId);
                } catch (convErr) {
                    console.error('[Checkout] Failed to open conversation:', convErr);
                }
            }

            if (data.requiresPayment && payload.paymentMethod === 'online') {
                // Now create Payment Intent
                let piData: { clientSecret: string };
                try {
                    piData = await api.post<{ clientSecret: string }>(
                        '/api/stripe/create-payment-intent',
                        { orderId: data.order.id },
                        { auth: 'required' },
                    );
                } catch (piErr) {
                    // No payment exists yet, so nothing can have been charged: it can be paid from the order.
                    notify.fromError(piErr, c('No se pudo abrir el pago', "Couldn't open the payment", '无法打开付款'));
                    setStep('unpaid');
                    return;
                }
                setClientSecret(piData.clientSecret);
                setStep('payment');
            } else {
                // Cash order or no payment required
                setStep('success');
            }
        } catch (error) {
            console.error('[Checkout]', error);
            notify.fromError(error, c('No se pudo hacer el pedido', "Couldn't place the order", '下单失败'));
        } finally {
            setIsLoading(false);
        }
    };

    const money = (n: number) => formatCurrency(n, productCurrency);
    const seller = product.seller.name?.split(' ')[0] || c('el vendedor', 'the seller', '卖家');
    // Shipping orders are always paid online (same rule as handleCreateOrder).
    const payment: PaymentMethod = orderType === 'shipping' ? 'online' : paymentMethod;
    const { shippingFee, platformFee, total } = previewOrderAmounts(Number(unitPrice), orderType, payment);
    const needsAddress = orderType === 'shipping' && !shippingAddress?.id;
    const negotiated = agreedPrice !== null && agreedPrice !== product.price;

    const types: { value: OrderType; label: string }[] = [
        ...(canMeet ? [{ value: 'meetup' as const, label: c('en persona', 'in person', '当面交易') }] : []),
        ...(canShip ? [{ value: 'shipping' as const, label: c('por envío', 'shipped', '邮寄') }] : []),
    ];
    const payments: { value: PaymentMethod; label: string }[] = [
        ...(orderType === 'meetup' ? [{ value: 'cash' as const, label: c('en efectivo', 'in cash', '付现金') }] : []),
        ...(isPesoListing ? [{ value: 'online' as const, label: c('en línea', 'online', '线上支付') }] : []),
    ];
    const words = {
        how: {
            text: types.find(x => x.value === orderType)?.label ?? '',
            label: c('Entrega', 'Delivery', '交货方式'),
            panel: (close: () => void) => <Choices options={types} value={orderType} onPick={v => { setOrderType(v); if (v === 'shipping') setPaymentMethod('online'); close(); }} />,
        },
        pay: {
            text: payments.find(x => x.value === payment)?.label ?? '',
            label: c('Pago', 'Payment', '付款方式'),
            panel: (close: () => void) => (
                <Choices
                    options={payments}
                    value={payment}
                    onPick={v => { setPaymentMethod(v); close(); }}
                    note={orderType === 'shipping' ? c('Los envíos se pagan en línea.', 'Shipped orders are paid online.', '邮寄只支持线上支付。') : undefined}
                />
            ),
        },
    };
    const row = (label: string, value: string, strong = false) => (
        <div className={`flex items-baseline justify-between gap-4 ${strong ? 'border-t border-gray-300 pt-2.5 text-lg font-bold' : 'text-[15px]'}`}>
            <dt className={strong ? '' : 'text-gray-600'}>{label}</dt>
            <dd>{value}</dd>
        </div>
    );

    const title =
        step === 'details' ? c('Comprar', 'Buy', '购买')
        : step === 'payment' ? t('checkout.secure_payment')
        : step === 'success' ? t('checkout.success')
        : step === 'unpaid' ? c('Quedó sin pagar', 'Not paid yet', '还没付款')
        : c('Revisa el estado del pago', 'Check payment status', '请核对付款状态');

    const content = () => {
        switch (step) {
            case 'details':
                if (types.length === 0) return <p className="py-4 text-[15px]">{t('checkout.no_methods')}</p>;
                return (
                    <div className="space-y-5">
                        <div className="flex items-center gap-3.5">
                            <img src={product.images[0] ? getOptimizedImageUrl(product.images[0], 'thumbnail') : undefined} alt="" className="h-16 w-16 flex-shrink-0 rounded-2xl bg-gray-100 object-cover" />
                            <p className="line-clamp-2 min-w-0 text-[15px] font-semibold leading-5">{localTitle(product, language)}</p>
                        </div>
                        <Sentence
                            as="p"
                            size="md"
                            words={words}
                            render={w => (language === 'zh' ? <>{w('how')}，{w('pay')}。</> : language === 'en' ? <>I get it {w('how')} and pay {w('pay')}.</> : <>Lo recibo {w('how')} y pago {w('pay')}.</>)}
                        />
                        {orderType === 'shipping' && (
                            <section>
                                <h3 className="mb-2.5 text-base font-bold">{t('checkout.address')}</h3>
                                <AddressList selectable selectedId={shippingAddress?.id} onSelect={(addr: any) => setShippingAddress(addr)} />
                            </section>
                        )}
                        <dl className="space-y-2 rounded-3xl bg-gray-100 p-4">
                            {row(negotiated ? c('Precio acordado', 'Agreed price', '谈好的价格') : t('checkout.product'), money(Number(unitPrice)))}
                            {shippingFee > 0 && row(t('checkout.shipping_fee'), money(shippingFee))}
                            {platformFee > 0 && row(t('checkout.platform_fee'), money(platformFee))}
                            {row(t('checkout.total'), money(total), true)}
                        </dl>
                        <AgentLine>
                            {payment === 'cash'
                                ? c('Hoy no pagas nada. Acuerdan lugar y hora en el chat y pagas al recibirlo.', 'You pay nothing today. You agree on a time and place in the chat and pay when you get it.', '现在不用付款。在聊天里约好时间地点，拿到货再付。')
                                : c(`Guardamos tu pago. ${seller} lo recibe cuando confirmas que ya lo tienes.`, `We hold your payment. ${seller} gets it once you confirm you have the item.`, `款项由平台保管，你确认收货后才给 ${seller}。`)}
                        </AgentLine>
                    </div>
                );
            case 'unpaid':
            case 'verifying':
                return (
                    <div role="status" className="space-y-5 pb-2">
                        <p className="text-[15px] leading-[22px]">
                            {step === 'unpaid'
                                ? c('No se cobró nada. El artículo queda apartado 24 horas: puedes pagarlo o cancelarlo desde tu pedido.', 'Nothing was charged. The item is held for 24 hours: you can pay or cancel from your order.', '没有扣款。商品为你保留 24 小时，可以在订单里付款或取消。')
                                : c('El pedido ya existe. No vuelvas a pagar hasta verificarlo.', 'Order created. Check its status before paying again.', '订单已创建。确认结果前请勿再次付款。')}
                        </p>
                        <Button block size="lg" onClick={() => navigate('/orders?id=' + createdOrder.id, { replace: true })}>{c('Ver mi pedido', 'See my order', '查看订单')}</Button>
                    </div>
                );
            case 'payment':
                return clientSecret && createdOrder ? (
                    <>
                        <p className="mb-4 text-[15px] text-gray-600">{t('checkout.total')} <span className="font-bold text-gray-900">{money(Number(createdOrder.total_amount) || total)}</span></p>
                        <CardPayment
                            orderId={createdOrder.id}
                            clientSecret={clientSecret}
                            onSuccess={() => { about('order', 'usado', product.id, { value: product.price }); setStep('success'); }}
                            onPending={() => setStep('verifying')}
                            onCancel={() => setStep('unpaid')}
                        />
                    </>
                ) : null;
            case 'success':
                return (
                    <div className="space-y-5 pb-2">
                        <p className="text-[15px] leading-[22px]">{orderType === 'meetup' ? t('checkout.meetup_success') : t('checkout.shipping_success')}</p>
                        <div className="space-y-2.5">
                            <Button
                                block
                                size="lg"
                                // Replace the `?checkout=1` entry so Back returns to the product, not to the sheet.
                                onClick={() => (returnToChat ? returnToChat() : navigate(conversationId ? `/chat/${conversationId}` : '/chat', { replace: true }))}
                            >
                                {c(`Escribir a ${seller}`, `Message ${seller}`, `联系 ${seller}`)}
                            </Button>
                            <Button block size="lg" variant="secondary" onClick={() => navigate('/orders?id=' + createdOrder.id, { replace: true })}>{c('Ver mi pedido', 'See my order', '查看订单')}</Button>
                        </div>
                    </div>
                );
        }
    };

    return (
        <Sheet
            open={isOpen}
            onClose={onClose}
            variant="bottom"
            size="md"
            dismissible={!isLoading}
            title={title}
            closeLabel={t('modal.close')}
            footer={
                step === 'details' && types.length > 0 ? (
                    <>
                        {needsAddress && <p className="mb-2 text-center text-[13px] text-gray-600">{t('checkout.address_hint')}</p>}
                        <Button block size="lg" onClick={handleCreateOrder} loading={isLoading} disabled={needsAddress}>
                            {payment === 'online' ? c(`Pagar ${money(total)}`, `Pay ${money(total)}`, `支付 ${money(total)}`) : c('Confirmar pedido', 'Confirm order', '确认下单')}
                        </Button>
                    </>
                ) : undefined
            }
        >
            {content()}
        </Sheet>
    );
};
