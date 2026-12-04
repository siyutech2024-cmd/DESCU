import React, { useState } from 'react';
import { useLanguage } from '@/i18n';
import { Button, Field, inputClass } from '@/components/ui/primitives';

interface AddressFormProps {
    initialData?: any;
    onSubmit: (data: any) => Promise<void>;
    onCancel: () => void;
}

const COUNTRIES = ['MX', 'US', 'CN'] as const;

/** Shipping address (new or edit). */
export const AddressForm: React.FC<AddressFormProps> = ({ initialData, onSubmit, onCancel }) => {
    const { t, language } = useLanguage();
    const [formData, setFormData] = useState({
        recipient_name: initialData?.recipient_name || '',
        phone_number: initialData?.phone_number || '',
        street_address: initialData?.street_address || '',
        city: initialData?.city || '',
        state: initialData?.state || '',
        zip_code: initialData?.zip_code || '',
        country: initialData?.country || 'MX',
        is_default: initialData?.is_default || false,
    });
    const [loading, setLoading] = useState(false);

    const countryNames = (() => {
        try { return new Intl.DisplayNames([language], { type: 'region' }); } catch { return null; }
    })();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            await onSubmit(formData);
        } finally {
            setLoading(false);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        const checked = (e.target as HTMLInputElement).checked;
        setFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    };

    const text = (name: keyof typeof formData, autoComplete: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
        <input id={`addr-${name}`} name={name} type="text" required value={String(formData[name])} onChange={handleChange} autoComplete={autoComplete} className={inputClass} {...extra} />
    );

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label={t('address.name')} htmlFor="addr-recipient_name">{text('recipient_name', 'name')}</Field>
                <Field label={t('address.phone')} htmlFor="addr-phone_number">{text('phone_number', 'tel', { type: 'tel', inputMode: 'tel', placeholder: '+52 55 1234 5678' })}</Field>
            </div>

            <Field label={t('address.street')} htmlFor="addr-street_address" hint={t('address.street_hint')}>{text('street_address', 'street-address')}</Field>

            <div className="grid grid-cols-2 gap-4">
                <Field label={t('address.city')} htmlFor="addr-city">{text('city', 'address-level2')}</Field>
                <Field label={t('address.state')} htmlFor="addr-state">{text('state', 'address-level1')}</Field>
            </div>

            <div className="grid grid-cols-2 gap-4">
                <Field label={t('address.zip')} htmlFor="addr-zip_code">{text('zip_code', 'postal-code', { inputMode: 'numeric' })}</Field>
                <Field label={t('address.country')} htmlFor="addr-country">
                    <select id="addr-country" name="country" value={formData.country} onChange={handleChange} autoComplete="country" className={inputClass}>
                        {COUNTRIES.map(c => <option key={c} value={c}>{countryNames?.of(c) ?? c}</option>)}
                    </select>
                </Field>
            </div>

            <label htmlFor="addr-is_default" className="flex items-center gap-2.5 min-h-[44px] text-sm text-gray-700 cursor-pointer">
                <input type="checkbox" id="addr-is_default" name="is_default" checked={formData.is_default} onChange={handleChange} className="w-5 h-5 text-brand-600 border-gray-300 rounded focus:ring-brand-500" />
                {t('address.default')}
            </label>

            <div className="grid grid-cols-2 gap-3 pt-1">
                <Button type="button" variant="secondary" size="lg" onClick={onCancel}>{t('common.cancel')}</Button>
                <Button type="submit" size="lg" loading={loading}>{t('address.save')}</Button>
            </div>
        </form>
    );
};
