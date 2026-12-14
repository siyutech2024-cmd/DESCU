/**
 * Distances only mean something for a local marketplace. Beyond this the number is noise
 * (a visitor abroad sees "7332.8 km" on every card), so the UI shows the city instead.
 */
export const MAX_MEANINGFUL_DISTANCE_KM = 300;

export const isMeaningfulDistance = (km: number | undefined): km is number =>
    typeof km === 'number' && Number.isFinite(km) && km <= MAX_MEANINGFUL_DISTANCE_KM;

/** Listing coordinates are approximate. Do not imply metre-level accuracy. */
export const formatDistance = (km: number): string => {
    return km < 1 ? '< 1 km' : `≈ ${Math.round(km)} km`;
};
