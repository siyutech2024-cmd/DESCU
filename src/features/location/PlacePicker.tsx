import React, { useState } from 'react';
import { MapPin, LocateFixed, Search, ExternalLink, Pencil } from 'lucide-react';
import { useLanguage } from '@/i18n';
import { notify } from '@/lib/toast';
import { Button, inputClass } from '@/components/ui/primitives';
import { MapPreview } from './MapPreview';
import { currentPlace, hasCoords, mapSearchUrl, placeLabel, searchPlaces, type Place, type PlaceValue } from './places';

interface PlacePickerProps {
    value: PlaceValue | null;
    onChange: (value: PlaceValue | null) => void;
    /** Country filter for the search (see `searchCountry`). */
    country?: string;
    /** Rank places around this point first (e.g. where the item is). */
    near?: { lat: number; lng: number } | null;
    inputId?: string;
    requirePin?: boolean;
}

/**
 * Choose a meeting point: search for a place, use the device position, or keep the typed text
 * as it is. A chosen place shows on a real map; typed text is kept without a pin.
 */
export const PlacePicker: React.FC<PlacePickerProps> = ({ value, onChange, country, near, inputId,requirePin }) => {
    const { t, language } = useLanguage();
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<Place[] | null>(null);
    const [isSearching, setIsSearching] = useState(false);
    const [isLocating, setIsLocating] = useState(false);

    const typed = query.trim();

    const choose = (next: PlaceValue) => {
        onChange(next);
        setResults(null);
        setQuery('');
    };

    const search = async () => {
        if (typed.length < 2) return;
        setIsSearching(true);
        try {
            setResults(await searchPlaces(typed, { lang: language, country, near }));
        } catch {
            // The map service is down or slow: the typed text can still be used as the place.
            setResults([]);
        } finally {
            setIsSearching(false);
        }
    };

    const useCurrent = async () => {
        setIsLocating(true);
        try {
            const p = await currentPlace(t('location.current_name'));
            choose({ label: placeLabel(p), lat: p.lat, lng: p.lng });
        } catch (e) {
            notify.error(t((e as Error).message === 'unsupported' ? 'location.geo_unsupported' : 'location.geo_denied'));
        } finally {
            setIsLocating(false);
        }
    };

    if (value) {
        return (
            <div className="rounded-xl border border-gray-200 overflow-hidden">
                {hasCoords(value) && <MapPreview lat={value.lat} lng={value.lng} heightClass="h-40" className="rounded-none border-0 border-b border-gray-100" />}
                <div className="flex items-start gap-3 p-3">
                    <MapPin size={18} className="text-brand-600 mt-0.5 flex-shrink-0" />
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-gray-900 break-words">{value.label}</p>
                        {!hasCoords(value) && (
                            <a href={mapSearchUrl(value.label)} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
                                <ExternalLink size={12} />{t('location.open_maps')}
                            </a>
                        )}
                    </div>
                    <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => { setQuery(hasCoords(value) ? '' : value.label); onChange(null); }}>
                        {t('location.change')}
                    </Button>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-3">
            <div className="flex gap-2">
                <input
                    id={inputId}
                    type="search"
                    enterKeyHint="search"
                    value={query}
                    onChange={e => { setQuery(e.target.value); setResults(null); }}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search(); } }}
                    placeholder={t('meetup.place_search_placeholder')}
                    className={inputClass}
                    maxLength={120}
                />
                <Button variant="subtle" size="lg" aria-label={t('meetup.place_search')} disabled={typed.length < 2} loading={isSearching} icon={<Search size={18} />} className="px-4" onClick={search} />
            </div>

            {results && (
                <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100 overflow-hidden">
                    {results.map((r, i) => (
                        <li key={`${r.lat}-${r.lng}-${i}`}>
                            <button type="button" onClick={() => choose({ label: placeLabel(r), lat: r.lat, lng: r.lng })} className="w-full flex items-start gap-3 px-3 py-2.5 text-left hover:bg-gray-50 focus:outline-none focus-visible:bg-brand-50 transition-colors">
                                <MapPin size={16} className="mt-0.5 flex-shrink-0 text-gray-400" />
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-bold text-gray-900 truncate">{r.name}</span>
                                    <span className="block text-xs text-gray-500 truncate">{r.address}</span>
                                </span>
                            </button>
                        </li>
                    ))}
                    {results.length === 0 && <li className="px-3 py-2.5 text-xs text-gray-500">{t('meetup.place_no_results')}</li>}
                    {typed && !requirePin && (
                        <li>
                            <button type="button" onClick={() => choose({ label: typed })} className="w-full flex items-start gap-3 px-3 py-2.5 text-left hover:bg-gray-50 focus:outline-none focus-visible:bg-brand-50 transition-colors">
                                <Pencil size={16} className="mt-0.5 flex-shrink-0 text-gray-400" />
                                <span className="min-w-0 flex-1 text-sm text-gray-700 break-words">{t('meetup.place_use_text').replace('{0}', typed)}</span>
                            </button>
                        </li>
                    )}
                </ul>
            )}

            <Button block variant="secondary" onClick={useCurrent} loading={isLocating} icon={<LocateFixed size={16} />}>
                {t('location.current')}
            </Button>
        </div>
    );
};
