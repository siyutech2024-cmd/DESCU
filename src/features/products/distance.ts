// A valid great-circle distance cannot exceed half the circumference of Earth.
export const isMeaningfulDistance = (km: number | undefined): km is number =>
    typeof km === 'number' && Number.isFinite(km) && km >= 0 && km <= Math.PI * 6371 + 0.1;

/** Listing coordinates are approximate. Do not imply metre-level accuracy. */
export const formatDistance = (km: number): string => {
    return km < 1 ? '< 1 km' : `≈ ${Math.round(km)} km`;
};
