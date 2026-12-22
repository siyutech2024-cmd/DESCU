import { useCallback, useSyncExternalStore } from 'react';

export const useMediaQuery = (query: string): boolean =>
    useSyncExternalStore(
        useCallback((listener) => {
            const media = window.matchMedia(query);
            media.addEventListener('change', listener);
            return () => media.removeEventListener('change', listener);
        }, [query]),
        () => window.matchMedia(query).matches,
        () => false,
    );
