/**
 * Markets: what each region can do. Shared by the API and the app (single source).
 *  - full:    browse, chat, meetup (cash), online card payment with escrow, paid promotion
 *  - meetup:  browse, chat, meetup (cash) — no online payment yet, so no promotion either
 */
export type MarketCode = 'MX' | 'US' | 'CN' | 'EU' | 'JP' | 'Global';
export type MarketCurrency = 'MXN' | 'USD' | 'CNY' | 'EUR' | 'JPY';

export interface Market {
    code: MarketCode;
    currency: MarketCurrency;
    flag: string;
    name: string;
    level: 'full' | 'meetup';
    /** Default map centre when the device location is unknown. */
    center: { lat: number; lng: number };
}

export const MARKETS: Record<MarketCode, Market> = {
    MX: { code: 'MX', currency: 'MXN', flag: '🇲🇽', name: 'México', level: 'full', center: { lat: 19.4326, lng: -99.1332 } },
    US: { code: 'US', currency: 'USD', flag: '🇺🇸', name: 'United States', level: 'meetup', center: { lat: 34.0522, lng: -118.2437 } },
    CN: { code: 'CN', currency: 'CNY', flag: '🇨🇳', name: '中国', level: 'meetup', center: { lat: 31.2304, lng: 121.4737 } },
    EU: { code: 'EU', currency: 'EUR', flag: '🇪🇺', name: 'Europe', level: 'meetup', center: { lat: 40.4168, lng: -3.7038 } },
    JP: { code: 'JP', currency: 'JPY', flag: '🇯🇵', name: '日本', level: 'meetup', center: { lat: 35.6762, lng: 139.6503 } },
    Global: { code: 'Global', currency: 'USD', flag: '🌍', name: 'Global', level: 'meetup', center: { lat: 19.4326, lng: -99.1332 } },
};

/** ISO country → market (anything unlisted in the EU set falls to Global). */
const EU_COUNTRIES = new Set(['ES', 'FR', 'DE', 'IT', 'PT', 'NL', 'BE', 'AT', 'IE', 'FI', 'GR', 'PL', 'SE', 'DK', 'CZ', 'RO', 'HU', 'SK', 'SI', 'HR', 'BG', 'LT', 'LV', 'EE', 'LU', 'MT', 'CY']);
export const marketForCountry = (country: string | null | undefined): MarketCode => {
    const c = String(country ?? '').toUpperCase();
    if (c === 'MX' || c === 'US' || c === 'CN' || c === 'JP') return c;
    if (EU_COUNTRIES.has(c)) return 'EU';
    return 'Global';
};

/** The currency a new listing is priced in: from where it is, never from the request body. */
export const currencyForCountry = (country: string | null | undefined): MarketCurrency => MARKETS[marketForCountry(country)].currency;

/** Fallback USD-based rates used until the daily rates load (and if the rate source is down). */
export const FALLBACK_RATES: Record<MarketCurrency, number> = { USD: 1, MXN: 18.5, CNY: 7.2, EUR: 0.92, JPY: 150 };
