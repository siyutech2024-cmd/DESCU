import { useCopy } from '@/i18n/useCopy';
import React, { useEffect, useState } from 'react';
import { MapPin, Clock, ShieldCheck } from 'lucide-react';
import { Order } from '@/types';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { Sheet } from '@/components/ui/Sheet';
import { Button, Field, inputClass } from '@/components/ui/primitives';
import { PlacePicker } from '@/features/location/PlacePicker';
import { hasCoords, searchCountry, type PlaceValue } from '@/features/location/places';
import { toLocalInputValue } from '@/lib/datetime';

interface MeetupArrangementModalProps {
    isOpen: boolean;
    onClose: () => void;
    order: Order;
    draft?: {location?:string; datetime?:string};
    onSuccess: () => void;
}

const placeOfOrder = (order: Order): PlaceValue | null =>
    order.meetup_location ? { label: order.meetup_location, lat: order.meetup_location_lat ?? null, lng: order.meetup_location_lng ?? null } : null;

/** Set (or change) where and when buyer and seller meet for an in-person order. */
export const MeetupArrangementModal: React.FC<MeetupArrangementModalProps> = ({ isOpen, onClose, order, draft, onSuccess }) => {
    const { t } = useLanguage();
    const c = useCopy();
    const { region } = useRegion();
    const [place, setPlace] = useState<PlaceValue | null>(placeOfOrder(order));
    const [time, setTime] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        setPlace(order.meetup_location ? {label:order.meetup_location,lat:order.meetup_location_lat,lng:order.meetup_location_lng} : draft?.location ? {label:draft.location}: null);
        const saved = new Date(draft?.datetime || order.meetup_time || 0);
        setTime(saved.getTime() > Date.now() ? toLocalInputValue(saved) : '');
    }, [isOpen, order.id, order.meetup_time, order.meetup_location, order.meetup_location_lat, order.meetup_location_lng, draft?.location, draft?.datetime]);

    // Search around where the item is; it is the natural area for the two of them to meet.
    const product = order.product;
    const near = product?.location && Number.isFinite(product.location.latitude) && Number.isFinite(product.location.longitude)
        ? { lat: product.location.latitude, lng: product.location.longitude }
        : null;
    const country = searchCountry(product?.country || region);

    const save = async () => {
        if (!place?.label.trim()) { notify.error(t('meetup.need_place')); return; }
        const when = time ? new Date(time) : null;
        if (!when || Number.isNaN(when.getTime())) { notify.error(t('meetup.alert_datetime')); return; }
        if (when.getTime() < Date.now()) { notify.error(t('meetup.time_past')); return; }

        setIsSaving(true);
        try {
            await api.post(`/api/orders/${order.id}/arrange-meetup`, {
                location: place.label.trim().slice(0, 300),
                time: when.toISOString(),
                ...(hasCoords(place) ? { lat: place.lat, lng: place.lng } : {}),
            }, { auth: 'required' });
            notify.success(c('Propuesta enviada','Proposal sent','已发送约见提议'));
            onSuccess();
            onClose();
        } catch (error) {
            notify.fromError(error, t('meetup.save_failed'));
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Sheet
            open={isOpen}
            onClose={onClose}
            variant="bottom"
            size="md"
            layer="modal-top"
            title={t('meetup.arrange_title')}
            closeLabel={t('modal.close')}
            footer={<Button block size="lg" onClick={save} loading={isSaving} icon={<MapPin size={18} />}>{c('Proponer lugar y hora','Propose place and time','提议时间和地点')}</Button>}
        >
            <div className="space-y-5 pb-2">
                <Field label={<span className="inline-flex items-center gap-1.5"><MapPin size={15} />{t('meetup.location_detail')}</span>} htmlFor="meetup-place">
                    <PlacePicker value={place} onChange={setPlace} country={country} near={near} inputId="meetup-place" />
                </Field>

                <Field label={<span className="inline-flex items-center gap-1.5"><Clock size={15} />{t('meetup.when')}</span>} htmlFor="meetup-time">
                    <input
                        id="meetup-time"
                        type="datetime-local"
                        value={time}
                        min={toLocalInputValue(new Date())}
                        onChange={e => setTime(e.target.value)}
                        className={`${inputClass} tabular-nums`}
                    />
                </Field>

                <div className="flex gap-3 rounded-xl bg-emerald-50 border border-emerald-100 p-3.5 text-sm text-emerald-900 leading-relaxed">
                    <ShieldCheck size={18} className="flex-shrink-0 mt-0.5 text-emerald-600" />
                    <p>{t(order.payment_method === 'cash' ? 'meetup.safety_cash' : 'meetup.safety_online')}</p>
                </div>
            </div>
        </Sheet>
    );
};
