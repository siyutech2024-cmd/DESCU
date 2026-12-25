import React, { useState } from 'react';
import { useCopy } from '@/i18n/useCopy';
import { useRegion } from '@/contexts/RegionContext';
import { talkShipping } from '@/services/chatService';
import { notify } from '@/lib/toast';
import { previewSellerPayout } from '@/lib/pricing';
import { useShippingPrices } from '@/features/orders/useShippingPrices';
import { ParcelChoice } from '@/features/orders/components/ParcelChoice';
import { Button } from '@/components/ui/primitives';
import { shippingFeeFor, sizeMatters, type Parcel } from '../../../../api/_lib/domain/shippingPrices';
import { MessageCard, CardFooter } from './MessageCard';

/** What the buyer asks, in the buyer's words; the server turns shipping on once the seller says yes. */
export const useShippingWords = () => {
    const c = useCopy();
    return {
        ask: c('¿Me lo puedes enviar? Te lo pago en línea.', 'Can you ship it to me? I pay online.', '能寄给我吗？我在线付款。'),
        yes: c('Sí, te lo envío. Ya lo puedes pagar en línea.', 'Yes, I can ship it. You can pay online now.', '可以寄，现在就能线上付款。'),
        no: c('Solo lo entrego en persona.', 'I only hand it over in person.', '只能当面交易。'),
    };
};

/** "Can you ship it?" as the seller sees it: one tap answers, and a yes holds for everybody who looks at the listing. */
export const ShippingQuestion: React.FC<{ conversationId: string; text: string; answerable: boolean; answer: 'yes' | 'no' | null; /** What the listing costs now. */ price: number; onDone: () => void }> = ({ conversationId, text, answerable, answer, price, onDone }) => {
    const c = useCopy();
    const words = useShippingWords();
    const { formatCurrency } = useRegion();
    useShippingPrices();
    const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
    const [sizing, setSizing] = useState(false);
    const [parcel, setParcel] = useState<Parcel | null>(null);

    const reply = async (action: 'yes' | 'no') => {
        setBusy(action);
        try {
            await talkShipping(conversationId, action, words[action], parcel ?? undefined);
            onDone();
        } catch (error) {
            notify.fromError(error, c('No se pudo contestar', "Couldn't answer", '回复失败'));
        } finally {
            setBusy(null);
        }
    };
    const fee = formatCurrency(shippingFeeFor(parcel), 'MXN'), net = formatCurrency(previewSellerPayout(price).payout, 'MXN');
    const asksSize = sizeMatters();

    return (
        <MessageCard label={c('Envío', 'Shipping', '快递')} title={text} status={answer ? { text: answer === 'yes' ? c('Sí envías', 'You ship', '可以寄') : c('Solo en persona', 'In person only', '只当面'), tone: answer === 'yes' ? 'success' : 'neutral' } : undefined}>
            {answerable && !answer && (
                <>
                    <p className="px-4 pb-3 text-sm leading-5 text-gray-600">{asksSize && !parcel
                        ? c(`Paga en línea, tú lo mandas por paquetería y recibes ${net} más el envío cuando confirme que llegó.`, `They pay online, you send it by carrier and get ${net} plus the shipping once they confirm it arrived.`, `他在线付款，你叫快递寄出，确认收货后你收到 ${net}，运费另给。`)
                        : c(`Paga en línea, tú lo mandas por paquetería y recibes ${net} más ${fee} de envío cuando confirme que llegó.`, `They pay online, you send it by carrier and get ${net} plus ${fee} for shipping once they confirm it arrived.`, `他在线付款，你叫快递寄出，确认收货后你收到 ${net}，另加运费 ${fee}。`)} {c('Si la paquetería cuesta más, la diferencia la pones tú.', 'If the carrier costs more, you cover the difference.', '快递费超出的部分由你承担。')}</p>
                    {sizing && <div className="px-4 pb-3"><ParcelChoice value={parcel} onChange={setParcel} /></div>}
                    <CardFooter className="flex flex-wrap gap-2">
                        <Button size="sm" className="flex-[1_0_auto]" loading={busy === 'yes'} disabled={!!busy || (sizing && !parcel)} onClick={() => (asksSize && !sizing ? setSizing(true) : void reply('yes'))}>{sizing ? c('Listo, lo envío', 'Done, I ship it', '好，我来寄') : c('Sí, lo envío', 'Yes, I ship it', '可以寄')}</Button>
                        <Button size="sm" variant="secondary" className="flex-[1_0_auto]" loading={busy === 'no'} disabled={!!busy} onClick={() => void reply('no')}>{c('Solo en persona', 'In person only', '只当面交易')}</Button>
                    </CardFooter>
                </>
            )}
        </MessageCard>
    );
};
