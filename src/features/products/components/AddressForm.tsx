import React, { useState } from 'react';
import { useLanguage } from '@/i18n';
import { Button, Field, inputClass } from '@/components/ui/primitives';

interface AddressFormProps {
    initialData?: any;
    onSubmit: (data: any) => Promise<void>;
    onCancel: () => void;
}

/** Where a parcel goes (new or edit). Shipping is paid in pesos and works within Mexico, so there is no country to choose. */
export const AddressForm: React.FC<AddressFormProps> = ({ initialData, onSubmit, onCancel }) => {
    const { t } = useLanguage();
    const [formData, setFormData] = useState({
        recipient_name: initialData?.recipient_name || '',
        phone_number: initialData?.phone_number || '',
        street_address: initialData?.street_address || '',
        city: initialData?.city || '',
        state: initialData?.state || '',
        zip_code: initialData?.zip_code || '',
        country: 'MX',
        is_default: initialData?.is_default || false,
    });
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            await onSubmit(formData);
        } finally {
            setLoading(false);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value, type } = e.target;
        const { checked } = e.target;
        setFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    };

    const text = (name: keyof typeof formData, autoComplete: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
        <input id={`addr-${name}`} name={name} type="text" required value={String(formData[name])} onChange={handleChange} autoComplete={autoComplete} className={inputClass} {...extra} />
    );

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label={t('address.name')} htmlFor="addr-recipient_name">{text('recipient_name', 'name')}</Field>
                <Field label={t('address.phone')} htmlFor="addr-phone_number">{text('phone_number', 'tel', { type: 'tel', inputMode: 'tel', minLength: 10, placeholder: '55 1234 5678' })}</Field>
            </div>

            <Field label={t('address.street')} htmlFor="addr-street_address" hint={t('address.street_hint')}>{text('street_address', 'street-address')}</Field>

            <div className="grid grid-cols-2 gap-4">
                <Field label={t('address.city')} htmlFor="addr-city">{text('city', 'address-level2')}</Field>
                <Field label={t('address.state')} htmlFor="addr-state">{text('state', 'address-level1')}</Field>
            </div>

            <Field label={t('address.zip')} htmlFor="addr-zip_code">{text('zip_code', 'postal-code', { inputMode: 'numeric', pattern: '\\d{5}', maxLength: 5, placeholder: '03100' })}</Field>

            <label htmlFor="addr-is_default" className="flex items-center gap-2.5 min-h-[44px] text-sm text-gray-700 cursor-pointer">
                <input type="checkbox" id="addr-is_default" name="is_default" checked={formData.is_default} onChange={handleChange} className="h-5 w-5 accent-brand-600" />
                {t('address.default')}
            </label>

            <div className="grid grid-cols-2 gap-3 pt-1">
                <Button type="button" variant="secondary" size="lg" onClick={onCancel}>{t('common.cancel')}</Button>
                <Button type="submit" size="lg" loading={loading}>{t('address.save')}</Button>
            </div>
        </form>
    );
};
