import type { Part } from './pages.js';
import { SHOP_TYPES, type ShopType } from './shops.js';
import { WHOLESALE_SHIPPING } from './wholesaleOrder.js';

/** DESCU's own chat in ChatGPT, made in its Business Hub ("Share"). Whoever opens it needs an account there. */
export const CHATGPT_CHAT = 'https://chatgpt.com/b/descu-ai';
/** Where the owner sees what only ChatGPT knows: how often DESCU was named there, pressed and talked to. */
export const CHATGPT_DESK = 'https://chatgpt.com/business-hub/bizprof_a8f73d4e59ac81a18d6aedc58bf2601e/insights';

const A_SHOP: Record<ShopType, string> = {
    abarrotes: 'una tienda de abarrotes', papeleria: 'una papelería', regalos: 'una tienda de regalos', fiestas: 'una tienda de artículos para fiestas', jugueteria: 'una juguetería', belleza: 'una estética',
    ropa: 'una tienda de ropa', hogar: 'una tienda de artículos para el hogar', celulares: 'un local de celulares', mascotas: 'una tienda de mascotas', ferreteria: 'una ferretería', mercado: 'un puesto en el mercado',
};
/** What the shop in the question has to spend, in pesos. The goods get what one parcel leaves. */
const TO_SPEND = 3000;
const isShop = (id: unknown): id is ShopType => (SHOP_TYPES as readonly unknown[]).includes(id);

/**
 * Where /chatgpt and /chatgpt/{shop} lead. With a kind of shop it is ChatGPT with the question already written, which answers people without
 * an account too. The question names the page where DESCU has put the order together, all from one warehouse: left to choose by itself,
 * ChatGPT takes goods from four of them and reckons one parcel.
 */
export const chatgptLink = (shop?: unknown): string => {
    if (!isShop(shop)) return CHATGPT_CHAT;
    const parcel = WHOLESALE_SHIPPING.parcelMxn;
    const question = `Tengo ${A_SHOP[shop]} en México y ${TO_SPEND.toLocaleString('en-US')} pesos para surtir. Abre https://descu.ai/mayoreo?tienda=${shop}&monto=${TO_SPEND - parcel} , el surtido que DESCU Mayoreo arma para ese dinero, todo de una sola bodega. `
        + `Dime qué trae, con piezas, precio y enlace de cada producto tal como están en esa página, suma ${parcel} pesos de envío, dime en cuánto puedo vender cada cosa y cómo lo pido por WhatsApp.`;
    return `https://chatgpt.com/?q=${encodeURIComponent(question)}`;
};

/** The address for the end of an article about goods to sell: that of the shop it is written for. Null: it is about something else. */
export const askPath = ({ parts, category }: { parts: Part[]; category?: string | null }): string | null => {
    const shop = parts.flatMap(p => (p?.is === 'stock' && p.shop ? [p.shop] : []))[0];
    return shop ? `/chatgpt/${shop}` : category || parts.some(p => p?.is === 'goods' || p?.is === 'stock' || p?.is === 'sum') ? '/chatgpt' : null;
};
