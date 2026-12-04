import React, { useEffect, useState } from 'react';
import { Truck } from 'lucide-react';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { useLanguage } from '@/i18n';
import { Sheet } from '@/components/ui/Sheet';
import { Button, Field, inputClass } from '@/components/ui/primitives';

interface ShipmentModalProps {
    isOpen: boolean;
    onClose: () => void;
    orderId: string;
    onSuccess: () => void;
}

/** Carriers offered to sellers in Mexico; the stored value is the carrier's own name. */
const CARRIERS = ['Estafeta', 'DHL', 'FedEx', 'Paquetexpress', 'Redpack', 'UPS', 'Correos de México'] as const;
const OTHER = 'Other';

/** Seller marks an order as shipped with carrier and tracking number. */
export const ShipmentModal: React.FC<ShipmentModalProps> = ({ isOpen, onClose, orderId, onSuccess }) => {
    const { t } = useLanguage();
    const [carrier, setCarrier] = useState('');
    const [trackingNumber, setTrackingNumber] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (isOpen) { setCarrier(''); setTrackingNumber(''); }
    }, [isOpen, orderId]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            await api.post('/api/orders/ship', { orderId, carrier, trackingNumber: trackingNumber.trim() }, { auth: 'required' });
            notify.success(t('ship.saved'));
            onSuccess();
            onClose();
        } catch (error) {
            notify.fromError(error, t('ship.save_failed'));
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
            title={<span className="flex items-center gap-2"><Truck size={20} className="text-brand-600" />{t('ship.title')}</span>}
        >
            <form onSubmit={submit} className="space-y-4 pb-2">
                <Field label={t('ship.carrier')} htmlFor="ship-carrier">
                    <select id="ship-carrier" value={carrier} onChange={e => setCarrier(e.target.value)} className={inputClass} required>
                        <option value="">{t('ship.carrier_select')}</option>
                        {CARRIERS.map(c => <option key={c} value={c}>{c}</option>)}
                        <option value={OTHER}>{t('ship.carrier_other')}</option>
                    </select>
                </Field>

                <Field label={t('ship.tracking')} htmlFor="ship-tracking" hint={t('ship.tracking_hint')}>
                    <input
                        id="ship-tracking"
                        type="text"
                        value={trackingNumber}
                        onChange={e => setTrackingNumber(e.target.value)}
                        className={`${inputClass} font-mono`}
                        autoCapitalize="characters"
                        autoComplete="off"
                        maxLength={100}
                        required
                    />
                </Field>

                <Button type="submit" block size="lg" loading={loading} disabled={!carrier || !trackingNumber.trim()} icon={<Truck size={18} />}>{t('ship.confirm')}</Button>
            </form>
        </Sheet>
    );
};
