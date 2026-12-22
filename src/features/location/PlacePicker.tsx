import React, { useState } from 'react';
import { MapPin, LocateFixed, Search, ExternalLink, Pencil } from 'lucide-react';
import { useLanguage } from '@/i18n';
import { notify } from '@/lib/toast';
import { Button, inputClass } from '@/components/ui/primitives';
import { MapPreview } from './MapPreview';
import { areaOf, currentPlace, hasCoords, mapSearchUrl, placeLabel, searchPlaces, type Place, type PlaceValue } from './places';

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
            choose({ label: placeLabel(p), lat: p.lat, lng: p.lng, area: areaOf(p) });
        } catch (e) {
            notify.error(t((e as Error).message === 'unsupported' ? 'location.geo_unsupported' : 'location.geo_denied'));
        } finally {
            setIsLocating(false);
        }
    };

    if (value) {
        return (
            <div className="overflow-hidden rounded-3xl border border-gray-200">
                {hasCoords(value) && <MapPreview lat={value.lat} lng={value.lng} heightClass="h-40" className="!rounded-none border-0 border-b border-gray-200" />}
                <div className="flex items-center gap-3 p-3 pl-4">
                    <div className="min-w-0 flex-1">
                        <p className="break-words text-[15px] font-semibold text-gray-900">{value.label}</p>
                        {!hasCoords(value) && (
                            <a href={mapSearchUrl(value.label)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-[13px] font-semibold text-brand-700">
                                <ExternalLink size={12} />{t('location.open_maps')}
                            </a>
                        )}
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => { setQuery(hasCoords(value) ? '' : value.label); onChange(null); }}>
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
                <Button aria-label={t('meetup.place_search')} disabled={typed.length < 2} loading={isSearching} icon={isSearching ? undefined : <Search size={18} />} className="!h-[50px] !w-[50px] flex-shrink-0 !px-0" onClick={search} />
            </div>

            {results && (
                <ul className="divide-y divide-gray-200 overflow-hidden rounded-3xl border border-gray-200">
                    {results.map((r, i) => (
                        <li key={`${r.lat}-${r.lng}-${i}`}>
                            <button type="button" onClick={() => choose({ label: placeLabel(r), lat: r.lat, lng: r.lng, area: areaOf(r) })} className="w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-gray-50 focus:outline-none focus-visible:bg-brand-50 transition-colors">
                                <MapPin size={16} className="mt-0.5 flex-shrink-0 text-gray-400" />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[15px] font-semibold text-gray-900">{r.name}</span>
                                    <span className="block truncate text-[13px] text-gray-500">{r.address}</span>
                                </span>
                            </button>
                        </li>
                    ))}
                    {results.length === 0 && <li className="px-4 py-3 text-sm text-gray-600">{t('meetup.place_no_results')}</li>}
                    {typed && !requirePin && (
                        <li>
                            <button type="button" onClick={() => choose({ label: typed })} className="w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-gray-50 focus:outline-none focus-visible:bg-brand-50 transition-colors">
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
