import React from 'react';
import { useLanguage } from '@/i18n';
import { mapEmbedUrl, mapPointUrl } from './places';

interface MapPreviewProps {
    lat: number;
    lng: number;
    /** Tailwind height class of the map. */
    heightClass?: string;
    className?: string;
}

/**
 * A real map of a point (OpenStreetMap) with a marker. The whole preview is one link that
 * opens the point in the maps app, so the embedded map itself never captures scroll or taps.
 */
export const MapPreview: React.FC<MapPreviewProps> = ({ lat, lng, heightClass = 'h-36', className = '' }) => {
    const { t } = useLanguage();
    return (
        <a
            href={mapPointUrl(lat, lng)}
            target="_blank"
            rel="noopener noreferrer"
            title={t('location.click_map')}
            aria-label={t('location.click_map')}
            className={`relative block overflow-hidden rounded-2xl border border-gray-200 bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${className}`}
        >
            <iframe src={mapEmbedUrl(lat, lng)} className={`w-full ${heightClass} border-0 pointer-events-none`} title={t('location.map_preview')} loading="lazy" tabIndex={-1} />
            <span className="absolute inset-0" aria-hidden="true" />
        </a>
    );
};
