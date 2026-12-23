import { api } from '@/lib/api/client';

/**
 * Places and maps for the app, in one spot: search, "where am I", and the map / navigation links.
 * Addresses and search go through our own API (which proxies OpenStreetMap and caches the
 * answers); the map itself is OpenStreetMap's embeddable view; navigation opens Google Maps.
 * None of it needs an API key.
 */

import { hasCoords, shortAddress, townOf, type Place } from './mapLinks';

export * from './mapLinks';

const round = (n: number, decimals: number) => {
    const f = 10 ** decimals;
    return Math.round(n * f) / f;
};

export interface SearchOptions { lang?: string; country?: string; near?: { lat: number; lng: number } | null }

export const searchPlaces = (query: string, { lang, country, near }: SearchOptions = {}) =>
    api.get<Place[]>('/api/location/search', {
        params: {
            // Normalised so the same search from different people is one cached request.
            q: query.trim().replace(/\s+/g, ' ').toLowerCase(),
            lang,
            country,
            near: near && hasCoords(near) ? `${round(near.lat, 1)},${round(near.lng, 1)}` : undefined,
        },
    });

/** Coordinates → a named place. Falls back to the bare coordinates when the lookup fails. */
export const describePosition = async (lat: number, lng: number, fallbackName: string): Promise<Place> => {
    let address = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    let name = fallbackName;
    let area: string | undefined;
    try {
        // The lookup is rounded (~11 m) so it can be cached; the pin keeps the exact position.
        const data = await api.get<{ address?: Record<string, string> }>('/api/location/reverse', { params: { lat: round(lat, 4), lon: round(lng, 4) } });
        address = shortAddress(data.address, address);
        if (data.address?.road) name = data.address.road;
        area = townOf(data.address);
    } catch { /* keep coordinates */ }
    return { name, address, lat, lng, ...(area ? { area } : {}) };
};

/**
 * Current device position as a place. Rejects with `unsupported` or `denied`.
 * `precise`: for a meeting point. Distances are measured from a rough point, which any recent position gives.
 */
export const currentPlace = (fallbackName: string, precise = true): Promise<Place> =>
    new Promise((resolve, reject) => {
        if (!navigator.geolocation) { reject(new Error('unsupported')); return; }
        navigator.geolocation.getCurrentPosition(
            ({ coords }) => { describePosition(coords.latitude, coords.longitude, fallbackName).then(resolve); },
            () => reject(new Error('denied')),
            precise ? { enableHighAccuracy: true, timeout: 10_000 } : { timeout: 10_000, maximumAge: 10 * 60_000 },
        );
    });
