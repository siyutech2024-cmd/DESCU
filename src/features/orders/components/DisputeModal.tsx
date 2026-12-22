import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { useLanguage } from '@/i18n';
import { Sheet } from '@/components/ui/Sheet';
import { Button, Field, inputClass } from '@/components/ui/primitives';

interface DisputeModalProps {
    isOpen: boolean;
    onClose: () => void;
    orderId: string;
    onSuccess: () => void;
}

/** Reason codes stored on the dispute; the label shown is translated. */
const REASONS = ['not_received', 'not_as_described', 'damaged', 'other'] as const;

/** Report a problem with an order. The payment stays on hold until the team resolves it. */
export const DisputeModal: React.FC<DisputeModalProps> = ({ isOpen, onClose, orderId, onSuccess }) => {
    const { t } = useLanguage();
    const [reason, setReason] = useState<typeof REASONS[number]>('not_received');
    const [description, setDescription] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (isOpen) { setReason('not_received'); setDescription(''); }
    }, [isOpen, orderId]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            await api.post('/api/disputes', { orderId, reason, description: description.trim() }, { auth: 'required' });
            notify.success(t('dispute.sent'));
            onSuccess();
            onClose();
        } catch (error) {
            notify.fromError(error, t('dispute.send_failed'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <Sheet
            open={isOpen}
            onClose={onClose}
            variant="bottom"
            size="md"
            layer="modal-top"
            closeLabel={t('modal.close')}
            title={t('dispute.title')}
        >
            <form onSubmit={submit} className="space-y-4 pb-2">
                <Field label={t('dispute.reason')} htmlFor="dispute-reason">
                    <select id="dispute-reason" value={reason} onChange={e => setReason(e.target.value as typeof REASONS[number])} className={inputClass}>
                        {REASONS.map(r => <option key={r} value={r}>{t(`dispute.reason.${r}`)}</option>)}
                    </select>
                </Field>

                <Field label={t('dispute.description')} htmlFor="dispute-description">
                    <textarea
                        id="dispute-description"
                        value={description}
                        onChange={e => setDescription(e.target.value)}
                        rows={4}
                        maxLength={2000}
                        required
                        className={inputClass}
                        placeholder={t('dispute.description_placeholder')}
                    />
                </Field>

                <p className="rounded-3xl bg-gray-100 p-4 text-sm leading-5">{t('dispute.note')}</p>

                <Button type="submit" block size="lg" variant="danger" loading={loading} disabled={!description.trim()}>{t('dispute.submit')}</Button>
            </form>
        </Sheet>
    );
};
