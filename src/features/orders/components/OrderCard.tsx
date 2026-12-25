import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import type { Order, User } from '@/types';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { queryKeys } from '@/lib/queryClient';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage, useLocale } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { sellerNetOfOrder } from '@/lib/pricing';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { createOrGetConversation } from '@/services/chatService';
import { submitRating } from '@/services/ratingService';
import { PlaceName } from '@/features/location/PlaceName';
import { openInMapsUrl } from '@/features/location/places';
import { RatingModal } from '@/features/users/components/RatingModal';
import { Sheet } from '@/components/ui/Sheet';
import { Button, buttonClass } from '@/components/ui/primitives';
import { cancelWay } from '../../../../api/_lib/domain/orderStatus';
import { CLOSED_STATUSES } from '../orderActions';
import { orderNow, type OrderDeed } from '../orderWords';
import { trackingUrl } from '../tracking';
import { DisputeModal } from './DisputeModal';
import { MeetupArrangementModal } from './MeetupArrangementModal';
import { CancelSheet, DeedSheet, LateSheet, MissedSheet } from './OrderSheets';
import { PayOrderSheet } from './PayOrderSheet';
import { SellerPayoutCard } from './SellerPayoutCard';
import { ShipmentModal } from './ShipmentModal';
import { ShippingDetails } from './ShippingDetails';

/** One order: a question, what happens by itself if nobody answers, and the two likeliest answers. */
export const OrderCard: React.FC<{ order: Order; currentUser: User; noAccount?: boolean; /** Set inside the chat of the two, where writing only needs the card out of the way. */ onChat?: () => void; className?: string }> = ({ order, currentUser, noAccount = false, onChat, className = '' }) => {
    const navigate = useNavigate();
    const client = useQueryClient();
    const c = useCopy();
    const { t, language } = useLanguage();
    const locale = useLocale();
    const { formatCurrency } = useRegion();
    const [doing, setDoing] = useState<OrderDeed | null>(null);
    const [busy, setBusy] = useState(false);

    const buying = order.buyer_id === currentUser.id, online = order.payment_method === 'online', ships = order.order_type === 'shipping';
    const otherId = buying ? order.seller_id : order.buyer_id;
    const other = ((buying ? order.seller : order.buyer) ?? { id: otherId, name: '', avatar: '', email: '' }) as User;
    const name = other.name?.trim() || (buying ? c('el vendedor', 'the seller', '卖家') : c('el comprador', 'the buyer', '买家'));
    const money = (n: number, currency = order.currency) => formatCurrency(n, currency || 'MXN');
    const now = orderNow(order, currentUser.id, { c, language, locale, money, other: name, noAccount });
    const over = CLOSED_STATUSES.includes(order.status), finished = order.status === 'completed' || order.status === 'completed_pending_payout';
    const total = Number(order.total_amount) || 0, net = sellerNetOfOrder(order);
    const { data: rating } = useQuery({
        queryKey: ['ratings', 'can-rate', otherId, currentUser.id, 'mine'],
        queryFn: () => api.get<{ canRate: boolean; mine?: { score: number; comment: string | null } | null }>(`/api/ratings/${otherId}/can-rate`, { auth: 'required' }),
        enabled: finished, staleTime: 10 * 60_000,
    });

    const refresh = () => {
        client.invalidateQueries({ queryKey: queryKeys.orders(currentUser.id) });
        client.invalidateQueries({ queryKey: queryKeys.conversations(currentUser.id) });
    };
    /** Sends one answer to the server; whatever the server says, the card shows the order as it is afterwards. */
    const send = async (path: string, body: unknown, said: string | null, failed = t('toast.action_failed')) => {
        setBusy(true);
        try {
            await api.post(path, body, { auth: 'required' });
            if (said) notify.success(said);
            setDoing(null);
        } catch (error) {
            notify.fromError(error, failed);
        } finally {
            setBusy(false);
            refresh();
        }
    };
    const talk = async () => {
        setBusy(true);
        try {
            const chat = await createOrGetConversation(order.product_id, order.buyer_id, order.seller_id);
            navigate(`/chat/${chat.id ?? chat.conversation?.id}`);
        } catch (error) {
            notify.fromError(error, t('toast.chat_open_failed'));
        } finally {
            setBusy(false);
        }
    };
    const act = (deed: OrderDeed) => {
        if (deed === 'chat') { if (onChat) onChat(); else void talk(); }
        else if (deed === 'accept') void send(`/api/orders/${order.id}/arrange-meetup`, { acceptId: order.meetup_proposal!.id, location: order.meetup_proposal!.location }, c('Cita confirmada', 'Meetup confirmed', '约好了'), c('Revisa la propuesta', 'Check the suggestion', '请核对对方的提议'));
        else setDoing(deed);
    };
    const link = (deed: OrderDeed): string | null =>
        deed === 'track' && order.tracking_number ? trackingUrl(order.shipping_carrier, order.tracking_number)
            : deed === 'map' && order.meetup_location ? openInMapsUrl({ label: order.meetup_location, lat: order.meetup_location_lat, lng: order.meetup_location_lng }) : null;
    const button = ([deed, label]: [OrderDeed, string], variant: 'primary' | 'secondary' | 'ghost', cls = '') => {
        const to = link(deed), words = deed === 'rate' && rating?.mine ? c('Cambiar mi calificación', 'Change my rating', '修改我的评价') : label;
        return to ? <a key={deed} href={to} target="_blank" rel="noopener noreferrer" className={buttonClass(variant, 'sm', cls)}><span className="truncate">{words}</span></a>
            : <Button key={deed} size="sm" variant={deed === 'rate' && rating?.mine ? 'secondary' : variant} className={cls} disabled={busy} onClick={() => act(deed)}>{words}</Button>;
    };
    const open = () => { if (order.product_id) navigate(`/product/${order.product_id}`); else notify.error(t('orders.product_unavailable')); };
    const close = () => { if (!busy) setDoing(null); };

    const facts = [
        ships ? c('Envío', 'Shipped', '快递') : c('En persona', 'In person', '当面交易'),
        online ? c('en línea', 'online', '线上付') : c('efectivo', 'cash', '付现金'),
        new Date(order.created_at).toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
    ].join(' · ');

    return (
        <article className={`rounded-[26px] border border-gray-200 p-4 ${className}`}>
            <button type="button" onClick={open} className="flex w-full items-center gap-3.5 rounded-2xl text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                <img src={order.product?.images?.[0] ? getOptimizedImageUrl(order.product.images[0], 'thumbnail') : undefined} alt="" className={`h-[60px] w-[60px] flex-shrink-0 rounded-2xl bg-gray-100 object-cover ${over ? 'opacity-70' : ''}`} />
                <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 break-words text-[15px] font-semibold leading-5">{order.product?.title || t('orders.product_info_unavailable')}</span>
                    <span className="block text-[17px] font-bold leading-[23px]">{money(total)}</span>
                    <span className="block text-[13px] leading-[18px] text-gray-600">{facts}</span>
                </span>
            </button>

            <h2 className="mt-3 text-lg font-bold leading-[25px] first-letter:uppercase">{now.ask}</h2>
            {now.note && <p className="mt-1 whitespace-pre-line text-sm leading-[21px] text-gray-700">{now.note}</p>}
            {!over && order.meetup_location && !order.meetup_proposal && (
                <p className="mt-2 flex items-start gap-1.5 text-sm font-medium"><MapPin size={16} className="mt-0.5 flex-shrink-0" aria-hidden="true" /><span className="min-w-0 break-words"><PlaceName label={order.meetup_location} /></span></p>
            )}
            {ships && !over && <div className="mt-3 empty:hidden"><ShippingDetails order={order} isBuyer={buying} /></div>}

            {(now.yes || now.no) && (
                <div className="mt-3.5 flex flex-wrap gap-2">
                    {now.yes && button(now.yes, 'primary', 'flex-[1.3_0_auto]')}
                    {now.no && button(now.no, 'secondary', 'flex-[1_0_auto]')}
                </div>
            )}
            {now.more.length > 0 && <div className="-mx-3 -mb-1.5 mt-1.5 flex flex-wrap">{now.more.map(a => button(a, 'ghost', `!px-3 ${a[0] === 'cancel' || a[0] === 'report' ? '!text-red-700' : ''}`))}</div>}

            <p className="mt-3 border-t border-gray-200 pt-3 text-[13px] leading-[18px] text-gray-600">
                {!buying && online && !['cancelled', 'refunded', 'disputed'].includes(order.status) && <>{net.sellerFee > 0 ? c(`Recibes ${money(net.net)}, ya sin la comisión de ${money(net.sellerFee)}. `, `You get ${money(net.net)}, after the fee of ${money(net.sellerFee)}. `, `你收到 ${money(net.net)}（已扣服务费 ${money(net.sellerFee)}）。`) : c(`Recibes ${money(net.net)}. `, `You get ${money(net.net)}. `, `你收到 ${money(net.net)}。`)}</>}
                {c('Pedido', 'Order', '订单')} #{order.id.slice(0, 8)}
            </p>

            {doing === 'pay' && <PayOrderSheet order={order} onClose={() => { setDoing(null); refresh(); }} />}
            {doing === 'ship' && <ShipmentModal orderId={order.id} onClose={close} onSuccess={refresh} />}
            <MeetupArrangementModal isOpen={doing === 'propose'} onClose={close} order={order} onSuccess={refresh} />
            {doing === 'report' && <DisputeModal order={order} userId={currentUser.id} onClose={close} onSuccess={refresh} />}
            {doing === 'cancel' && (
                <CancelSheet
                    order={order} other={name} userId={currentUser.id} busy={busy} onClose={close}
                    onCancel={relist => {
                        const way = cancelWay(order, currentUser.id), how = 'way' in way ? way.way : 'close';
                        void send(`/api/orders/${order.id}/cancel`, relist === undefined ? {} : { relist }, how === 'ask' ? c('Le preguntamos al vendedor', 'We asked the seller', '已经去问卖家了') : how === 'refund' ? c('Pedido cancelado. El dinero va de regreso.', 'Order cancelled. The money is on its way back.', '订单已取消，钱会退回。') : c('Pedido cancelado', 'Order cancelled', '订单已取消'), t('orders.cancel_failed'));
                    }}
                />
            )}
            {(doing === 'have' || doing === 'gave' || doing === 'returned' || doing === 'handed') && (
                <DeedSheet
                    order={order} other={name} deed={doing} busy={busy} onClose={close}
                    onConfirm={() => void (doing === 'returned' || doing === 'handed'
                        ? send(`/api/orders/${order.id}/cancel-answer`, { handedOver: doing === 'handed' }, doing === 'returned' ? c('Se devuelve el dinero', 'The money goes back', '已退款') : c('Lo revisa DESCU', 'DESCU looks into it', '交给平台核实'))
                        : ships ? send('/api/orders/confirm', { orderId: order.id }, t('orders.confirm_success'), t('orders.confirm_failed'))
                        : send(`/api/orders/${order.id}/confirm`, undefined, t('orders.confirm_success'), t('orders.confirm_failed')))}
                />
            )}
            {doing === 'late' && <LateSheet order={order} other={name} busy={busy} onClose={close} onReport={() => setDoing('report')} onWait={() => void send(`/api/orders/${order.id}/more-time`, {}, c('Guardamos tu dinero 7 días más', 'We hold your money for 7 more days', '再保管 7 天'))} />}
            {doing === 'missed' && <MissedSheet order={order} other={name} cancellable={'way' in cancelWay(order, currentUser.id)} online={online} onClose={close} onDo={act} />}
            {doing === 'account' && (
                <Sheet open onClose={() => { close(); refresh(); }} variant="bottom" size="md" title={c('Tu cuenta para cobrar', 'Your account to get paid', '收款账户')} closeLabel={t('modal.close')}><SellerPayoutCard userId={currentUser.id} /></Sheet>
            )}
            <RatingModal
                isOpen={doing === 'rate'}
                onClose={close}
                targetUser={other}
                onSubmit={async (score, comment) => {
                    try {
                        await submitRating(currentUser.id, otherId, score, comment);
                    } catch (error) {
                        notify.fromError(error, t('rating.submit_failed'));
                        throw error;
                    }
                    notify.success(t('profile.rated_success'));
                    client.invalidateQueries({ queryKey: queryKeys.ratings(otherId) });
                    client.invalidateQueries({ queryKey: ['ratings', 'can-rate', otherId] });
                }}
            />
        </article>
    );
};
