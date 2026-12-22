
import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { Region, Currency, Language } from '../types';
import { FALLBACK_RATES } from '../../api/_lib/domain/markets';
import { api } from '@/lib/api/client';

interface RegionContextType {
    region: Region;
    setRegion: (region: Region) => void;
    currency: Currency;
    convertPrice: (price: number, fromCurrency: string) => { price: number; currency: Currency };
    formatCurrency: (price: number, currency: string) => string;
}

const RegionContext = createContext<RegionContextType | undefined>(undefined);

// USD-based rates: start from the shared fallback, replaced by the API's daily rates (GET /api/markets).
let EXCHANGE_RATES: Record<string, number> = { ...FALLBACK_RATES };

export interface RegionInfo {
    currency: Currency;
    flag: string;
    /** Short English label (used in compact UI such as the home "deliver to" pill). */
    label: string;
    /** Native / display name shown in region pickers. */
    name: string;
}

export const REGION_CONFIG: Record<Region, RegionInfo> = {
    MX: { currency: 'MXN', flag: '🇲🇽', label: 'Mexico', name: 'México' },
    US: { currency: 'USD', flag: '🇺🇸', label: 'USA', name: 'United States' },
    CN: { currency: 'CNY', flag: '🇨🇳', label: 'China', name: '中国' },
    EU: { currency: 'EUR', flag: '🇪🇺', label: 'Europe', name: 'Europe' },
    JP: { currency: 'JPY', flag: '🇯🇵', label: 'Japan', name: '日本' },
    Global: { currency: 'USD', flag: '🌍', label: 'Global', name: 'Global' },
};

/** Ordered list of selectable regions — the single source for region pickers. */
export const REGIONS: ReadonlyArray<RegionInfo & { code: Region }> = (Object.keys(REGION_CONFIG) as Region[]).map(code => ({
    code,
    ...REGION_CONFIG[code],
}));



/** Language a region maps to when the user actively switches region. */
export const REGION_LANGUAGE: Record<Region, Language> = {
    CN: 'zh',
    US: 'en',
    EU: 'en',
    JP: 'en',
    Global: 'en',
    MX: 'es',
};

export const RegionProvider: React.FC<{ children: ReactNode }> = ({ children }) => {

    const [region, setRegionState] = useState<Region>(() => {
        const saved = localStorage.getItem('app_region') as Region;
        return (saved && REGION_CONFIG[saved]) ? saved : 'MX';
    });

    useEffect(() => {
        localStorage.setItem('app_region', region);
    }, [region]);

    // Daily exchange rates (cached by the CDN); a re-render picks them up.
    const [, setRatesVersion] = useState(0);
    useEffect(() => {
        api.get<{ fx?: { rates?: Record<string, number> } }>('/api/markets')
            .then(d => {
                if (d?.fx?.rates) { EXCHANGE_RATES = { ...EXCHANGE_RATES, ...d.fx.rates }; setRatesVersion(v => v + 1); }
            })
            .catch(() => undefined);
    }, []);

    // Only sync language when the user actively changes the region.
    // The initial mount/hydration must NOT override the persisted `app_language`.
    const setRegion = useCallback((next: Region) => {
        setRegionState(next);

    }, []);

    const currency = REGION_CONFIG[region].currency;

    const convertPrice = (price: number, fromCurrency: string): { price: number; currency: Currency } => {
        const targetCurrency = currency;

        // If same currency, no conversion
        if (fromCurrency === targetCurrency) {
            return { price, currency: targetCurrency };
        }

        // Convert to USD first (Base)
        const fromRate = EXCHANGE_RATES[fromCurrency] || 1;
        const priceInUsd = price / fromRate;

        // Convert to Target
        const toRate = EXCHANGE_RATES[targetCurrency] || 1;
        const finalPrice = priceInUsd * toRate;

        return {
            price: Math.round(finalPrice), // Round to integer for simplicity in MVP
            currency: targetCurrency
        };
    };

    const formatCurrency = (price: number, curr: string) => {
        // MX$250 and MX$232.50, never MX$232.5.
        const whole = Number.isInteger(Math.round(price * 100) / 100);
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: curr,
            minimumFractionDigits: whole ? 0 : 2,
            maximumFractionDigits: whole ? 0 : 2,
        }).format(price);
    };

    return (
        <RegionContext.Provider value={{ region, setRegion, currency, convertPrice, formatCurrency }}>
            {children}
        </RegionContext.Provider>
    );
};

export const useRegion = () => {
    const context = useContext(RegionContext);
    if (!context) {
        throw new Error('useRegion must be used within a RegionProvider');
    }
    return context;
};
