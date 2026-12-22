import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useCopy } from '@/i18n/useCopy';
import { useLocale } from '@/i18n';
import { Order } from '@/types';
import { api } from '@/lib/api/client';
import { queryKeys } from '@/lib/queryClient';
import { notify } from '@/lib/toast';
import { PlaceName } from '@/features/location/PlaceName';
import { Button } from '@/components/ui/primitives';

/** A proposal that still waits for an answer. */
export const pendingProposal = (order: Order) =>
    !!order.meetup_proposal && Date.parse(order.meetup_proposal.time) > Date.now() && !order.buyer_confirmed_at && !order.seller_confirmed_at;

/** Place and time one side proposed: the other accepts it or answers with another. */
export function MeetupProposal({ order, userId, onChange }: { order: Order; userId: string; onChange?: () => void }) {
    const [busy, setBusy] = useState(false);
    const c = useCopy();
    const locale = useLocale();
    const client = useQueryClient();
    const p = order.meetup_proposal;
    if (
        !p ||
        !['pending_payment', 'paid', 'escrow_held', 'meetup_arranged'].includes(order.status) ||
        order.buyer_confirmed_at ||
        order.seller_confirmed_at
    )
        return null;
    const mine = p.by === userId;
    const expired = Date.parse(p.time) <= Date.now();
    const accept = async () => {
        setBusy(true);
        try {
            await api.post(
                '/api/orders/' + order.id + '/arrange-meetup',
                { acceptId: p.id, location: p.location },
                { auth: 'required' },
            );
            notify.success(c('Encuentro confirmado', 'Meetup confirmed', '约见已确认'));
        } catch (err) {
            notify.fromError(err, c('Revisa la propuesta', 'Check proposal', '请检查约见提议'));
        } finally {
            setBusy(false);
            client.invalidateQueries({ queryKey: queryKeys.orders(userId) });
            client.invalidateQueries({ queryKey: queryKeys.conversations(userId) });
        }
    };
    return (
        <div className="rounded-3xl bg-blush p-4 text-[15px] leading-[21px]">
            <p className="text-[13px] font-bold text-brand-700">
                {expired
                    ? c('Propuesta vencida', 'Expired', '提议已过期')
                    : mine
                      ? c('Esperando confirmación', 'Awaiting confirmation', '等待对方确认')
                      : c('Nueva propuesta', 'New proposal', '新的约见提议')}
            </p>
            <p className="my-1 break-words">
                <PlaceName label={p.location} /> ·{' '}
                {new Date(p.time).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
            {!expired && (
                <div className="mt-2 flex flex-wrap gap-2">
                    {!mine && (
                        <Button size="sm" onClick={accept} loading={busy}>
                            {c('Aceptar lugar y hora', 'Accept place and time', '同意时间与地点')}
                        </Button>
                    )}
                    {onChange && (
                        <Button size="sm" variant="secondary" onClick={onChange}>
                            {mine ? c('Cambiar', 'Change', '修改') : c('Proponer otro', 'Suggest another', '换个时间地点')}
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
}
