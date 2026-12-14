import { useCopy } from '@/i18n/useCopy';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { getStripePromise, STRIPE_APPEARANCE } from '@/lib/stripe';
import { PaymentElement, Elements, useStripe, useElements } from '@stripe/react-stripe-js';
import { X, Lock, MapPin, Truck, ArrowLeft, CheckCircle, Banknote } from 'lucide-react';
import { Product, User } from '@/types';
import { api, ApiError } from '@/lib/api/client';
import { supabase } from '@/services/supabase';
import { createOrGetConversation } from '@/services/chatService';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { AddressList } from './AddressList';
import { previewOrderAmounts } from '@/lib/pricing';
import { Sheet } from '@/components/ui/Sheet';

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
type Step = 'type-selection' | 'details' | 'payment' | 'success' | 'verifying';

const CheckoutForm: React.FC<{
    product: Product;
    orderId: string;
    clientSecret: string;
    onSuccess: () => void;
    onPending: () => void;
    onCancel: () => void;
}> = ({ orderId, onSuccess, onPending, onCancel }) => {
    const { t } = useLanguage();
    const stripe = useStripe();
    const elements = useElements();
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();

        if (!stripe || !elements || isProcessing) return;

        setIsProcessing(true);

        try {
            const { error, paymentIntent } = await stripe.confirmPayment({
                elements,
                confirmParams: {
                    return_url: `${window.location.origin}/orders?id=${orderId}`, // Ideally not used with redirect: if_required
                },
                redirect: 'if_required',
            });

            if (error) {
                setErrorMessage(error.message || t('pay.failed'));
                setIsProcessing(false);
            } else if (paymentIntent?.status === 'succeeded') {
                try {
                    await api.post(
                        '/api/stripe/confirm-payment',
                        { orderId, paymentIntentId: paymentIntent.id },
                        { auth: 'required' },
                    );
                    onSuccess();
                } catch {
                    onPending();
                }
            } else {
                onPending();
            }
        } catch {
            onPending();
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            <PaymentElement />
            {errorMessage && (
                <div className="text-red-500 text-sm bg-red-50 p-3 rounded-lg flex items-center gap-2">
                    <X size={14} /> {errorMessage}
                </div>
            )}
            <button
                disabled={!stripe || isProcessing}
                className="w-full min-h-[48px] bg-brand-600 hover:bg-brand-700 text-white font-bold py-3 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
            >
                {isProcessing ? (
                    <span className="animate-pulse">{t('pay.processing')}</span>
                ) : (
                    <>
                        <Lock size={18} />
                        {t('pay.now')}
                    </>
                )}
            </button>
            <button
                type="button"
                disabled={isProcessing}
                onClick={onCancel}
                className="w-full min-h-[44px] text-center text-gray-500 text-sm font-semibold hover:text-gray-700"
            >
                {t('chat.cancel')}
            </button>
        </form>
    );
};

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
    const { t } = useLanguage();
    const { formatCurrency } = useRegion();
    const [step, setStep] = useState<Step>('type-selection');
    const [orderType, setOrderType] = useState<OrderType>('meetup');
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
    const [shippingAddress, setShippingAddress] = useState<any>(null); // Changed to hold full address object
    const [isLoading, setIsLoading] = useState(false);
    const [clientSecret, setClientSecret] = useState<string | null>(null);
    const [createdOrder, setCreatedOrder] = useState<any>(null);
    const [conversationId, setConversationId] = useState<string | null>(null);
    // Price the seller accepted for this buyer in the chat (valid 7 days); the server applies the same rule.
    const [agreedPrice, setAgreedPrice] = useState<number | null>(initialAgreement);
    const unitPrice = agreedPrice ?? initialAgreement ?? product.price;

    useEffect(() => {
        if (step === 'success' || step === 'verifying') {
            client.invalidateQueries({ queryKey: queryKeys.orders(user.id) });
            client.invalidateQueries({ queryKey: queryKeys.conversations(user.id) });
        }
    }, [step, user.id, client]);

    // Reset state on open
    useEffect(() => {
        let cancelled = false;
        if (isOpen) {
            setStep('type-selection');
            setOrderType('meetup');
            setPaymentMethod('cash');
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
    }, [isOpen, product.id, user.id]);

    const handleCreateOrder = async () => {
        setIsLoading(true);
        try {
            const {
                data: { session },
            } = await supabase.auth.getSession();
            if (!session) throw new Error('Auth required');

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

            let data: { order: any; requiresPayment?: boolean; conversationId?: string | null };
            try {
                data = await api.post<{ order: any; requiresPayment?: boolean; conversationId?: string | null }>(
                    '/api/orders/create',
                    payload,
                    { auth: 'required' },
                );
            } catch (apiErr) {
                if (!(apiErr instanceof ApiError)) throw apiErr;
                if (apiErr.status === 409)
                    throw new Error(
                        c(
                            'El precio cambió. Vuelve a abrir el anuncio.',
                            'Price changed. Reopen the listing.',
                            '价格已变化，请重新打开商品核对。',
                        ),
                    );
                const err: any = apiErr.body ?? {};
                console.error('Order creation failed:', err);
                // Throw the detailed message from backend if available
                throw new Error(err.message || err.error || 'Failed to create order');
            }

            setCreatedOrder(data.order);

            // The server creates (or reuses) the buyer↔seller conversation and posts the
            // "order created" card itself; we only need the id to open the chat afterwards.
            if (data.conversationId) {
                setConversationId(data.conversationId);
            } else {
                try {
                    const conversation = await createOrGetConversation(
                        product.id,
                        session.user.id,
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
                    console.error(piErr);
                    setStep('verifying');
                    return;
                }
                setClientSecret(piData.clientSecret);
                setStep('payment');
            } else {
                // Cash order or no payment required
                setStep('success');
            }
        } catch (error: any) {
            console.error(error);
            toast.error(error.message);
        } finally {
            setIsLoading(false);
        }
    };

    const productCurrency = product.currency || 'MXN';

    const renderStepContent = () => {
        switch (step) {
            case 'type-selection': {
                // Filter options based on product.deliveryType
                const isPesoListing = productCurrency.toUpperCase() === 'MXN';
                // Outside pesos a meetup is the only way to close the deal, whatever the listing says.
                const showMeetup =
                    product.deliveryType === 'meetup' || product.deliveryType === 'both' || !isPesoListing;
                // Shipping is paid online, and online payment exists for peso listings only (server enforces it too).
                const showShipping =
                    (product.deliveryType === 'shipping' || product.deliveryType === 'both') && isPesoListing;

                return (
                    <div className="space-y-4">
                        <h3 id="checkout-modal-title" className="text-lg font-bold text-gray-800 mb-4">
                            {t('checkout.select_method')}
                        </h3>

                        {showMeetup && (
                            <button
                                onClick={() => {
                                    setOrderType('meetup');
                                    setPaymentMethod('cash');
                                    setStep('details');
                                }}
                                className="w-full flex items-center p-4 border-2 border-gray-100 rounded-xl hover:border-brand-500 hover:bg-brand-50 transition-all group text-left"
                            >
                                <div className="bg-gray-100 p-3 rounded-full group-hover:bg-brand-200 transition-colors mr-4">
                                    <MapPin className="text-gray-600 group-hover:text-brand-700" size={24} />
                                </div>
                                <div>
                                    <div className="font-bold text-gray-800">{t('checkout.meetup_title')}</div>
                                    <div className="text-sm text-gray-500">
                                        {isPesoListing
                                            ? c('En efectivo o en línea', 'Cash or online', '现金或线上支付')
                                            : t('checkout.meetup_desc')}
                                    </div>
                                </div>
                            </button>
                        )}

                        {showShipping && (
                            <button
                                onClick={() => {
                                    setOrderType('shipping');
                                    setPaymentMethod('online');
                                    setStep('details');
                                }}
                                className="w-full flex items-center p-4 border-2 border-gray-100 rounded-xl hover:border-brand-500 hover:bg-brand-50 transition-all group text-left"
                            >
                                <div className="bg-gray-100 p-3 rounded-full group-hover:bg-brand-200 transition-colors mr-4">
                                    <Truck className="text-gray-600 group-hover:text-brand-700" size={24} />
                                </div>
                                <div>
                                    <div className="font-bold text-gray-800">{t('checkout.shipping_title')}</div>
                                    <div className="text-sm text-gray-500">{t('checkout.shipping_desc')}</div>
                                </div>
                            </button>
                        )}

                        {!showMeetup && !showShipping && (
                            <div className="text-red-500 text-center">{t('checkout.no_methods')}</div>
                        )}
                    </div>
                );
            }

            case 'details': {
                // Shipping orders are always paid online (same rule as handleCreateOrder)
                const { shippingFee, platformFee, total } = previewOrderAmounts(
                    unitPrice,
                    orderType,
                    orderType === 'shipping' ? 'online' : paymentMethod,
                );

                const isButtonDisabled = isLoading || (orderType === 'shipping' && !shippingAddress?.id);

                return (
                    <div className="space-y-6">
                        <div className="flex items-center gap-2 mb-2">
                            <button
                                disabled={isLoading}
                                onClick={() => setStep('type-selection')}
                                className="p-1 hover:bg-gray-100 rounded-full"
                            >
                                <ArrowLeft size={20} />
                            </button>
                            <h3 id="checkout-modal-title" className="text-lg font-bold">
                                {t('checkout.review')}
                            </h3>
                        </div>

                        {/* Order Type Badge */}
                        <div className="flex items-center gap-2 text-sm bg-gray-50 p-2 rounded-lg w-fit">
                            {orderType === 'meetup' ? <MapPin size={16} /> : <Truck size={16} />}
                            <span className="font-medium">
                                {orderType === 'meetup'
                                    ? t('checkout.meetup_title')
                                    : t('checkout.shipping_title')}
                            </span>
                        </div>

                        {orderType === 'meetup' && (
                            <div className="flex gap-2">
                                {(['cash', 'online'] as const)
                                    .filter((m) => m === 'cash' || productCurrency === 'MXN')
                                    .map((m) => (
                                        <button
                                            disabled={isLoading}
                                            key={m}
                                            aria-pressed={paymentMethod === m}
                                            onClick={() => setPaymentMethod(m)}
                                            className={
                                                'flex-1 min-h-12 text-sm font-semibold rounded-xl border ' +
                                                (paymentMethod === m
                                                    ? 'bg-brand-50 border-brand-600 text-brand-800'
                                                    : 'border-gray-200')
                                            }
                                        >
                                            {m === 'cash' ? (
                                                <>
                                                    <Banknote className="inline mr-1" size={16} />
                                                    {t('checkout.payment_cash')}
                                                </>
                                            ) : (
                                                c('En línea', 'Online', '线上支付')
                                            )}
                                        </button>
                                    ))}
                            </div>
                        )}

                        {/* Shipping Address Selection */}
                        {orderType === 'shipping' && (
                            <div className="space-y-3">
                                <label className="block text-sm font-medium text-gray-700">
                                    {t('checkout.address')}
                                </label>
                                <div className="border border-gray-100 rounded-xl p-2 bg-gray-50/50">
                                    <AddressList
                                        selectable
                                        selectedId={shippingAddress?.id}
                                        onSelect={(addr: any) => setShippingAddress(addr)}
                                    />
                                </div>
                                {!shippingAddress?.id && (
                                    <p className="text-xs text-red-500 font-bold bg-red-50 p-2 rounded">
                                        {t('checkout.address_required')}
                                    </p>
                                )}
                            </div>
                        )}

                        {/* Summary */}
                        <div className="bg-gray-50 p-4 rounded-xl space-y-2">
                            <div className="flex justify-between text-sm">
                                <span className="text-gray-600">{t('checkout.product')}</span>
                                <span>
                                    {agreedPrice !== null && agreedPrice !== product.price && (
                                        <span className="text-gray-400 line-through mr-2">
                                            {formatCurrency(product.price, productCurrency)}
                                        </span>
                                    )}
                                    {formatCurrency(unitPrice, productCurrency)}
                                </span>
                            </div>
                            {agreedPrice !== null && agreedPrice !== product.price && (
                                <p className="text-xs text-green-700">{t('checkout.agreed_price_hint')}</p>
                            )}
                            {shippingFee > 0 && (
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-600">{t('checkout.shipping_fee')}</span>
                                    <span>{formatCurrency(shippingFee, productCurrency)}</span>
                                </div>
                            )}
                            {platformFee > 0 && (
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-600">{t('checkout.platform_fee')}</span>
                                    <span>{formatCurrency(platformFee, productCurrency)}</span>
                                </div>
                            )}
                            <div className="border-t pt-2 mt-2 flex justify-between font-bold text-lg">
                                <span>{t('checkout.total')}</span>
                                <span>{formatCurrency(total, productCurrency)}</span>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <button
                                onClick={handleCreateOrder}
                                disabled={isButtonDisabled}
                                className="w-full min-h-[48px] bg-brand-600 hover:bg-brand-700 text-white font-bold py-3 rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                            >
                                {isLoading ? (
                                    <span className="animate-spin">⌛</span>
                                ) : paymentMethod === 'online' ? (
                                    t('checkout.pay_now')
                                ) : (
                                    t('checkout.confirm')
                                )}
                            </button>
                            {orderType === 'shipping' && !shippingAddress?.id && (
                                <p className="text-center text-xs text-red-500">{t('checkout.address_hint')}</p>
                            )}
                        </div>
                    </div>
                );
            }

            case 'verifying':
                return (
                    <div role="status" className="py-8 space-y-4">
                        <h3 id="checkout-modal-title" className="text-xl font-bold">
                            {c('Revisa el estado del pago', 'Check payment status', '请核对付款状态')}
                        </h3>
                        <p>
                            {c(
                                'El pedido ya existe. No vuelvas a pagar hasta verificarlo.',
                                'Order created. Check its status before paying again.',
                                '订单已创建。确认结果前请勿再次付款。',
                            )}
                        </p>
                        <button
                            className="text-brand-700 font-bold"
                            onClick={() => navigate('/orders?id=' + createdOrder.id, { replace: true })}
                        >
                            {t('orders.title')} →
                        </button>
                    </div>
                );
            case 'payment':
                return (
                    <div className="space-y-4">
                        <div className="flex items-center gap-2 mb-4">
                            <button
                                onClick={() => setStep('verifying')}
                                className="p-1 hover:bg-gray-100 rounded-full"
                            >
                                <ArrowLeft size={20} />
                            </button>
                            <h3 id="checkout-modal-title" className="text-lg font-bold">
                                {t('checkout.secure_payment')}
                            </h3>
                        </div>
                        {clientSecret && createdOrder && (
                            <Elements
                                stripe={getStripePromise()}
                                options={{ clientSecret, appearance: STRIPE_APPEARANCE }}
                            >
                                <CheckoutForm
                                    product={product}
                                    orderId={createdOrder.id}
                                    clientSecret={clientSecret}
                                    onSuccess={() => setStep('success')}
                                    onPending={() => setStep('verifying')}
                                    onCancel={() => setStep('verifying')}
                                />
                            </Elements>
                        )}
                    </div>
                );

            case 'success':
                return (
                    <div className="text-center py-8 space-y-4">
                        <div className="w-20 h-20 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto">
                            <CheckCircle size={48} />
                        </div>
                        <h3 id="checkout-modal-title" className="text-2xl font-bold text-gray-800">
                            {t('checkout.success')}
                        </h3>
                        <p className="text-gray-600">
                            {orderType === 'meetup'
                                ? t('checkout.meetup_success')
                                : t('checkout.shipping_success')}
                        </p>
                        <div className="space-y-3 pt-2">
                            {/* 主按钮：跳转到与卖家的聊天 */}
                            <button
                                // Replace the `?checkout=1` entry so Back returns to the product, not to the sheet.
                                onClick={() =>
                                    returnToChat
                                        ? returnToChat()
                                        : navigate(conversationId ? `/chat/${conversationId}` : '/chat', {
                                              replace: true,
                                          })
                                }
                                className="w-full bg-brand-600 text-white px-8 py-3 rounded-xl font-bold shadow-lg shadow-brand-200 hover:bg-brand-700 transition-all"
                            >
                                {t('checkout.chat_seller')}
                            </button>
                            {/* 次按钮：查看订单列表 */}
                            <button
                                onClick={() => navigate('/orders?id=' + createdOrder.id, { replace: true })}
                                className="w-full bg-gray-100 text-gray-700 px-8 py-3 rounded-xl font-bold hover:bg-gray-200 transition-all"
                            >
                                {t('checkout.go_orders')}
                            </button>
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
            labelledBy="checkout-modal-title"
            bodyClassName="p-6"
        >
            <button
                type="button"
                onClick={onClose}
                disabled={isLoading}
                aria-label={t('modal.close')}
                className="absolute top-4 right-4 z-raised p-2 rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors disabled:opacity-40"
            >
                <X size={20} />
            </button>
            {renderStepContent()}
        </Sheet>
    );
};
