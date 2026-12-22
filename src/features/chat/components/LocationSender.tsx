import React, { useState } from 'react';
import { MapPin, LocateFixed, Search, Loader2, Check } from 'lucide-react';
import { sendRichMessage } from '@/services/chatService';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { currentPlace, searchCountry, searchPlaces, type Place } from '@/features/location/places';
import { notify } from '@/lib/toast';
import { Sheet } from '@/components/ui/Sheet';
import { Button, inputClass } from '@/components/ui/primitives';

interface LocationSenderProps {
    open: boolean;
    conversationId: string;
    onSent?: () => void;
    onClose: () => void;
}

/** Bottom sheet to share a meeting point: current position or a searched place. */
export const LocationSender: React.FC<LocationSenderProps> = ({ open, conversationId, onSent, onClose }) => {
    const { t, language } = useLanguage();
    const { region } = useRegion();
    const [isLocating, setIsLocating] = useState(false);
    const [isSearching, setIsSearching] = useState(false);
    const [isSending, setIsSending] = useState(false);
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<Place[]>([]);
    const [selected, setSelected] = useState<Place | null>(null);

    const reset = () => { setQuery(''); setResults([]); setSelected(null); };
    const close = () => { reset(); onClose(); };

    const useCurrentLocation = async () => {
        setIsLocating(true);
        try {
            setSelected(await currentPlace(t('location.current_name')));
            setResults([]);
        } catch (e) {
            notify.error(t((e as Error).message === 'unsupported' ? 'location.geo_unsupported' : 'location.geo_denied'));
        } finally {
            setIsLocating(false);
        }
    };

    const search = async () => {
        const q = query.trim();
        if (q.length < 2) return;
        setIsSearching(true);
        try {
            const rows = await searchPlaces(q, { lang: language, country: searchCountry(region) });
            setResults(rows);
            if (rows.length === 0) notify.info(t('location.not_found'));
        } catch {
            notify.error(t('location.not_found'));
        } finally {
            setIsSearching(false);
        }
    };

    const send = async () => {
        if (!selected) return;
        setIsSending(true);
        try {
            await sendRichMessage(conversationId, 'location', { ...selected }, `${t('location.shared')}: ${selected.name}`);
            reset();
            onSent?.();
        } catch {
            notify.error(t('location.send_failed'));
        } finally {
            setIsSending(false);
        }
    };

    return (
        <Sheet
            open={open}
            onClose={close}
            variant="bottom"
            title={t('location.title')}
            closeLabel={t('modal.close')}
            footer={<Button block size="lg" onClick={send} disabled={!selected} loading={isSending} icon={<MapPin size={18} />}>{t('location.send')}</Button>}
        >
            <div className="space-y-4 pb-2">
                <Button block variant="secondary" size="lg" onClick={useCurrentLocation} loading={isLocating} icon={<LocateFixed size={18} />}>
                    {t('location.current')}
                </Button>

                <div className="flex items-center gap-3 text-[13px] text-gray-500">
                    <span className="flex-1 h-px bg-gray-200" />{t('location.or_search')}<span className="flex-1 h-px bg-gray-200" />
                </div>

                <form className="flex gap-2" onSubmit={e => { e.preventDefault(); search(); }}>
                    <input
                        type="search"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder={t('location.search_placeholder')}
                        className={inputClass}
                        data-autofocus
                    />
                    <Button type="submit" variant="subtle" size="lg" aria-label={t('location.search_placeholder')} disabled={query.trim().length < 2} loading={isSearching} icon={<Search size={18} />} className="px-4" />
                </form>

                {results.length > 0 && (
                    <ul className="divide-y divide-gray-200 overflow-hidden rounded-3xl border border-gray-200">
                        {results.map((r, i) => {
                            const active = selected?.lat === r.lat && selected?.lng === r.lng;
                            return (
                                <li key={`${r.lat}-${r.lng}-${i}`}>
                                    <button type="button" onClick={() => setSelected(r)} className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${active ? 'bg-gray-100' : 'hover:bg-gray-50'}`}>
                                        <MapPin size={16} className={`mt-0.5 flex-shrink-0 ${active ? 'text-gray-900' : 'text-gray-400'}`} />
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-sm font-bold text-gray-900 truncate">{r.name}</span>
                                            <span className="block text-xs text-gray-500 truncate">{r.address}</span>
                                        </span>
                                        {active && <Check size={16} className="mt-0.5 text-gray-900" />}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}

                {selected && (
                    <div className="flex items-start gap-3 rounded-3xl bg-gray-100 p-4">
                        <MapPin size={18} className="mt-0.5 flex-shrink-0 text-gray-900" />
                        <div className="min-w-0">
                            <p className="text-sm font-bold text-gray-900 truncate">{selected.name}</p>
                            <p className="text-xs text-gray-600 leading-relaxed">{selected.address}</p>
                        </div>
                    </div>
                )}
                {!selected && results.length === 0 && (
                    <p className="text-center text-[13px] text-gray-500">{t('location.tip')}</p>
                )}
                {isLocating && !selected && (
                    <p className="flex text-[13px] text-gray-500 items-center justify-center gap-1.5"><Loader2 size={12} className="animate-spin" />{t('list.loading_loc')}</p>
                )}
            </div>
        </Sheet>
    );
};
