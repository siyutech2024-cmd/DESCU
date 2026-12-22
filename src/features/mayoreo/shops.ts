import type { Language } from '@/types';
import { SHOP_TYPES, type ShopType, type WholesaleCategory } from '../../../api/_lib/domain/shops';

export type { ShopType, WholesaleCategory };
export const SHOPS: readonly ShopType[] = SHOP_TYPES;

const SHOP: Record<ShopType, Record<Language, string>> = {
    abarrotes: { es: 'abarrotes', en: 'corner shop', zh: '杂货店' },
    papeleria: { es: 'papelería', en: 'stationery shop', zh: '文具店' },
    celulares: { es: 'local de celulares', en: 'phone shop', zh: '手机店' },
    belleza: { es: 'estética', en: 'beauty shop', zh: '美容店' },
    regalos: { es: 'tienda de regalos', en: 'gift shop', zh: '礼品店' },
    ferreteria: { es: 'ferretería', en: 'hardware shop', zh: '五金店' },
    ropa: { es: 'tienda de ropa', en: 'clothes shop', zh: '服装店' },
    mercado: { es: 'puesto', en: 'market stall', zh: '摊位' },
};
const CATEGORY: Record<WholesaleCategory, Record<Language, string>> = {
    celulares: { es: 'Celulares y accesorios', en: 'Phones and accessories', zh: '手机配件' },
    hogar: { es: 'Hogar', en: 'Home', zh: '家居' },
    belleza: { es: 'Belleza', en: 'Beauty', zh: '美妆' },
    papeleria: { es: 'Papelería', en: 'Stationery', zh: '文具' },
    juguetes: { es: 'Juguetes', en: 'Toys', zh: '玩具' },
    herramientas: { es: 'Herramientas', en: 'Tools', zh: '工具' },
    ropa: { es: 'Ropa', en: 'Clothes', zh: '服装' },
    otros: { es: 'Otros', en: 'Other', zh: '其他' },
};
export const shopName = (id: ShopType, language: Language) => SHOP[id][language];
export const wholesaleCategoryName = (id: string, language: Language) => CATEGORY[(id in CATEGORY ? id : 'otros') as WholesaleCategory][language];
export const isShop = (id: string | null): id is ShopType => !!id && (SHOPS as readonly string[]).includes(id);
