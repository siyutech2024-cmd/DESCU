import React, { useState } from 'react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage, useLocale } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { previewSellerPayout } from '@/lib/pricing';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { AgentLine, Button, inputClass, type ChipTone } from '@/components/ui/primitives';
import { MessageCard, CardRow, CardFooter } from './MessageCard';

interface PriceNegotiationCardProps {
    content: {
        negotiationId: string;
        originalPrice: number;
        proposedPrice: number;
        counterPrice?: number;
        productTitle: string;
        status: 'pending' | 'accepted' | 'rejected' | 'countered' | 'expired';
        /** Until when it can be answered; offers from before there was an end have none. */
        expiresAt?: string | null;
        finalPrice?: number;
        currency?: string;
        /** The counter was written by the seller's assistant. */
        assistant?: boolean;
    };
    isSeller: boolean;
    actionable?: boolean;
    /** An offer that was answered in a later message: shows only what was proposed then. */
    past?: boolean;
    /** Nobody answered in time, or a newer offer took its place (known from the list of chats). */
    over?: boolean;
    onUpdate?: () => void;
}

const STATUS_TONE: Record<PriceNegotiationCardProps['content']['status'], ChipTone> = { pending: 'warning', accepted: 'success', rejected: 'neutral', countered: 'info', expired: 'neutral' };

/** An offer in the chat: what is on the table, and the buttons of whoever has to answer. */
export const PriceNegotiationCard: React.FC<PriceNegotiationCardProps> = ({ content, isSeller, actionable = true, past = false, over = false, onUpdate }) => {
    const { negotiationId, originalPrice = 0, proposedPrice = 0, productTitle, finalPrice, currency = 'MXN', assistant } = content;
    const counterPrice = past ? undefined : content.counterPrice;
    const late = !!content.expiresAt && Date.parse(content.expiresAt) <= Date.now();
    const status = past ? 'pending' : (over || late) && ['pending', 'countered'].includes(content.status) ? 'expired' : content.status;
    const c = useCopy();
    const locale = useLocale();
    const { t } = useLanguage();
    const { formatCurrency } = useRegion();
    const [answering, setAnswering] = useState<'accept' | 'reject' | 'counter' | null>(null);
    const [counter, setCounter] = useState<string | null>(null);

    const money = (v: number) => formatCurrency(v, currency);
    const until = (iso: string) => new Date(iso).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
    const onTable = (status === 'accepted' ? finalPrice : undefined) ?? counterPrice ?? proposedPrice;
    const discount = originalPrice > 0 ? Math.round((1 - onTable / originalPrice) * 100) : 0;
    const net = previewSellerPayout(Number(counter) || Number(proposedPrice));

    const respond = async (action: 'accept' | 'reject' | 'counter') => {
        const body: { action: string; counterPrice?: number } = { action };
        if (action === 'counter') {
            const value = Number(counter);
            if (!Number.isFinite(value) || value <= 0) { notify.error(t('negotiate.invalid_price')); return; }
            body.counterPrice = value;
        }
        setAnswering(action);
        try {
            await api.post(`/api/negotiations/${negotiationId}/respond`, body, { auth: 'required' });
            setCounter(null);
            onUpdate?.();
        } catch (error) {
            notify.fromError(error, t('nego.failed'));
        } finally {
            setAnswering(null);
        }
    };

    return (
        <MessageCard label={t('nego.title')} title={productTitle} status={past ? undefined : { text: status === 'expired' ? c('Vencida', 'Ended', '已失效') : t(`nego.status.${status}`), tone: STATUS_TONE[status] }}>
            <div className="pb-2.5">
                <p className="px-4 pb-1 text-[32px] font-bold leading-10 tracking-[-0.02em]">{money(onTable)}</p>
                <CardRow label={t('nego.original_price')} value={money(originalPrice)} muted />
                {counterPrice != null && <CardRow label={isSeller ? t('nego.buyer_offer') : t('nego.your_offer')} value={money(proposedPrice)} />}
                {counterPrice == null && discount > 0 && <CardRow label={c('Descuento', 'Discount', '折扣')} value={`${discount}%`} />}
                {actionable && isSeller && status === 'pending' && currency === 'MXN' && <CardRow label={c('Recibes si paga en línea', 'You get if paid online', '线上付款你实收')} value={money(net.payout)} />}
            </div>

            {assistant && status === 'countered' && <AgentLine className="px-4 pb-3">{isSeller ? c('Lo propuso tu asistente', 'Your assistant suggested it', '由你的助理提出') : c('Lo propone el asistente del vendedor', "The seller's assistant suggests it", '由卖家的助理提出')}</AgentLine>}

            {actionable && status === 'pending' && isSeller && counter === null && (
                <CardFooter className="grid grid-cols-2 gap-2">
                    <Button className="col-span-2" loading={answering === 'accept'} disabled={!!answering} onClick={() => respond('accept')}>{t('nego.action.accept')} {money(proposedPrice)}</Button>
                    <Button size="sm" variant="secondary" disabled={!!answering} onClick={() => setCounter('')}>{t('nego.action.counter')}</Button>
                    <Button size="sm" variant="secondary" loading={answering === 'reject'} disabled={!!answering} onClick={() => respond('reject')}>{t('nego.action.reject')}</Button>
                </CardFooter>
            )}
            {counter !== null && status === 'pending' && (
                <CardFooter className="space-y-2.5">
                    <input inputMode="decimal" autoComplete="off" autoFocus value={counter} onChange={e => setCounter(e.target.value.replace(/,/g, '').replace(/[^\d.]/g, '').slice(0, 11))} placeholder={t('nego.enter_price')} aria-label={t('nego.enter_price')} className={`${inputClass} !text-lg font-bold`} />
                    <div className="grid grid-cols-2 gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setCounter(null)}>{t('nego.cancel')}</Button>
                        <Button size="sm" loading={answering === 'counter'} disabled={!(Number(counter) > 0)} onClick={() => respond('counter')}>{t('nego.confirm_counter')}</Button>
                    </div>
                </CardFooter>
            )}
            {status === 'pending' && !past && !isSeller && <CardFooter><p className="text-[13px] text-gray-600">{t('meetup.waiting')}{content.expiresAt && c(` Vence el ${until(content.expiresAt)}.`, ` Ends on ${until(content.expiresAt)}.`, `${until(content.expiresAt)}失效。`)}</p></CardFooter>}
            {status === 'expired' && <CardFooter><p className="text-sm text-gray-600">{isSeller ? c('Pasaron 3 días. Si te interesa, escríbele.', 'Three days went by. Write to them if you are interested.', '已过 3 天。有兴趣的话给对方发消息。') : c('Pasaron 3 días. Puedes hacer otra oferta.', 'Three days went by. You can make another offer.', '已过 3 天，可以再出一次价。')}</p></CardFooter>}
            {status === 'accepted' && (
                <CardFooter>
                    <p className="text-sm font-semibold text-green-800">{t('nego.success.accepted')} {money(onTable)}</p>
                    <p className="mt-0.5 text-[13px] text-gray-600">{isSeller ? t('nego.applies_seller') : t('nego.applies_buyer')}</p>
                </CardFooter>
            )}
            {status === 'rejected' && <CardFooter><p className="text-sm text-gray-600">{t('nego.success.rejected')}</p></CardFooter>}
            {status === 'countered' && !isSeller && counterPrice != null && actionable && (
                <CardFooter className="space-y-2">
                    <Button block loading={answering === 'accept'} disabled={!!answering} onClick={() => respond('accept')}>{t('nego.action.accept')} {money(counterPrice)}</Button>
                    <Button block size="sm" variant="secondary" loading={answering === 'reject'} disabled={!!answering} onClick={() => respond('reject')}>{t('nego.action.reject')}</Button>
                    <p className="text-center text-[13px] text-gray-600">{c('Aceptar no genera un cobro.', 'Accepting does not charge you.', '接受仅确认价格，不会扣款。')}</p>
                </CardFooter>
            )}
        </MessageCard>
    );
};
