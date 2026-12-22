/**
 * Pure helpers for places: labels, the country filter, and the map / navigation links.
 * No network and no imports, so they are shared freely and unit-tested.
 */

export interface Place { name: string; address: string; lat: number; lng: number; /** Town or neighbourhood around it, when known. */ area?: string }

/** A meeting point as stored on an order: a label, plus coordinates when it was picked on the map. */
export interface PlaceValue { label: string; lat?: number | null; lng?: number | null; /** Short name for sentences: "near Coyoacán". */ area?: string }

export const hasCoords = (p?: { lat?: number | null; lng?: number | null } | null): p is { lat: number; lng: number } =>
    !!p && typeof p.lat === 'number' && typeof p.lng === 'number' && Number.isFinite(p.lat) && Number.isFinite(p.lng);

/** "19.43261, -99.13321": a point somebody shared without a name. Nobody reads those. */
export const isBarePoint = (label: string): boolean => /^\D{0,14}-?\d{1,3}\.\d{2,}\s*,\s*-?\d{1,3}\.\d{2,}$/.test(label.trim());

/** Compact "street, neighbourhood, city" from a Nominatim address object. */
export const shortAddress = (a: Record<string, string> | undefined, fallback: string) => {
    if (!a) return fallback;
    const parts = [
        a.road && a.house_number ? `${a.road} ${a.house_number}` : a.road,
        a.suburb || a.neighbourhood || a.quarter,
        a.city || a.town || a.village || a.municipality,
        a.state,
    ].filter(Boolean);
    return parts.length ? parts.join(', ') : fallback;
};

/** The town around an address; in Mexico City, where the city is also the state, the neighbourhood. */
export const townOf = (a: Record<string, string> | undefined): string | undefined => {
    if (!a) return undefined;
    const town = a.city || a.town || a.village || a.municipality;
    const near = a.suburb || a.neighbourhood || a.quarter || a.borough;
    return town && town !== a.state && town !== 'Ciudad de México' ? town : near || town || undefined;
};

/** Short name of a search result: what was searched for, or the town when that was a street. */
export const areaOf = (p: Pick<Place, 'name' | 'address' | 'area'>): string => {
    if (p.area) return p.area;
    const parts = p.address.split(',').map(s => s.trim()).filter(Boolean);
    const street = /\d/.test(p.name) || (parts.length >= 4 && parts[0].toLowerCase().startsWith(p.name.trim().toLowerCase()));
    if (!street || parts.length < 3) return p.name;
    const [near, town, state] = parts.slice(-3);
    return town === state || town === 'Ciudad de México' ? near : town;
};

/** One line for a place: the address alone when it already starts with the name. */
export const placeLabel = (p: Pick<Place, 'name' | 'address'>) => {
    const name = p.name.trim();
    const address = p.address.trim();
    if (!address) return name;
    if (!name || address.toLowerCase().startsWith(name.toLowerCase())) return address;
    return `${name} — ${address}`;
};

/** App region → country filter for the place search (`any` = worldwide). */
export const searchCountry = (code?: string | null) => (code && /^[A-Za-z]{2}$/.test(code) && code.toUpperCase() !== 'EU' ? code.toLowerCase() : 'any');

// ---------- map & navigation links ----------

/** OpenStreetMap embed centred on the point with a marker (roughly 1.5 km across). */
export const mapEmbedUrl = (lat: number, lng: number) =>
    `https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.008},${lat - 0.005},${lng + 0.008},${lat + 0.005}&layer=mapnik&marker=${lat},${lng}`;

export const mapPointUrl = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`;
export const directionsUrl = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
/** For a meeting point that is only text (no pin): a map search for that text. */
export const mapSearchUrl = (query: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

/** Best "open in maps" link for a stored meeting point. */
export const openInMapsUrl = (p: PlaceValue) => (hasCoords(p) ? mapPointUrl(p.lat, p.lng) : mapSearchUrl(p.label));
