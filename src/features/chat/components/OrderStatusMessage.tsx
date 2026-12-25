import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Banknote, CalendarClock, CheckCircle, MapPin, Package, ShoppingBag, Truck, Undo2, XCircle } from 'lucide-react';
import { useLanguage } from '@/i18n';
import { useCopy } from '@/i18n/useCopy';
import { trackingUrl } from '@/features/orders/tracking';
import { deviceZone } from '@/lib/datetime';
import { Button, buttonClass } from '@/components/ui/primitives';
import { isOrderEvent, sayEvent, type EventFacts, type OrderEventName } from '../../../../api/_lib/domain/orderEvents';
import { MessageCard, CardFooter } from './MessageCard';

interface OrderStatusMessageProps {
    /** The facts of what happened (api/_lib/services/orderNotificationService.ts). Older cards carry fewer, or a finished sentence. */
    content: EventFacts & {
        orderId: string;
        eventType?: string;
        status?: string;
        totalAmount?: number;
        message?: string;
        description?: string;
        buyerId?: string;
    };
    /** Who is looking at the card — picks the buyer or seller wording. */
    currentUserId?: string;
}

const ICON: Partial<Record<OrderEventName, React.ReactNode>> = {
    created: <ShoppingBag size={16} />, paid: <Banknote size={16} />, escrow_held: <Banknote size={16} />,
    meetup_arranged: <MapPin size={16} />, arrange_reminder: <CalendarClock size={16} />, meetup_check: <CalendarClock size={16} />,
    shipped: <Truck size={16} />, more_time: <Truck size={16} />, ship_reminder: <Truck size={16} />, auto_release_reminder: <Truck size={16} />,
    buyer_confirmed: <CheckCircle size={16} />, seller_confirmed: <CheckCircle size={16} />, completed: <CheckCircle size={16} />,
    cancel_asked: <XCircle size={16} />, cancelled: <XCircle size={16} />, refunded: <Undo2 size={16} />, disputed: <AlertTriangle size={16} />,
};

/** What happened to an order, in the chat, in the words of whoever reads it. The thing itself stands on top of the chat. */
export const OrderStatusMessage: React.FC<OrderStatusMessageProps> = ({ content, currentUserId }) => {
    const navigate = useNavigate();
    const { t, language } = useLanguage();
    const c = useCopy();
    const { orderId, buyerId, trackingNumber, carrier } = content;
    // Older cards carried `status` only; both mean the same thing.
    const event = content.eventType || content.status;
    const amount = Number(content.amount ?? content.totalAmount ?? 0);
    const role = buyerId && currentUserId && buyerId !== currentUserId ? 'seller' : 'buyer';
    const said = isOrderEvent(event)
        // Whether the account is missing changes later: the orders page says so as long as it is true.
        ? sayEvent(event, role, language, { ...content, amount, noAccount: false, zone: deviceZone() })
        : { title: content.message || t('chat.preview.order_update'), text: content.description || '' };

    return (
        <MessageCard icon={(isOrderEvent(event) && ICON[event]) || <Package size={16} />} label={t('chat.order_status_label')} title={said.title}>
            {said.text && <p className="whitespace-pre-line px-4 pb-3 text-sm leading-relaxed text-gray-600">{said.text}</p>}
            <CardFooter className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] text-gray-500">#{orderId?.slice(0, 8) || '…'}</span>
                <span className="flex gap-2">
                    {trackingNumber && <a href={trackingUrl(carrier, trackingNumber)} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'sm')}>{c('Rastrear', 'Track', '查快递')}</a>}
                    <Button size="sm" variant="secondary" onClick={() => navigate('/orders?id=' + orderId)}>{c('Ver pedido', 'View order', '查看订单')}</Button>
                </span>
            </CardFooter>
        </MessageCard>
    );
};
