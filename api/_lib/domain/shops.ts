/** Shared by the API and the web app; no dependencies so it stays out of the bundle's way. */
export const SHOP_TYPES = ['abarrotes', 'papeleria', 'regalos', 'fiestas', 'jugueteria', 'belleza', 'ropa', 'hogar', 'celulares', 'mascotas', 'ferreteria', 'mercado'] as const;
export type ShopType = typeof SHOP_TYPES[number];

export interface PriceTier { min: number; price: number }
