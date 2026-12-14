import { useState, useMemo, useEffect } from 'react';
import { useCopy } from '@/i18n/useCopy';
import type { PlaceValue } from './mapLinks';
import { approxArea, restoreArea, rememberArea } from './browsingArea';

export interface GeolocationState {
  place: PlaceValue | null;
  setPlace: (p: PlaceValue | null) => void;
}

export const useGeolocation = (region: string) => {
    const c = useCopy();
    const [place, setPlace] = useState<PlaceValue | null>(() =>
        restoreArea(region, c('Zona seleccionada', 'Selected area', '已选区域'))
    );
    useEffect(() => { rememberArea(region, place); }, [region, place]);
    const location = useMemo(() => {
        const point = approxArea(place);
        return point ? { latitude: point.lat, longitude: point.lng } : null;
    }, [place]);
    return { place, setPlace, location };
};
