import { MeetupProposal, pendingProposal } from './MeetupProposal';
import { useCopy } from '@/i18n/useCopy';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle, Navigation, Star } from 'lucide-react';
import { Order, User } from '@/types';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { queryKeys } from '@/lib/queryClient';
import { useLanguage, useLocale } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { AgentLine, Button, Chip, buttonClass } from '@/components/ui/primitives';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { nextStep } from '../orderActions';
import { orderStatusLabel, orderStatusTone } from '../orderStatusLabel';
import { MeetupArrangementModal } from './MeetupArrangementModal';
import { ShippingDetails } from './ShippingDetails';
import { RatingModal } from '@/features/users/components/RatingModal';
import { submitRating } from '@/services/ratingService';
import { sellerNetOfOrder } from '@/lib/pricing';
import { MapPreview } from '@/features/location/MapPreview';
import { PlaceName } from '@/features/location/PlaceName';
import { directionsUrl, hasCoords, mapSearchUrl } from '@/features/location/places';

interface OrderStatusCardProps {
    order: Order;
    currentUser: User;
    onStatusChange?: () => void;
    /** Called when the product snapshot is tapped. Defaults to navigating to `/product/:id`. */
    onOpenProduct?: () => void;
    /** Extra actions (cancel / ship / dispute / confirm) rendered in the card footer. */
    actions?: React.ReactNode;
    className?: string;
}

/** Statuses in which a meetup order is paid for but the meetup has not been arranged yet. */
const MEETUP_PENDING_STATUSES: Order['status'][] = ['paid', 'escrow_held'];
/** Statuses in which both parties can confirm completion. */
const CONFIRMABLE_STATUSES: Order['status'][] = ['paid', 'escrow_held', 'meetup_arranged', 'shipped', 'delivered'];
const CLOSED_STATUSES: Order['status'][] = ['completed', 'completed_pending_payout', 'cancelled', 'disputed', 'refunded'];

export const OrderStatusCard: React.FC<OrderStatusCardProps> = ({ order, currentUser, onStatusChange, onOpenProduct, actions, className = '' }) => {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { t } = useLanguage();
    const c = useCopy();
    const locale = useLocale();
    const { formatCurrency } = useRegion();
    const isBuyer = currentUser.id === order.buyer_id;
    const isMeetup = order.order_type === 'meetup';
    const [isLoading, setIsLoading] = useState(false);
    const [isArmed, setIsArmed] = useState(false);
    const [isMeetupModalOpen, setIsMeetupModalOpen] = useState(false);
    const [isRatingOpen, setIsRatingOpen] = useState(false);
    const [rated, setRated] = useState(false);
    const counterpartyId = isBuyer ? order.seller_id : order.buyer_id;
    const counterparty = ((isBuyer ? order.seller : order.buyer) ?? { id: counterpartyId, name: isBuyer ? t('detail.seller') : t('orders.buyer'), avatar: '', email: '' }) as User;
    const submitReview = async (score: number, comment: string) => {
        try {
            await submitRating(currentUser.id, counterpartyId, score, comment);
        } catch (err) {
            notify.fromError(err, t('rating.submit_failed'));
            throw err;
        }
        setRated(true);
        notify.success(t('profile.rated_success'));
        queryClient.invalidateQueries({ queryKey: queryKeys.ratings(counterpartyId) });
    };

    const productData = order.product ?? null;

    const refresh = () => {
        queryClient.invalidateQueries({ queryKey: queryKeys.orders(currentUser.id) });
        onStatusChange?.();
    };

    const handleConfirm = async (e: React.MouseEvent) => {
        e.stopPropagation();
        // Two-tap confirmation for an irreversible action.
        if (!isArmed) {
            setIsArmed(true);
            notify.info(t('orders.confirm_irreversible_hint'));
            return;
        }
        setIsArmed(false);
        setIsLoading(true);
        try {
            await api.post(`/api/orders/${order.id}/confirm`, undefined, { auth: 'required' });
            notify.success(t('orders.confirm_success'));
            refresh();
        } catch (error) {
            notify.fromError(error, t('orders.confirm_failed'));
        } finally {
            setIsLoading(false);
        }
    };

    const handleOpenProduct = () => {
        if (onOpenProduct) { onOpenProduct(); return; }
        const productId = order.product_id || productData?.id;
        if (productId) navigate(`/product/${productId}`);
        else notify.error(t('orders.product_unavailable'));
    };

    const createdAt = (order as any).created_at ? new Date((order as any).created_at) : null;
    const total = Number(order.total_amount || 0);
    // The headline amount is what the buyer pays; on online orders the seller also sees what reaches them.
    const sellerNet = !isBuyer && order.payment_method === 'online' && !['cancelled', 'refunded', 'disputed'].includes(order.status) ? sellerNetOfOrder(order) : null;

    const when = (iso: string) => new Date(iso).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

    /** Place and time of the handover, with what can still be done about it. */
    const renderMeetupDetails = () => {
        const arranged = !!order.meetup_location;
        const canArrange = !order.buyer_confirmed_at && !order.seller_confirmed_at && !CLOSED_STATUSES.includes(order.status);
        const point = { lat: order.meetup_location_lat, lng: order.meetup_location_lng };
        // Directions to the pin when there is one; otherwise a map search for the written place.
        const mapsUrl = !arranged ? null : hasCoords(point) ? directionsUrl(point.lat, point.lng) : mapSearchUrl(order.meetup_location!);
        const waiting = pendingProposal(order);
        return (
            <div className="space-y-2.5">
                <MeetupProposal order={order} userId={currentUser.id} onChange={canArrange ? () => setIsMeetupModalOpen(true) : undefined} />
                {(arranged || !waiting) && <div className="rounded-3xl bg-gray-100 p-4">
                    <p className="text-[13px] font-medium text-gray-600">{t('orders.meetup_details')}</p>
                    {arranged ? (
                        <>
                            {order.meetup_time && <p className="mt-0.5 text-base font-bold first-letter:uppercase">{when(order.meetup_time)}</p>}
                            <p className="mt-0.5 break-words text-[15px] leading-[21px]"><PlaceName label={order.meetup_location!} /></p>
                        </>
                    ) : (
                        <p className="mt-0.5 text-[15px] leading-[21px]">{MEETUP_PENDING_STATUSES.includes(order.status) ? t('orders.meetup_arrange_hint') : t('orders.meetup_not_arranged')}</p>
                    )}
                    {arranged && canArrange && hasCoords(point) && <MapPreview lat={point.lat} lng={point.lng} heightClass="h-36" className="mt-3" />}
                    {canArrange && (
                        <div className="mt-3 flex flex-wrap gap-2">
                            {mapsUrl && (
                                <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm')}>
                                    <Navigation size={16} aria-hidden="true" />{t(hasCoords(point) ? 'location.navigate' : 'location.open_maps')}
                                </a>
                            )}
                            {!waiting && <Button size="sm" variant="secondary" onClick={() => setIsMeetupModalOpen(true)}>{arranged ? t('orders.meetup_update') : t('orders.meetup_arrange')}</Button>}
                        </div>
                    )}
                </div>}
                <MeetupArrangementModal isOpen={isMeetupModalOpen} onClose={() => setIsMeetupModalOpen(false)} order={order} onSuccess={refresh} />
            </div>
        );
    };

    /** Both sides confirm; the order closes when the second one does. */
    const renderConfirmation = () => {
        const mine = isBuyer ? order.buyer_confirmed_at : order.seller_confirmed_at;
        const other = isBuyer ? order.seller_confirmed_at : order.buyer_confirmed_at;
        const label = isArmed ? t('orders.confirm_receipt_again')
            : !isMeetup ? t('orders.confirm_receipt')
            : order.payment_method !== 'cash' ? (isBuyer ? c('Ya lo recibí', 'I have it', '我已收到') : c('Ya lo entregué', 'I handed it over', '我已交货'))
            : isBuyer ? c('Ya pagué y lo recibí', 'I paid and have it', '已付现并收货') : c('Ya cobré y lo entregué', 'I got paid and handed it over', '已收款并交货');
        return (
            <div>
                <p className="flex items-center gap-1.5 text-sm text-gray-600">
                    {other ? <CheckCircle size={16} className="flex-shrink-0 text-green-700" aria-hidden="true" /> : null}
                    {other
                        ? c(`${counterparty.name} ya confirmó.`, `${counterparty.name} has confirmed.`, `${counterparty.name} 已确认。`)
                        : mine ? c(`Tú ya confirmaste. Falta ${counterparty.name}.`, `You confirmed. Waiting for ${counterparty.name}.`, `你已确认，等待 ${counterparty.name}。`)
                        : isBuyer ? t('orders.confirm_hint_buyer') : t('orders.confirm_hint_seller')}
                </p>
                {!mine && <Button block className="mt-2.5" onClick={handleConfirm} loading={isLoading} variant={isArmed ? 'danger' : 'primary'}>{label}</Button>}
            </div>
        );
    };

    const renderContent = () => {
        if (isMeetup) {
            if (MEETUP_PENDING_STATUSES.includes(order.status) && order.meetup_location) return <>{renderMeetupDetails()}{renderConfirmation()}</>;
            if (MEETUP_PENDING_STATUSES.includes(order.status) || order.status === 'pending_payment') return renderMeetupDetails();
            if (order.status === 'meetup_arranged') return <>{renderMeetupDetails()}{renderConfirmation()}</>;
            if (CONFIRMABLE_STATUSES.includes(order.status)) return renderConfirmation();
            return order.meetup_location ? renderMeetupDetails() : null;
        }
        // Shipping orders: the buyer confirms receipt once shipped (single action in the footer);
        // the two-party block only appears when a confirmation already exists (legacy orders).
        const confirming = CONFIRMABLE_STATUSES.includes(order.status) && (order.buyer_confirmed_at || order.seller_confirmed_at);
        const over = ['cancelled', 'refunded'].includes(order.status);
        if (over && !confirming) return null;
        return <>{!over && <ShippingDetails order={order} isBuyer={isBuyer} />}{confirming && renderConfirmation()}</>;
    };

    const content = renderContent();
    // Meetups say their own next step further down; the rest gets one line here.
    const step = nextStep(order, currentUser.id);
    const prompt = step === 'pay' ? c('Falta tu pago.', 'Your payment is missing.', '还没付款。')
        : step === 'ship' ? c('Ya está pagado: toca enviarlo.', 'It is paid: time to ship it.', '买家已付款，该发货了。')
        : !isBuyer && order.payment_method === 'online' && order.status === 'pending_payment' ? c('Todavía no pagan. No lo entregues aún.', 'Not paid yet. Do not hand it over.', '买家还没付款，先不要交货。')
        : step === 'receive' ? c('Confirma en cuanto lo tengas.', 'Confirm as soon as you have it.', '收到后请确认。')
        : order.status === 'disputed' ? (order.payment_method === 'online' ? c('Lo estamos revisando. El pago queda guardado mientras tanto.', 'We are looking into it. The payment stays on hold meanwhile.', '我们正在核实，这期间钱款先冻结。') : c('Lo estamos revisando.', 'We are looking into it.', '我们正在核实。'))
        : null;
    const isDone = order.status === 'completed' || order.status === 'completed_pending_payout';
    const facts = [
        isMeetup ? t('orders.type_meetup') : t('orders.type_shipping'),
        order.payment_method === 'cash' ? t('orders.pay_cash') : t('orders.pay_online'),
        createdAt && !Number.isNaN(createdAt.getTime()) ? createdAt.toLocaleDateString(locale, { day: 'numeric', month: 'short' }) : '',
    ].filter(Boolean).join(' · ');

    return (
        <article className={`rounded-[28px] border border-gray-200 p-4 ${className}`}>
            <button type="button" onClick={handleOpenProduct} className="flex w-full items-start gap-3.5 rounded-2xl text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                <img src={productData?.images?.[0] ? getOptimizedImageUrl(productData.images[0], 'thumbnail') : undefined} alt="" className="h-[76px] w-[76px] flex-shrink-0 rounded-2xl bg-gray-100 object-cover" />
                <span className="min-w-0 flex-1">
                    <Chip tone={orderStatusTone(order.status)}>{orderStatusLabel(order.status, t, { paymentMethod: order.payment_method })}</Chip>
                    <span className="mt-1.5 line-clamp-2 break-words text-[15px] font-semibold leading-5">{productData?.title || t('orders.product_info_unavailable')}</span>
                    <span className="mt-0.5 block text-lg font-bold">{formatCurrency(total, order.currency || 'MXN')}</span>
                </span>
            </button>
            <p className="mt-2.5 text-[13px] text-gray-500">{facts} · #{order.id.slice(0, 8)}</p>
            {sellerNet && (
                <p className="mt-1 text-sm">
                    <span className="font-semibold">{t('orders.seller_net').replace('{0}', formatCurrency(sellerNet.net, order.currency || 'MXN'))}</span>
                    {sellerNet.sellerFee > 0 && <span className="text-gray-600"> · {t('orders.seller_fee_note').replace('{0}', formatCurrency(sellerNet.sellerFee, order.currency || 'MXN'))}</span>}
                </p>
            )}
            {prompt && <AgentLine className="mt-3">{prompt}</AgentLine>}

            {content && <div className="mt-3.5 space-y-3.5">{content}</div>}
            {isDone && (
                <div className="mt-3 flex items-center justify-between gap-3 border-t border-gray-200 pt-3">
                    <p className="text-sm font-medium text-green-800">{t('orders.completed_message')}</p>
                    {!rated && <Button size="sm" variant="secondary" icon={<Star size={15} />} onClick={() => setIsRatingOpen(true)}>{c('Calificar', 'Rate', '评价')}</Button>}
                    <RatingModal isOpen={isRatingOpen} onClose={() => setIsRatingOpen(false)} targetUser={counterparty} onSubmit={submitReview} />
                </div>
            )}
            {actions && <div className="mt-3.5 flex flex-wrap items-center gap-2">{actions}</div>}
        </article>
    );
};
