import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { queryKeys } from '@/lib/queryClient';
import { useOrders } from '@/features/orders';
import { isEnded } from '@/features/orders/orderActions';
import { Sheet } from '@/components/ui/Sheet';
import { Button, ChoiceChip, Field, inputClass } from '@/components/ui/primitives';
import { DELETED_NAME } from '../../../../api/_lib/domain/account';
import { isUnanswered } from '../chatWords';
import type { RowChat } from '../chatRows';

const MOST = 30;
const nameOf = (one: RowChat) => one.chat.otherUser.name;
const reachable = (one: RowChat) => nameOf(one) !== DELETED_NAME;

/** Who gets the message: everybody is chosen, a tap leaves somebody out. */
const People: React.FC<{ people: RowChat[]; out: Set<string>; onOut: (out: Set<string>) => void }> = ({ people, out, onOut }) => (
    <div className="flex flex-wrap gap-2">
        {people.map(one => {
            const id = one.chat.id, on = !out.has(id);
            return <ChoiceChip key={id} selected={on} onClick={() => { const next = new Set(out); if (on) next.add(id); else next.delete(id); onOut(next); }}>{nameOf(one)}</ChoiceChip>;
        })}
    </div>
);
const useMessage = (first: string) => {
    const [out, setOut] = useState<Set<string>>(new Set());
    const [text, setText] = useState(first);
    return { out, setOut, text, setText };
};

/** The same answer for everybody who waits; each gets it in their own chat. */
export const AnswerManySheet: React.FC<{ chats: RowChat[]; userId: string; onSend: (ids: string[], text: string) => Promise<number>; onClose: () => void }> = ({ chats, userId, onSend, onClose }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const people = chats.filter(one => reachable(one) && isUnanswered(one.chat, userId)).slice(0, MOST);
    const meets = chats[0]?.chat.product?.delivery !== 'shipping';
    const { out, setOut, text, setText } = useMessage(meets
        ? c('¡Hola! Sí, sigue disponible. ¿Cuándo y dónde te queda bien vernos?', 'Hi! Yes, it is still available. When and where could you meet?', '你好！还在的。你什么时候、在哪里方便见面？')
        : c('¡Hola! Sí, sigue disponible. Te lo puedo enviar.', 'Hi! Yes, it is still available. I can ship it.', '你好！还在的，可以寄给你。'));
    const [busy, setBusy] = useState(false);
    const ids = people.map(one => one.chat.id).filter(id => !out.has(id));

    const send = async () => {
        setBusy(true);
        try {
            const n = await onSend(ids, text.trim());
            notify.success(n === 1 ? c('Enviado', 'Sent', '已发送') : c(`Enviado a ${n} personas`, `Sent to ${n} people`, `已发给 ${n} 人`));
            onClose();
        } catch (error) {
            notify.fromError(error, t('chat.send_failed'));
            setBusy(false);
        }
    };
    return (
        <Sheet
            open onClose={onClose} variant="bottom" size="md" dismissible={!busy}
            title={c('Contestar a los que esperan', 'Answer everybody who waits', '回复等着的人')} closeLabel={t('modal.close')}
            footer={<Button block size="lg" loading={busy} disabled={ids.length === 0 || !text.trim()} onClick={send}>{ids.length === 1 ? c('Enviar a 1 persona', 'Send to 1 person', '发给 1 人') : c(`Enviar a ${ids.length} personas`, `Send to ${ids.length} people`, `发给 ${ids.length} 人`)}</Button>}
        >
            <div className="space-y-4">
                <People people={people} out={out} onOut={setOut} />
                <textarea value={text} onChange={e => setText(e.target.value)} rows={3} maxLength={2000} aria-label={c('Tu mensaje', 'Your message', '你的消息')} className={inputClass} />
                <p className="text-[13px] leading-[18px] text-gray-600">{c('Cada quien lo recibe en su chat. No ven a los demás.', 'Each one gets it in their own chat. They do not see the others.', '分别发到各自的聊天里，他们看不到彼此。')}</p>
            </div>
        </Sheet>
    );
};

/** Sold here or anywhere else: it leaves the site, orders of the others are closed, and whoever asked is told. */
export const SoldSheet: React.FC<{ productId: string; title: string; chats: RowChat[]; userId: string; onSend: (ids: string[], text: string) => Promise<number>; onClose: () => void; onDone?: () => void }> = ({ productId, title, chats, userId, onSend, onClose, onDone }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const client = useQueryClient();
    const { orders } = useOrders();
    const open = useMemo(() => orders.filter(o => o.product_id === productId && o.seller_id === userId && !isEnded(o) && o.status !== 'disputed'), [orders, productId, userId]);
    const [buyer, setBuyer] = useState<string | null>(null);
    const buyerName = (id: string) => orders.find(o => o.id === id)?.buyer?.name || chats.find(one => one.order?.id === id)?.chat.otherUser.name || t('orders.buyer');
    // An order that is paid online is never closed over the buyer's head.
    const closing = open.filter(o => o.id !== buyer && (o.payment_method !== 'online' || o.status === 'pending_payment'));
    // Whoever has an order hears of it from the order.
    const others = chats.filter(one => reachable(one) && !one.ended && !open.some(o => o.id === one.order?.id)).slice(0, MOST);
    const { out, setOut, text, setText } = useMessage(c('Gracias por escribir. Ya se vendió.', 'Thanks for writing. It is sold.', '谢谢你来问，这件已经卖掉了。'));
    const [busy, setBusy] = useState(false);
    const ids = others.map(one => one.chat.id).filter(id => !out.has(id));
    const asks = open.length > 0;

    const sell = async () => {
        setBusy(true);
        try {
            await api.patch(`/api/products/${productId}/status`, { status: 'sold', ...(buyer && buyer !== 'other' ? { order_id: buyer } : {}) }, { auth: 'required' });
        } catch (error) {
            notify.fromError(error, t('toast.action_failed'));
            setBusy(false);
            return;
        }
        let told = 0;
        if (ids.length > 0 && text.trim()) told = await onSend(ids, text.trim()).catch(() => 0);
        for (const queryKey of [queryKeys.products.mine(userId), queryKeys.orders(userId), queryKeys.conversations(userId), ['products', 'list'], ['products', 'detail']]) client.invalidateQueries({ queryKey });
        notify.success(told > 0 ? c(`Marcado como vendido. Se les avisó a ${told}.`, `Marked as sold. ${told} were told.`, `已标为售出，通知了 ${told} 人。`) : c('Marcado como vendido', 'Marked as sold', '已标为售出'));
        onClose();
        onDone?.();
    };
    return (
        <Sheet
            open onClose={onClose} variant="bottom" size="md" dismissible={!busy}
            title={c('¿Ya se vendió?', 'Is it sold?', '已经卖掉了？')} closeLabel={t('modal.close')}
            footer={<Button block size="lg" loading={busy} disabled={asks && !buyer} onClick={sell}>{ids.length > 0 ? c(`Marcar vendido y avisar a ${ids.length}`, `Mark as sold and tell ${ids.length}`, `标为已卖，并告诉 ${ids.length} 人`) : c('Marcar como vendido', 'Mark as sold', '标为已卖')}</Button>}
        >
            <div className="space-y-5">
                <p className="text-[15px] leading-[22px] text-gray-700">{c(`${title} sale de la venta.`, `${title} goes off sale.`, `${title}会从网站撤下。`)}</p>
                {asks && (
                    <Field label={c('¿Quién se lo llevó?', 'Who got it?', '卖给谁了？')} hint={buyer && closing.length > 0 ? closing.length === 1 ? c(`Se cancela el pedido de ${buyerName(closing[0].id)} y se le avisa.`, `The order of ${buyerName(closing[0].id)} is cancelled and they are told.`, `${buyerName(closing[0].id)} 的订单会取消，并通知对方。`) : c(`Se cancelan los otros ${closing.length} pedidos y se les avisa.`, `The other ${closing.length} orders are cancelled and they are told.`, `另外 ${closing.length} 个订单会取消，并通知对方。`) : undefined}>
                        <div className="flex flex-wrap gap-2">
                            {open.map(o => <ChoiceChip key={o.id} selected={buyer === o.id} onClick={() => setBuyer(o.id)}>{buyerName(o.id)}</ChoiceChip>)}
                            <ChoiceChip selected={buyer === 'other'} onClick={() => setBuyer('other')}>{c('Otra persona', 'Somebody else', '其他人')}</ChoiceChip>
                        </div>
                    </Field>
                )}
                {others.length > 0 && (
                    <div className="space-y-3">
                        <p className="text-sm font-semibold">{c('Avísales a los demás', 'Tell the others', '告诉其他来问的人')}</p>
                        <People people={others} out={out} onOut={setOut} />
                        <textarea value={text} onChange={e => setText(e.target.value)} rows={2} maxLength={2000} aria-label={c('Tu mensaje', 'Your message', '你的消息')} className={inputClass} />
                    </div>
                )}
            </div>
        </Sheet>
    );
};
