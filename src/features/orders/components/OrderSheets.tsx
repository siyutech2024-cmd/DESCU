import React, { useState } from 'react';
import type { Order } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { ConfirmSheet, Sheet } from '@/components/ui/Sheet';
import { Button, ChoiceChip, LinkRow, buttonClass } from '@/components/ui/primitives';
import { cancelWay } from '../../../../api/_lib/domain/orderStatus';
import { WAITS } from '../../../../api/_lib/domain/deadlines';
import { dayOf } from '../../../../api/_lib/domain/orderEvents';
import type { OrderDeed } from '../orderWords';
import { trackingUrl } from '../tracking';

interface Base { order: Order; other: string; onClose: () => void }

/** What cancelling does depends on what was paid and where the thing is; the sheet says it before anything happens. */
export const CancelSheet: React.FC<Base & { userId: string; busy: boolean; onCancel: (relist?: boolean) => void }> = ({ order, other, userId, busy, onClose, onCancel }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const { formatCurrency } = useRegion();
    const [relist, setRelist] = useState<boolean | null>(null);
    const buying = order.buyer_id === userId, way = cancelWay(order, userId);
    const total = formatCurrency(Number(order.total_amount) || 0, order.currency || 'MXN');
    const refunds = 'way' in way && way.way === 'refund', asks = 'way' in way && way.way === 'ask';
    const sellerRefund = refunds && !buying;
    const text = asks ? c(`Primero le preguntamos a ${other} si ya te lo entregó. Si no contesta en 2 días, te devolvemos ${total} completos.`, `First we ask ${other} whether you already have it. Without an answer in 2 days you get all of ${total} back.`, `会先问 ${other} 有没有交货。2 天内没回答，就全额退给你 ${total}。`)
        : refunds ? buying ? c(`Te devolvemos ${total} completos a tu tarjeta. El banco tarda de 5 a 10 días hábiles.`, `You get all of ${total} back on your card. Banks take 5 to 10 business days.`, `${total} 全额退回你的银行卡，银行一般要 5 到 10 个工作日。`) : c(`Se le devuelven ${total} a ${other}. No se puede deshacer.`, `${other} gets ${total} back. This cannot be undone.`, `${total} 会退给 ${other}，不能撤回。`)
        : order.status === 'pending_payment' ? c('No se ha cobrado nada.', 'Nothing has been charged.', '目前没有扣款。')
        : c(`Le avisamos a ${other}. Nadie ha pagado nada.`, `We tell ${other}. Nobody has paid anything.`, `会通知 ${other}。还没有人付过钱。`);
    return (
        <Sheet
            open onClose={onClose} variant="bottom" size="sm" layer="modal-top" dismissible={!busy}
            title={refunds ? buying ? c('¿Cancelar y recuperar tu dinero?', 'Cancel and get your money back?', '取消并退款？') : c('¿No puedes entregarlo?', "You can't deliver it?", '交不了货？') : c('¿Cancelar este pedido?', 'Cancel this order?', '取消这个订单？')}
            closeLabel={t('modal.close')}
            footer={(
                <div className="flex flex-wrap-reverse gap-2.5">
                    <Button variant="secondary" className="flex-[1_0_auto]" onClick={onClose} disabled={busy}>{c('No, dejarlo', 'No, keep it', '先不取消')}</Button>
                    <Button variant="danger" className="flex-[1_0_auto]" loading={busy} disabled={sellerRefund && relist === null} onClick={() => onCancel(sellerRefund ? relist === true : undefined)}>{refunds && !buying ? c('Devolver el dinero', 'Return the money', '退款') : asks ? c('Pedir la cancelación', 'Ask to cancel', '申请取消') : c('Cancelar el pedido', 'Cancel the order', '取消订单')}</Button>
                </div>
            )}
        >
            <p className="text-[15px] leading-[22px] text-gray-700">{text}</p>
            {sellerRefund && (
                <div className="mt-4">
                    <p className="text-sm font-semibold">{c('¿Sigue a la venta?', 'Is it still for sale?', '商品还卖吗？')}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                        <ChoiceChip selected={relist === true} onClick={() => setRelist(true)}>{c('Sí, otra persona puede comprarlo', 'Yes, somebody else can buy it', '还卖，重新上架')}</ChoiceChip>
                        <ChoiceChip selected={relist === false} onClick={() => setRelist(false)}>{c('No, ponlo en pausa', 'No, pause it', '不卖了，先暂停')}</ChoiceChip>
                    </div>
                </div>
            )}
        </Sheet>
    );
};

/** "It is not here yet": the money stays where it is for another week, or somebody looks into it. */
export const LateSheet: React.FC<Base & { busy: boolean; onWait: () => void; onReport: () => void }> = ({ order, other, busy, onClose, onWait, onReport }) => {
    const c = useCopy();
    const { t, language } = useLanguage();
    const until = dayOf(new Date(Math.max(Date.now(), Date.parse(order.closes_at ?? '') || 0) + WAITS.moreTime).toISOString(), language);
    return (
        <Sheet open onClose={onClose} variant="bottom" size="sm" layer="modal-top" dismissible={!busy} title={c('¿Todavía no llega?', 'Not here yet?', '还没收到？')} closeLabel={t('modal.close')}>
            {order.closes_at && <p className="text-[15px] leading-[22px] text-gray-700">{c(`Podemos esperar 7 días más: guardamos tu dinero hasta el ${until} y le pedimos a ${other} que revise la guía.`, `We can wait 7 more days: we hold your money until ${until} and ask ${other} to check the parcel.`, `可以再等 7 天：钱由平台保管到${until}，并请 ${other} 去查快递。`)}</p>}
            <div className="mt-5 space-y-2.5">
                {order.closes_at && <Button block size="lg" loading={busy} onClick={onWait}>{c('Esperar 7 días más', 'Wait 7 more days', '再等 7 天')}</Button>}
                {order.tracking_number && <a href={trackingUrl(order.shipping_carrier, order.tracking_number)} target="_blank" rel="noopener noreferrer" className={buttonClass('secondary', 'lg', 'w-full')}>{c('Rastrear el paquete', 'Track the parcel', '查快递')}</a>}
                <Button block size="lg" variant="ghost" disabled={busy} onClick={onReport}>{c('Reportar un problema', 'Report a problem', '报告问题')}</Button>
            </div>
        </Sheet>
    );
};

/** The time went by and they did not meet. */
export const MissedSheet: React.FC<Base & { cancellable: boolean; online: boolean; onDo: (deed: OrderDeed) => void }> = ({ other, cancellable, online, onClose, onDo }) => {
    const c = useCopy();
    const { t } = useLanguage();
    return (
        <Sheet open onClose={onClose} variant="bottom" size="sm" layer="modal-top" title={c('¿Qué hacemos?', 'What now?', '接下来怎么办？')} closeLabel={t('modal.close')}>
            <LinkRow onClick={() => onDo('propose')}>{c('Acordar otra hora', 'Agree on another time', '换个时间')}</LinkRow>
            <LinkRow onClick={() => onDo('chat')}>{c(`Escribir a ${other}`, `Write to ${other}`, `联系 ${other}`)}</LinkRow>
            {online && <LinkRow onClick={() => onDo('report')}>{c('Reportar un problema', 'Report a problem', '报告问题')}</LinkRow>}
            {cancellable && <LinkRow onClick={() => onDo('cancel')} className="[&_span]:!text-red-700">{c('Cancelar el pedido', 'Cancel the order', '取消订单')}</LinkRow>}
        </Sheet>
    );
};

/** The last look before something that cannot be taken back. */
export const DeedSheet: React.FC<Base & { deed: 'have' | 'gave' | 'returned' | 'handed'; busy: boolean; onConfirm: () => void }> = ({ order, other, deed, busy, onClose, onConfirm }) => {
    const c = useCopy();
    const { formatCurrency } = useRegion();
    const online = order.payment_method === 'online', total = formatCurrency(Number(order.total_amount) || 0, order.currency || 'MXN');
    const [title, text, yes] = {
        have: [c('¿Ya lo tienes en tus manos?', 'Do you have it in your hands?', '东西已经在你手上了吗？'), online ? c(`Al confirmar le pagamos a ${other}. No se puede deshacer, así que revísalo antes.`, `When you confirm, we pay ${other}. This cannot be undone, so check it first.`, `确认后钱就给 ${other}，不能撤回，请先验货。`) : c('Confirma solo si ya lo tienes y ya le pagaste.', 'Confirm only if you have it and have paid.', '拿到货并付了钱再确认。'), c('Sí, ya lo tengo', 'Yes, I have it', '是，拿到了')],
        gave: [c('¿Ya se lo entregaste?', 'Did you hand it over?', '已经交货了吗？'), online ? c(`Te pagamos cuando ${other} confirme que lo tiene.`, `You get paid once ${other} confirms.`, `${other} 确认拿到后，钱给你。`) : c(`Confirma solo si ${other} ya lo tiene y ya te pagó.`, `Confirm only if ${other} has it and has paid you.`, `${other} 拿到货、你收到钱再确认。`), c('Sí, ya lo entregué', 'Yes, handed over', '是，交货了')],
        returned: [c(`¿Devolver ${total} a ${other}?`, `Return ${total} to ${other}?`, `退 ${total} 给 ${other}？`), c('No se lo entregues después. Tu anuncio vuelve a la venta.', 'Do not hand it over afterwards. Your listing goes back on sale.', '之后不要再交货。商品会重新上架。'), c('Sí, devolver', 'Yes, return it', '是，退款')],
        handed: [c(`¿${other} ya lo tiene?`, `Does ${other} have it?`, `${other} 已经拿到了吗？`), c('Entonces lo revisa DESCU, porque uno quiere cancelar y el otro dice que ya se entregó. El pago queda guardado.', 'Then DESCU looks into it, because one of you wants to cancel and the other says it was handed over. The payment stays on hold.', '那就由平台来核实：一方想取消，另一方说已经交货。这期间钱先保管着。'), c('Sí, ya lo tiene', 'Yes, they have it', '是，已经给了')],
    }[deed];
    return <ConfirmSheet open onClose={onClose} onConfirm={onConfirm} busy={busy} title={title} description={text} confirmLabel={yes} cancelLabel={deed === 'have' || deed === 'gave' ? c('Todavía no', 'Not yet', '还没有') : c('Volver', 'Back', '返回')} />;
};
