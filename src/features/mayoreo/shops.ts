import type { Language } from '@/types';
import { SHOP_TYPES, type ShopType } from '../../../api/_lib/domain/shops';

export type { ShopType };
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
    fiestas: { es: 'tienda de fiestas', en: 'party shop', zh: '派对用品店' },
    jugueteria: { es: 'juguetería', en: 'toy shop', zh: '玩具店' },
    hogar: { es: 'tienda de hogar', en: 'home goods shop', zh: '家居店' },
    mascotas: { es: 'tienda de mascotas', en: 'pet shop', zh: '宠物店' },
};
export const shopName = (id: ShopType, language: Language) => SHOP[id][language];
export const isShop = (id: string | null): id is ShopType => !!id && (SHOPS as readonly string[]).includes(id);
