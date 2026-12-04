import React, { useEffect, useState } from 'react';
import { Plus, Loader2, Trash2, Pencil, CheckCircle2, MapPin } from 'lucide-react';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { useLanguage } from '@/i18n';
import { Chip, IconButton } from '@/components/ui/primitives';
import { ConfirmSheet } from '@/components/ui/Sheet';
import { AddressForm } from './AddressForm';

interface Address {
    id: string;
    recipient_name: string;
    phone_number: string;
    street_address: string;
    city: string;
    state: string;
    zip_code: string;
    country: string;
    is_default: boolean;
}

interface AddressListProps {
    onSelect?: (address: Address) => void;
    selectedId?: string;
    selectable?: boolean;
}

/** The signed-in user's shipping addresses: pick one (checkout), add, edit, delete. */
export const AddressList: React.FC<AddressListProps> = ({ onSelect, selectedId, selectable = false }) => {
    const { t } = useLanguage();
    const [addresses, setAddresses] = useState<Address[]>([]);
    const [loading, setLoading] = useState(true);
    const [isAdding, setIsAdding] = useState(false);
    const [editingAddress, setEditingAddress] = useState<Address | null>(null);
    const [deleting, setDeleting] = useState<Address | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const fetchAddresses = async () => {
        try {
            const data = await api.get<{ addresses: Address[] }>('/api/users/addresses', { auth: 'required' });
            setAddresses(data.addresses);
            // In checkout, start with the default address selected.
            if (selectable && !selectedId && data.addresses.length > 0) {
                onSelect?.(data.addresses.find(a => a.is_default) || data.addresses[0]);
            }
        } catch (error) {
            console.error('Failed to load addresses', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAddresses();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleSave = async (data: any) => {
        try {
            if (editingAddress) {
                await api.put(`/api/users/addresses/${editingAddress.id}`, data, { auth: 'required' });
            } else {
                await api.post('/api/users/addresses', data, { auth: 'required' });
            }
            await fetchAddresses();
            setIsAdding(false);
            setEditingAddress(null);
            notify.success(t('address.saved'));
        } catch (error) {
            notify.fromError(error, t('address.save_failed'));
        }
    };

    const confirmDelete = async () => {
        if (!deleting) return;
        setIsDeleting(true);
        try {
            await api.delete(`/api/users/addresses/${deleting.id}`, { auth: 'required' });
            const rest = addresses.filter(a => a.id !== deleting.id);
            setAddresses(rest);
            // The selected address is gone: fall back to another one so checkout never holds a deleted id.
            if (selectedId === deleting.id && onSelect && rest.length > 0) onSelect(rest.find(a => a.is_default) || rest[0]);
            notify.success(t('address.deleted'));
            setDeleting(null);
        } catch (error) {
            notify.fromError(error, t('address.delete_failed'));
        } finally {
            setIsDeleting(false);
        }
    };

    if (loading) return <div className="p-4 flex justify-center"><Loader2 className="animate-spin text-brand-600" /></div>;

    if (isAdding || editingAddress) {
        return (
            <div className="bg-gray-50 p-4 rounded-xl border border-gray-200">
                <h3 className="font-bold text-gray-900 mb-4">{editingAddress ? t('address.edit') : t('address.add')}</h3>
                <AddressForm initialData={editingAddress} onSubmit={handleSave} onCancel={() => { setIsAdding(false); setEditingAddress(null); }} />
            </div>
        );
    }

    return (
        <div className="space-y-3">
            {addresses.map(addr => {
                const selected = selectable && selectedId === addr.id;
                const body = (
                    <>
                        <span className={`mt-0.5 flex-shrink-0 ${selected ? 'text-brand-600' : 'text-gray-400'}`}>
                            {selected ? <CheckCircle2 size={20} /> : <MapPin size={20} />}
                        </span>
                        <span className="min-w-0 flex-1 text-left">
                            <span className="flex items-center gap-2 flex-wrap font-bold text-gray-900">
                                {addr.recipient_name}
                                <span className="text-gray-500 font-normal text-sm tabular-nums">{addr.phone_number}</span>
                                {addr.is_default && <Chip tone="neutral">{t('address.default_badge')}</Chip>}
                            </span>
                            <span className="block text-sm text-gray-600 mt-0.5 break-words">{addr.street_address}</span>
                            <span className="block text-sm text-gray-500">{addr.city}, {addr.state} {addr.zip_code}</span>
                        </span>
                    </>
                );
                return (
                    <div key={addr.id} className={`flex items-start gap-1 rounded-xl border p-2 transition-colors ${selected ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-gray-200 bg-white'}`}>
                        {selectable ? (
                            <button type="button" aria-pressed={selected} onClick={() => onSelect?.(addr)} className="flex flex-1 min-w-0 items-start gap-3 rounded-lg p-2 hover:bg-gray-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                {body}
                            </button>
                        ) : (
                            <div className="flex flex-1 min-w-0 items-start gap-3 p-2">{body}</div>
                        )}
                        <div className="flex flex-shrink-0">
                            <IconButton size="sm" aria-label={t('address.edit')} title={t('address.edit')} onClick={() => setEditingAddress(addr)}><Pencil size={16} /></IconButton>
                            <IconButton size="sm" aria-label={t('address.delete')} title={t('address.delete')} onClick={() => setDeleting(addr)}><Trash2 size={16} /></IconButton>
                        </div>
                    </div>
                );
            })}

            <button
                type="button"
                onClick={() => setIsAdding(true)}
                className="w-full min-h-[48px] border-2 border-dashed border-gray-300 rounded-xl text-gray-600 font-bold hover:border-brand-400 hover:text-brand-700 hover:bg-brand-50 transition-colors flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
            >
                <Plus size={20} />
                {t('address.add')}
            </button>

            <ConfirmSheet
                open={!!deleting}
                onClose={() => setDeleting(null)}
                onConfirm={confirmDelete}
                title={t('address.delete_confirm')}
                description={deleting ? `${deleting.street_address}, ${deleting.city}` : undefined}
                confirmLabel={t('address.delete')}
                cancelLabel={t('common.cancel')}
                destructive
                busy={isDeleting}
                icon={<Trash2 size={18} />}
            />
        </div>
    );
};
