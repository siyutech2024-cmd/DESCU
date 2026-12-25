/** What the buyer pays for a parcel, in pesos, by its size. The seller gets it along with the price and sends the parcel. */
export const PARCELS = ['s', 'm', 'l'] as const;
export type Parcel = typeof PARCELS[number];
export type ShippingPrices = Record<Parcel, number>;
export const FIRST_PRICES: ShippingPrices = { s: 50, m: 50, l: 50 };

export const isParcel = (v: unknown): v is Parcel => PARCELS.includes(v as Parcel);
/** Prices as they came from the settings or from the server; what makes no sense is left as it was at the start. */
export const readPrices = (raw: Partial<Record<Parcel, unknown>> | null | undefined): ShippingPrices =>
    Object.fromEntries(PARCELS.map(p => {
        const n = Math.round(Number(raw?.[p]) * 100) / 100;
        return [p, raw?.[p] !== '' && raw?.[p] != null && Number.isFinite(n) && n >= 0 && n <= 5000 ? n : FIRST_PRICES[p]];
    })) as ShippingPrices;

let inForce: ShippingPrices = FIRST_PRICES;
/** The prices in force as last heard: the server reads them from the settings, the app asks the server. */
export const shippingPrices = (): ShippingPrices => inForce;
export const setShippingPrices = (p: ShippingPrices): void => { inForce = p; };

/** A listing without a size counts as medium. */
export const shippingFeeFor = (parcel: unknown, prices = inForce): number => prices[isParcel(parcel) ? parcel : 'm'];
/** Asking for the size makes sense only when it changes the price. */
export const sizeMatters = (prices = inForce): boolean => new Set(PARCELS.map(p => prices[p])).size > 1;
export const cheapest = (prices = inForce): number => Math.min(...PARCELS.map(p => prices[p]));
/** How long the carriers usually take inside Mexico, in working days, far places included. */
export const CARRIER_DAYS = { from: 2, to: 6 } as const;
