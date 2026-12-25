import React, { useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import type { Order } from '@/types';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { compressImage, uploadChatImage } from '@/services/chatImageUpload';
import { Sheet } from '@/components/ui/Sheet';
import { Button, ChoiceChip, Field, inputClass } from '@/components/ui/primitives';

const MOST = 6;

/** Something went wrong with an order: what, in words and pictures. The money of an online order stays on hold until it is settled. */
export const DisputeModal: React.FC<{ order: Order; userId: string; onClose: () => void; onSuccess: () => void }> = ({ order, userId, onClose, onSuccess }) => {
    const { t } = useLanguage();
    const c = useCopy();
    const buying = order.buyer_id === userId, online = order.payment_method === 'online', ships = order.order_type === 'shipping';
    /** The code is what support reads; the words are for whoever chooses. */
    const reasons: [string, string][] = buying ? [
        ['not_received', t('dispute.reason.not_received')],
        ['not_as_described', t('dispute.reason.not_as_described')],
        ['damaged', ships ? t('dispute.reason.damaged') : c('Está dañado', 'It is damaged', '东西是坏的')],
        ['other', t('dispute.reason.other')],
    ] : [
        ...(online ? [] : [['not_paid', c('No me pagó', 'They did not pay', '没付钱')] as [string, string]]),
        ...(ships ? [] : [['no_show', c('No llegó a la cita', 'They did not show up', '没来见面')] as [string, string]]),
        ['wrong_claim', c('No es cierto lo que dice', 'What they say is not true', '对方说的不属实')],
        ['other', t('dispute.reason.other')],
    ];
    const [reason, setReason] = useState<string | null>(null);
    const [text, setText] = useState('');
    const [photos, setPhotos] = useState<string[]>([]);
    const [adding, setAdding] = useState(false);
    const [busy, setBusy] = useState(false);
    const file = useRef<HTMLInputElement>(null);

    const add = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const chosen = Array.from(e.target.files ?? []).slice(0, MOST - photos.length);
        e.target.value = '';
        if (chosen.length === 0) return;
        setAdding(true);
        try {
            for (const one of chosen) {
                const { url } = await uploadChatImage(await compressImage(one, 1600, 1600, 0.8), userId);
                setPhotos(p => [...p, url]);
            }
        } catch {
            notify.error(t('toast.upload_failed'));
        } finally {
            setAdding(false);
        }
    };
    const submit = async () => {
        setBusy(true);
        try {
            await api.post('/api/disputes', { orderId: order.id, reason, description: text.trim(), ...(photos.length > 0 ? { photos } : {}) }, { auth: 'required' });
            notify.success(c('Reporte enviado. Te avisamos aquí en cuanto lo revisemos.', 'Report sent. You hear from us here once we have looked into it.', '已提交，核实后会在这里通知你。'));
            onSuccess();
            onClose();
        } catch (error) {
            notify.fromError(error, t('dispute.send_failed'));
            setBusy(false);
        }
    };

    return (
        <Sheet
            open onClose={onClose} variant="bottom" size="md" layer="modal-top" dismissible={!busy && !adding}
            title={t('dispute.title')} closeLabel={t('modal.close')}
            footer={<Button block size="lg" loading={busy} disabled={!reason || !text.trim() || adding} onClick={submit}>{t('dispute.submit')}</Button>}
        >
            <div className="space-y-5">
                <div role="group" aria-label={t('dispute.reason')} className="flex flex-wrap gap-2">
                    {reasons.map(([code, label]) => <ChoiceChip key={code} selected={reason === code} onClick={() => setReason(code)}>{label}</ChoiceChip>)}
                </div>
                <Field label={t('dispute.description')} htmlFor="dispute-description">
                    <textarea id="dispute-description" value={text} onChange={e => setText(e.target.value)} rows={4} maxLength={2000} className={inputClass} placeholder={t('dispute.description_placeholder')} />
                </Field>
                <div>
                    <p className="text-sm font-semibold">{c('Fotos', 'Pictures', '照片')} <span className="font-normal text-gray-600">{c('(ayudan mucho)', '(they help a lot)', '（很有帮助）')}</span></p>
                    <div className="mt-2 flex flex-wrap gap-2.5">
                        {photos.map(url => (
                            <span key={url} className="relative h-20 w-20">
                                <img src={url} alt="" className="h-full w-full rounded-2xl bg-gray-100 object-cover" />
                                <button type="button" aria-label={c('Quitar foto', 'Remove picture', '移除照片')} onClick={() => setPhotos(p => p.filter(x => x !== url))} className="absolute -right-2 -top-2 grid h-8 w-8 place-items-center rounded-full bg-gray-900 text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><X size={15} aria-hidden="true" /></button>
                            </span>
                        ))}
                        {photos.length < MOST && (
                            <button type="button" disabled={adding} onClick={() => file.current?.click()} aria-label={c('Agregar fotos', 'Add pictures', '添加照片')} className="grid h-20 w-20 place-items-center rounded-2xl border-[1.5px] border-dashed border-gray-400 text-gray-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:animate-pulse">
                                <ImagePlus size={22} aria-hidden="true" />
                            </button>
                        )}
                        <input ref={file} type="file" accept="image/*" multiple className="hidden" tabIndex={-1} aria-hidden="true" onChange={add} />
                    </div>
                </div>
                <p className="text-[13px] leading-[19px] text-gray-600">{online
                    ? c('El pago queda guardado hasta que lo resolvamos.', 'The payment stays on hold until we settle it.', '核实清楚之前，钱先由平台保管。')
                    : c('El efectivo no pasa por DESCU: podemos cerrar el pedido y tomar medidas con la cuenta, pero no devolver el dinero.', 'Cash does not go through DESCU: we can close the order and act on the account, but not return the money.', '现金不经过平台：我们可以关闭订单、处理对方账号，但没办法退钱。')}</p>
            </div>
        </Sheet>
    );
};
