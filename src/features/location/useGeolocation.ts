import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MeasurePoint } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { getLocationFromIP } from '@/services/locationService';
import { areaOf, currentPlace, placeLabel, type PlaceValue } from './places';
import { approxArea, restoreArea, rememberArea } from './browsingArea';

/** What the connection says: the middle of a city, or null when it names none in this market. */
type ConnectionCity = { name: string; point: MeasurePoint } | null;

/** Whoever already allowed this site to know the position is not asked again. */
const alreadyAllowed = async (): Promise<boolean> => {
    try {
        return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted';
    } catch {
        return false;
    }
};

/**
 * Where distances are measured from.
 *  - `location`: the area the person chose or let the device tell; it also sorts and filters the feed.
 *  - `from`: the same, or else the city of the connection (`rough`), so listings show a distance from the
 *    first visit without asking for anything. It is only shown, never used to sort or to leave things out.
 */
export const useGeolocation = (region: string) => {
    const c = useCopy();
    const [place, setPlaceState] = useState<PlaceValue | null>(() =>
        restoreArea(region, c('Zona seleccionada', 'Selected area', '已选区域'))
    );
    /** Undefined until the connection was looked up. */
    const [looked, setLooked] = useState<{ region: string; city: ConnectionCity }>();
    /** The area was taken away on purpose: do not bring the device's position back by itself. */
    const removed = useRef(false);
    const setPlace = useCallback((p: PlaceValue | null) => { removed.current = p === null; setPlaceState(p); }, []);
    useEffect(() => { rememberArea(region, place); }, [region, place]);

    /** Ask the device. Rejects when it cannot or may not tell. */
    const locate = useCallback(async () => {
        const p = await currentPlace(c('Mi ubicación', 'My location', '我的位置'), false);
        setPlace({ label: placeLabel(p), lat: p.lat, lng: p.lng, area: areaOf(p) });
    }, [c, setPlace]);

    const missing = place === null;
    useEffect(() => {
        if (!missing) return;
        let left = false;
        void (async () => {
            const ip = await getLocationFromIP();
            const here = ip?.country === region;
            // Somebody looking at another country's market is not measured from abroad.
            if (here && !removed.current && await alreadyAllowed() && !left && await locate().then(() => true, () => false)) return;
            if (left) return;
            setLooked({
                region,
                city: here && ip.latitude !== undefined && ip.longitude !== undefined
                    ? { name: ip.city, point: { latitude: ip.latitude, longitude: ip.longitude, rough: true } } : null,
            });
        })();
        return () => { left = true; };
        // `locate` changes with the language only.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [missing, region]);

    const location = useMemo(() => {
        const point = approxArea(place);
        return point ? { latitude: point.lat, longitude: point.lng } : null;
    }, [place]);
    const found = looked?.region === region ? looked : undefined;
    return {
        place, setPlace, location, locate,
        from: location ?? found?.city?.point ?? null,
        /** Set while no area is known: which city distances are measured from, or null for none. */
        rough: location || !found ? undefined : { city: found.city?.name ?? null },
    };
};
export type Geolocation = ReturnType<typeof useGeolocation>;
