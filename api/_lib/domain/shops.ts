/** Shared by the API and the web app; no dependencies so it stays out of the bundle's way. */
export const SHOP_TYPES = ['abarrotes', 'papeleria', 'celulares', 'belleza', 'regalos', 'ferreteria', 'ropa', 'mercado'] as const;
export type ShopType = typeof SHOP_TYPES[number];

export const WHOLESALE_CATEGORIES = ['celulares', 'hogar', 'belleza', 'papeleria', 'juguetes', 'herramientas', 'ropa', 'otros'] as const;
export type WholesaleCategory = typeof WHOLESALE_CATEGORIES[number];

export interface PriceTier { min: number; price: number }
