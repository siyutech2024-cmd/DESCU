// A valid great-circle distance cannot exceed half the circumference of Earth.
export const isMeaningfulDistance = (km: number | undefined): km is number =>
    typeof km === 'number' && Number.isFinite(km) && km >= 0 && km <= Math.PI * 6371 + 0.1;

/**
 * Listing coordinates are approximate. Do not imply metre-level accuracy.
 * `rough`: measured from the middle of a city, so only wide steps mean anything.
 */
export const formatDistance = (km: number, rough = false): string => {
    if (!rough) return km < 1 ? '< 1 km' : `≈ ${Math.round(km)} km`;
    const step = km < 50 ? 5 : km < 200 ? 10 : 50;
    return km < 5 ? '< 5 km' : `≈ ${Math.round(km / step) * step} km`;
};

/** The distance as a listing shows it, or '' when it is not known. */
export const distanceOf = (p: { distance?: number; distanceIsRough?: boolean }): string =>
    isMeaningfulDistance(p.distance) ? formatDistance(p.distance, p.distanceIsRough) : '';
