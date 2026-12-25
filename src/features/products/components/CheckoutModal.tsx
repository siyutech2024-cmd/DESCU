import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { Product, User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { about } from '@/lib/events';
import { api, ApiError } from '@/lib/api/client';
import { localTitle } from '@/lib/localTitle';
import { ONLINE_MIN_TOTAL_MXN, previewOrderAmounts } from '@/lib/pricing';
import { queryKeys } from '@/lib/queryClient';
import { notify } from '@/lib/toast';
import { createOrGetConversation, talkShipping } from '@/services/chatService';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { useShippingWords } from '@/features/chat/components/ShippingQuestion';
import { NoticeOffer } from '@/features/notifications/NoticeOffer';
import { CardPayment } from '@/features/orders/components/CardPayment';
import { isEnded } from '@/features/orders/orderActions';
import { useOrders } from '@/features/orders/useOrders';
import { useShippingPrices } from '@/features/orders/useShippingPrices';
import { Sheet } from '@/components/ui/Sheet';
import { Button, Segmented } from '@/components/ui/primitives';
import { distanceOf, isMeaningfulDistance } from '../distance';
import { getProduct } from '../productsApi';
import { AddressList } from './AddressList';

interface CheckoutModalProps {
    initialAgreement?: number | null;
    /** What was chosen before it opened ("buy with shipping"). */
    initialType?: OrderType;
    returnToChat?: () => void;
    isOpen: boolean;
    onClose: () => void;
    product: Product;
    user: User;
}
type OrderType = 'meetup' | 'shipping';
type PaymentMethod = 'online' | 'cash';
type Step = 'details' | 'payment' | 'success' | 'verifying' | 'unpaid' | 'returned' | 'asked' | 'gone';
interface Placed { id: string; status: string; order_type: OrderType; payment_method: PaymentMethod; total_amount: number; currency: string }

/** Farther than this nobody goes to see a used thing: shipping comes first. */
const FAR_KM = 50;
const OFFER_DAYS = 7;

/** Buying: how to get it, how to pay, and what happens to the money, on one page. */
export const CheckoutModal: React.FC<CheckoutModalProps> = props => (props.isOpen ? <Checkout {...props} /> : null);

const Checkout: React.FC<CheckoutModalProps> = ({ onClose, product, user, returnToChat, initialAgreement = null, initialType }) => {
    const c = useCopy();
    const client = useQueryClient();
    const navigate = useNavigate();
    const { t, language } = useLanguage();
    const { formatCurrency } = useRegion();
    const prices = useShippingPrices();
    const { orders } = useOrders();
    const words = useShippingWords();

    // What the listing says now, once the server has said that it changed.
    const [now, setNow] = useState<{ price: number; delivery: Product['deliveryType']; parcel: Product['parcel'] } | null>(null);
    const price = now?.price ?? product.price, delivery = now?.delivery ?? product.deliveryType, parcel = now ? now.parcel : product.parcel;
    const currency = product.currency || 'MXN', pesos = currency.toUpperCase() === 'MXN';
    // Shipping is paid online, and both exist for peso listings only: outside pesos the deal is in person, whatever the listing says.
    const canMeet = delivery !== 'shipping' || !pesos, canShip = delivery !== 'meetup' && pesos;
    const km = isMeaningfulDistance(product.distance) ? product.distance : null;
    const far = km !== null && km > FAR_KM;

    const [step, setStep] = useState<Step>('details');
    const [chosen, setChosen] = useState<OrderType | null>(initialType ?? null);
    const [cash, setCash] = useState(true);
    /** In person only and far away: the first question is whether it can be shipped. */
    const [goes, setGoes] = useState(false);
    const [address, setAddress] = useState<{ id?: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [asking, setAsking] = useState(false);
    const [clientSecret, setClientSecret] = useState<string | null>(null);
    const [placed, setPlaced] = useState<Placed | null>(null);
    const [chatId, setChatId] = useState<string | null>(null);
    // Price the seller accepted for this buyer in the chat (valid 7 days); the server applies the same rule.
    const [agreed, setAgreed] = useState<number | null>(initialAgreement);
    const unit = Number(agreed ?? price);

    const type: OrderType | null = chosen && (chosen === 'shipping' ? canShip : canMeet) ? chosen
        : canShip && !canMeet ? 'shipping' : canMeet && !canShip ? 'meetup'
        : km === null ? null : far ? 'shipping' : 'meetup';
    const online = previewOrderAmounts(unit, 'meetup', 'online');
    // A card cannot be charged for less than ten pesos.
    const cardInPerson = pesos && online.total >= ONLINE_MIN_TOTAL_MXN;
    const payment: PaymentMethod = type === 'shipping' ? 'online' : cash || !cardInPerson ? 'cash' : 'online';
    const amounts = useMemo(() => previewOrderAmounts(unit, type ?? 'meetup', payment, parcel), [unit, type, payment, parcel, prices]); // eslint-disable-line react-hooks/exhaustive-deps
    const shipped = previewOrderAmounts(unit, 'shipping', 'online', parcel);

    const seller = product.seller.name?.split(' ')[0] || c('el vendedor', 'the seller', '卖家');
    const money = (n: number) => formatCurrency(n, currency);
    const place = product.location_display_name || [product.town || product.district, product.city].filter(Boolean).join(', ');
    const away = distanceOf(product).replace(/^≈ /, '');
    const where = place && away ? c(`Está en ${place}, a ${away} de ti`, `It is in ${place}, ${away} from you`, `在 ${place}，离你 ${away}`) : place ? c(`Está en ${place}`, `It is in ${place}`, `在 ${place}`) : away ? c(`Está a ${away} de ti`, `It is ${away} from you`, `离你 ${away}`) : '';
    // One deal for each person and thing: what is agreed or paid goes on where it was.
    const running = placed ? null : orders.find(o => o.product_id === product.id && o.buyer_id === user.id && o.status !== 'pending_payment' && !isEnded(o)) ?? null;

    useEffect(() => {
        let alive = true;
        api.get<{ negotiations?: { buyer_id: string; status: string; offered_price: number; responded_at: string | null }[] }>(`/api/negotiations/product/${product.id}`, { auth: 'required' })
            .then(({ negotiations }) => {
                const since = Date.now() - OFFER_DAYS * 86_400_000;
                const deal = (negotiations ?? [])
                    .filter(n => n.buyer_id === user.id && n.status === 'accepted' && n.responded_at && Date.parse(n.responded_at) >= since)
                    .sort((a, b) => Date.parse(b.responded_at!) - Date.parse(a.responded_at!))[0];
                if (alive) setAgreed(deal && Number(deal.offered_price) > 0 ? Number(deal.offered_price) : null);
            })
            .catch(() => undefined);
        return () => { alive = false; };
    }, [product.id, user.id]);

    const told = () => {
        client.invalidateQueries({ queryKey: queryKeys.orders(user.id) });
        client.invalidateQueries({ queryKey: queryKeys.conversations(user.id) });
    };
    const reach = (s: Step) => { setStep(s); told(); };

    /** The server refused because something about the listing changed: show it as it is now. */
    const lookAgain = async (): Promise<boolean> => {
        try {
            await client.invalidateQueries({ queryKey: ['shipping-prices'] });
            client.invalidateQueries({ queryKey: ['products', 'detail'] });
            const row = await getProduct(product.id, language);
            if (row.status !== 'active') { setStep('gone'); return true; }
            setNow({ price: Number(row.price), delivery: row.delivery_type as Product['deliveryType'], parcel: row.parcel ?? null });
            return true;
        } catch (err) {
            if (err instanceof ApiError && err.status === 404) { setStep('gone'); return true; }
            return false;
        }
    };

    const openPayment = async (order: Placed) => {
        const answer = await api.post<{ clientSecret?: string; alreadyPaid?: boolean; processing?: boolean }>('/api/stripe/create-payment-intent', { orderId: order.id }, { auth: 'required' });
        if (answer.alreadyPaid) reach('success');
        else if (answer.processing || !answer.clientSecret) reach('verifying');
        else { setClientSecret(answer.clientSecret); setStep('payment'); told(); }
    };

    const placeOrder = async () => {
        if (!type) return;
        setBusy(true);
        try {
            const data = await api.post<{ order: Placed; requiresPayment?: boolean; conversationId?: string | null; existing?: boolean }>('/api/orders/create', {
                productId: product.id, orderType: type, paymentMethod: payment, expectedTotal: amounts.total, expectedCurrency: currency,
                ...(type === 'shipping' ? { shippingAddress: address } : {}),
            }, { auth: 'required' });
            setPlaced(data.order);
            setChatId(data.conversationId ?? null);
            if (!data.requiresPayment) { reach('success'); return; }
            try {
                await openPayment(data.order);
            } catch (error) {
                // No payment exists yet, so nothing can have been charged.
                if (error instanceof ApiError && error.status === 409) reach('gone');
                else { notify.fromError(error, c('No se pudo abrir el pago', "Couldn't open the payment", '无法打开付款')); reach('unpaid'); }
            }
        } catch (error) {
            const changed = error instanceof ApiError && (error.status === 409 || /not available|Delivery option|Product not found/.test(error.message)) && await lookAgain();
            if (changed) { if (error instanceof ApiError && /^Price changed/.test(error.message)) notify.info(c('El precio cambió. Revisa el total.', 'The price changed. Check the total.', '价格变了，请核对合计。')); }
            else notify.fromError(error, c('No se pudo hacer el pedido', "Couldn't place the order", '下单失败'));
        } finally {
            setBusy(false);
        }
    };

    /** The listing is in person only: one tap asks the seller, and a yes makes it possible to pay online. */
    const askToShip = async () => {
        setAsking(true);
        try {
            const chat = await createOrGetConversation(product.id, user.id, product.seller.id), id: string = chat.id || chat.conversation?.id;
            setChatId(id);
            const { answer } = await talkShipping(id, 'ask', words.ask);
            told();
            if (answer === 'no') { notify.info(c(`${seller} ya dijo que solo lo entrega en persona.`, `${seller} already said that it is in person only.`, `${seller} 说过只能当面交易。`)); setGoes(true); }
            else setStep('asked');
        } catch (error) {
            if (error instanceof ApiError && error.status === 409) await lookAgain();
            else notify.fromError(error, t('chat.send_failed'));
        } finally {
            setAsking(false);
        }
    };

    const toChat = () => (returnToChat ? returnToChat() : navigate(chatId ? `/chat/${chatId}` : '/chat', { replace: true }));
    const toOrder = (id: string) => navigate('/orders?id=' + id, { replace: true });
    const needsAddress = type === 'shipping' && !address?.id;
    const firstAsks = !canShip && canMeet && pesos && far && !goes;

    const option = (value: OrderType, title: string, total: string, text: string, extra?: string) => (
        <button
            type="button" role="radio" aria-checked={type === value} onClick={() => setChosen(value)}
            className={`flex w-full items-start gap-3 rounded-[22px] border-2 p-4 text-left transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${type === value ? 'border-gray-900' : 'border-gray-200 hover:border-gray-400'}`}
        >
            <span aria-hidden="true" className={`mt-px h-[22px] w-[22px] flex-shrink-0 rounded-full bg-white ${type === value ? 'border-[7px] border-gray-900' : 'border-2 border-gray-400'}`} />
            <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-[17px] font-bold leading-6"><span>{title}</span><span>{total}</span></span>
                <span className="mt-1 block text-sm leading-5 text-gray-600">{text}</span>
                {extra && <span className="mt-1 block text-sm font-semibold leading-5 text-brand-800">{extra}</span>}
            </span>
        </button>
    );
    const row = (label: string, value: string, strong = false) => (
        <div className={`flex items-baseline justify-between gap-4 ${strong ? 'text-[17px] font-bold' : 'text-[15px]'}`}>
            <dt className={strong ? '' : 'text-gray-600'}>{label}</dt><dd>{value}</dd>
        </div>
    );
    const thing = (
        <div className="flex items-center gap-3.5">
            <img src={product.images[0] ? getOptimizedImageUrl(product.images[0], 'thumbnail') : undefined} alt="" className="h-[60px] w-[60px] flex-shrink-0 rounded-2xl bg-gray-100 object-cover" />
            <span className="min-w-0">
                <span className="line-clamp-2 text-[15px] font-semibold leading-5">{localTitle(product, language)}</span>
                <span className="block text-lg font-bold">{money(unit)}{agreed !== null && agreed !== price && <span className="ml-2 text-[13px] font-medium text-gray-600">{c('precio acordado', 'agreed price', '谈好的价格')}</span>}</span>
            </span>
        </div>
    );
    const say = (...lines: string[]) => <p className="text-[15px] leading-[22px] text-gray-700">{lines.filter(Boolean).join(' ')}</p>;
    const seeOrder = (id: string, primary = false) => <Button block size="lg" variant={primary ? 'primary' : 'secondary'} onClick={() => toOrder(id)}>{c('Ver mi pedido', 'See my order', '查看订单')}</Button>;

    if (running && step === 'details') {
        return (
            <Sheet open onClose={onClose} variant="bottom" size="md" title={c('Ya tienes un pedido', 'You have an order already', '你已经下过单了')} closeLabel={t('modal.close')}>
                <div className="space-y-5 pb-2">{thing}{say(c('Sigue abierto. Ahí ves el siguiente paso, y desde ahí también puedes cancelarlo.', 'It is still open. There you see the next step, and you can cancel it too.', '那个订单还在进行，可以在里面看下一步，也可以取消。'))}{seeOrder(running.id, true)}</div>
            </Sheet>
        );
    }

    const title = { details: c('Comprar', 'Buy', '购买'), payment: t('checkout.secure_payment'), success: placed?.payment_method === 'online' ? c('Pago recibido', 'Payment received', '付款成功') : t('checkout.success'), verifying: c('Estamos confirmando tu pago', 'We are confirming your payment', '正在确认付款'), unpaid: c('Quedó sin pagar', 'Not paid yet', '还没付款'), returned: c('Te devolvemos tu dinero', 'You get your money back', '钱会退给你'), asked: c('Ya le preguntamos.', 'We asked.', '已经替你问了。'), gone: c('Ya no está a la venta', 'It is no longer for sale', '这件已经不卖了') }[step];

    const content = () => {
        switch (step) {
            case 'details': return firstAsks ? (
                <div className="space-y-4 pb-2">
                    {thing}
                    <h3 className="text-[23px] font-semibold leading-8 tracking-[-0.015em]">{c('Solo se entrega en persona.', 'In person only.', '这件只能当面交易。')}</h3>
                    {say(`${where}.`, c('Si te queda lejos, pregúntale primero si te lo envía.', 'If that is too far, ask first whether they ship it.', '太远的话，可以先问他能不能寄。'))}
                    <div className="space-y-2.5 pt-2">
                        <Button block size="lg" loading={asking} onClick={askToShip}>{c('Preguntar si lo envía', 'Ask if they ship it', '问卖家能不能寄')}</Button>
                        <Button block size="lg" variant="secondary" disabled={asking} onClick={() => setGoes(true)}>{c('Puedo ir por él', 'I can pick it up', '我可以过去拿')}</Button>
                    </div>
                </div>
            ) : (
                <div className="space-y-5">
                    {thing}
                    <div>
                        <h3 className="mb-3 text-[23px] font-semibold leading-8 tracking-[-0.015em]">{c('¿Cómo lo quieres?', 'How do you want it?', '怎么拿到？')}</h3>
                        <div role="radiogroup" aria-label={c('Entrega', 'Delivery', '交货方式')} className="space-y-2.5">
                            {canShip && option('shipping', c('Envío a tu casa', 'Shipped to you', '快递到家'), money(shipped.total), c('Pagas en línea, con el envío incluido. Guardamos tu dinero hasta que confirmes que llegó.', 'You pay online, shipping included. We hold your money until you confirm it arrived.', '线上付款，含运费。平台先保管，你确认收货后卖家才拿到钱。'))}
                            {canMeet && option('meetup', c('En persona', 'In person', '当面交易'), money(unit), cardInPerson ? c('Pagas en efectivo al recibirlo, o en línea.', 'You pay in cash when you get it, or online.', '见面付现金，也可以线上付。') : c('Pagas en efectivo al recibirlo.', 'You pay in cash when you get it.', '见面付现金。'), where)}
                        </div>
                        {!canShip && pesos && <button type="button" disabled={asking} onClick={askToShip} className="mt-1 min-h-11 text-sm font-bold text-brand-700 disabled:opacity-50">{c('¿No puedes ir? Pregúntale si lo envía', "Can't go? Ask if they ship it", '去不了？问他能不能寄')}</button>}
                    </div>
                    {type === 'shipping' && <section><h3 className="mb-2.5 text-base font-bold">{c('¿A dónde lo enviamos?', 'Where should it go?', '寄到哪里？')}</h3><AddressList selectable selectedId={address?.id} onSelect={a => setAddress(a)} /></section>}
                    {type === 'meetup' && cardInPerson && (
                        <Segmented
                            label={c('Cómo pagas', 'How you pay', '怎么付')} value={cash ? 'cash' : 'card'} onChange={v => setCash(v === 'cash')}
                            options={[{ value: 'cash', label: c('Efectivo al recibir', 'Cash on receipt', '见面付现金') }, { value: 'card', label: c('En línea', 'Online', '线上付') }]}
                        />
                    )}
                    {type && (
                        <dl className="space-y-2 rounded-[20px] bg-gray-100 px-4 py-3.5">
                            {row(c('Artículo', 'Item', '商品'), money(unit))}
                            {type === 'shipping' && row(t('checkout.shipping_fee'), money(amounts.shippingFee))}
                            {amounts.platformFee > 0 && row(t('checkout.platform_fee'), money(amounts.platformFee))}
                            {row(t('checkout.total'), money(amounts.total), true)}
                        </dl>
                    )}
                </div>
            );
            case 'asked': return (
                <div className="space-y-5 pb-2">
                    {say(c(`Si ${seller} dice que sí, podrás pagarlo en línea y te llega a casa. Te avisamos en cuanto conteste.`, `If ${seller} says yes, you can pay online and get it at home. We tell you as soon as there is an answer.`, `${seller} 答应后，你就能线上付款、寄到家。他一回答就通知你。`))}
                    <NoticeOffer />
                    <div className="space-y-2.5">
                        <Button block size="lg" onClick={onClose}>{c('Listo', 'Done', '好的')}</Button>
                        <Button block size="lg" variant="secondary" onClick={toChat}>{c('Abrir el chat', 'Open the chat', '打开聊天')}</Button>
                    </div>
                </div>
            );
            case 'gone': return (
                <div className="space-y-5 pb-2">
                    {say(c('Alguien se adelantó o el vendedor lo quitó. No se cobró nada.', 'Somebody was faster or the seller took it down. Nothing was charged.', '刚被别人买走，或卖家下架了。没有扣款。'))}
                    <Button block size="lg" onClick={() => { onClose(); navigate('/', { replace: true }); }}>{c('Buscar otro', 'Look for another', '找别的')}</Button>
                </div>
            );
            case 'unpaid': return (
                <div role="status" className="space-y-5 pb-2">
                    {say(c('No se cobró nada. Puedes pagarlo en las próximas 24 horas; mientras no lo pagues, otra persona puede comprarlo.', 'Nothing was charged. You can pay within the next 24 hours; until you do, somebody else can buy it.', '没有扣款。24 小时内都可以付款；付款之前，别人也可以买走。'))}
                    <div className="space-y-2.5">
                        <Button block size="lg" loading={busy} onClick={async () => {
                            if (clientSecret) { setStep('payment'); return; }
                            setBusy(true);
                            try { await openPayment(placed!); } catch (error) { if (error instanceof ApiError && error.status === 409) reach('gone'); else notify.fromError(error, c('No se pudo abrir el pago', "Couldn't open the payment", '无法打开付款')); }
                            setBusy(false);
                        }}>{c('Pagar ahora', 'Pay now', '现在付款')}</Button>
                        {placed && seeOrder(placed.id)}
                    </div>
                </div>
            );
            case 'verifying': return (
                <div role="status" className="space-y-5 pb-2">
                    {say(c('No vuelvas a pagar: el pedido se actualiza solo en unos minutos.', "Don't pay again: the order updates by itself in a few minutes.", '请勿重复付款，订单几分钟内会自动更新。'))}
                    {placed && seeOrder(placed.id, true)}
                </div>
            );
            case 'returned': return (
                <div role="status" className="space-y-5 pb-2">
                    {say(c(`Otra persona lo pagó justo antes. Te devolvemos ${money(Number(placed?.total_amount) || amounts.total)} completos a tu tarjeta; el banco tarda de 5 a 10 días hábiles.`, `Somebody else paid for it just before you. You get all of ${money(Number(placed?.total_amount) || amounts.total)} back on your card; banks take 5 to 10 business days.`, `刚好被别人先付款了。${money(Number(placed?.total_amount) || amounts.total)} 会全额退回你的银行卡，一般要 5 到 10 个工作日。`))}
                    {placed && seeOrder(placed.id, true)}
                </div>
            );
            case 'payment': return clientSecret && placed ? (
                <>
                    <p className="mb-4 text-[15px] text-gray-600">{t('checkout.total')} <span className="font-bold text-gray-900">{money(Number(placed.total_amount) || amounts.total)}</span></p>
                    <CardPayment
                        orderId={placed.id}
                        clientSecret={clientSecret}
                        onSuccess={() => { about('order', 'usado', product.id, { value: product.price }); reach('success'); }}
                        onReturned={() => reach('returned')}
                        onPending={() => reach('verifying')}
                        onCancel={() => reach('unpaid')}
                    />
                </>
            ) : null;
            case 'success': return (
                <div className="space-y-5 pb-2">
                    {say(placed?.order_type === 'shipping'
                        ? c(`${seller} tiene 5 días para enviarlo; si no, te devolvemos todo. Te avisamos cuando salga.`, `${seller} has 5 days to ship it, or you get everything back. We tell you when it leaves.`, `${seller} 要在 5 天内寄出，否则全额退款。寄出时会通知你。`)
                        : placed?.payment_method === 'online' ? c(`Guardamos tu dinero hasta que confirmes que lo tienes. Acuerda con ${seller} lugar y hora.`, `We hold your money until you confirm you have it. Agree with ${seller} on a place and time.`, `你确认拿到后，${seller} 才收到钱。现在去约时间地点。`)
                        : c(`Hoy no pagas nada. Acuerda con ${seller} lugar y hora, y paga cuando lo tengas.`, `You pay nothing today. Agree with ${seller} on a place and time, and pay when you have it.`, `今天不用付款。和 ${seller} 约时间地点，拿到货再付。`))}
                    <NoticeOffer />
                    <div className="space-y-2.5">
                        {/* Replaces the `?checkout=1` entry, so Back returns to the listing and not to this sheet. */}
                        {placed?.order_type === 'shipping'
                            ? <>{seeOrder(placed.id, true)}{chatId && <Button block size="lg" variant="secondary" onClick={toChat}>{c(`Escribir a ${seller}`, `Write to ${seller}`, `联系 ${seller}`)}</Button>}</>
                            : <><Button block size="lg" onClick={toChat}>{c(`Escribir a ${seller}`, `Write to ${seller}`, `联系 ${seller}`)}</Button>{placed && seeOrder(placed.id)}</>}
                    </div>
                </div>
            );
        }
    };

    return (
        <Sheet
            open onClose={onClose} variant="bottom" size="md" dismissible={!busy && !asking} title={title} closeLabel={t('modal.close')}
            footer={step === 'details' && !firstAsks ? (
                <>
                    <Button block size="lg" onClick={placeOrder} loading={busy} disabled={!type || needsAddress}>
                        {!type ? c('Elige cómo lo quieres', 'Choose how you want it', '先选怎么拿到') : payment === 'online' ? c(`Pagar ${money(amounts.total)}`, `Pay ${money(amounts.total)}`, `付款 ${money(amounts.total)}`) : c('Pedirlo y acordar la cita', 'Order it and set a meetup', '下单，去约时间')}
                    </Button>
                    {type && <p className="mt-2 text-center text-[13px] leading-[18px] text-gray-600">{needsAddress ? c('Falta tu dirección.', 'Your address is missing.', '请先填地址。') : payment === 'cash' ? c('Hoy no se cobra nada.', 'Nothing is charged today.', '今天不扣款，拿到货再付。') : c('Sigue tu tarjeta. Si no lo recibes, te devolvemos todo.', 'Your card comes next. If you do not get it, you get everything back.', '下一步填银行卡。没收到货，全额退款。')}</p>}
                </>
            ) : undefined}
        >
            {content()}
        </Sheet>
    );
};
