import { hasCoords, type PlaceValue } from './mapLinks';

const key = 'descu.area.v1';

// Use the same precision as product search for filtering, display and session restore.
export function approxArea(value: PlaceValue | null) {
    if (!hasCoords(value) || Math.abs(value.lat) > 90 || Math.abs(value.lng) > 180) return null;
    const lat = Math.round(value.lat * 100) / 100;
    const lng = Math.round(value.lng * 100) / 100;
    return lat === 0 && lng === 0 ? null : { lat, lng };
}

export function restoreArea(region: string, unnamed: string): PlaceValue | null {
    try {
        const stored = JSON.parse(sessionStorage.getItem(key) || 'null');
        const point = stored?.region === region && approxArea(stored);
        const area = typeof stored?.area === 'string' ? stored.area.trim().slice(0, 60) : '';
        return point ? { ...point, label: area || unnamed, ...(area ? { area } : {}) } : null;
    } catch {
        return null;
    }
}

export function rememberArea(region: string, value: PlaceValue | null) {
    try {
        const point = approxArea(value);
        // The town's name is as rough as the point; the full address stays out of storage.
        if (point) sessionStorage.setItem(key, JSON.stringify({ region, ...point, ...(value?.area ? { area: value.area } : {}) }));
        else sessionStorage.removeItem(key);
    } catch {
        // Browsing still works when the browser blocks storage.
    }
}
