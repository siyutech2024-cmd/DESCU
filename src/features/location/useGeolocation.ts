import { useState } from 'react';
import { hasCoords, type PlaceValue } from './places';

export interface GeolocationState {
  place: PlaceValue | null;
  setPlace: (p: PlaceValue | null) => void;
}

/** A position is only obtained after an explicit selection. Keep browsing location in memory. */
export const useGeolocation = () => {
  const [place, setPlace] = useState<PlaceValue | null>(null);
  return { place, setPlace, location: hasCoords(place) ? { latitude: place.lat, longitude: place.lng } : null };
};
