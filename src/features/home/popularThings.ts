import type { Language, Product } from '@/types';

/**
 * Words for the sentence on the home page, taken from what is really on sale: people should not be
 * offered a search that finds nothing. Listings are grouped by the first meaningful word of their
 * Spanish title (where Spanish puts the thing itself) and named in the reader's language.
 */
export interface PopularThing { word: string; count: number; /** A budget most of the group fits in. */ budget: number }

/** Amounts and packaging that come before the thing, and praise that is not the thing. */
const SKIP = new Set([
    'de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'con', 'para', 'par', 'kit', 'set', 'juego', 'paquete', 'pack', 'lote', 'accesorio', 'accesorios', 'articulo', 'articulos', 'producto', 'cosa', 'cosas',
    'mini', 'smart', 'super', 'gran', 'grande', 'pequeno', 'pequena', 'vendo', 'venta', 'oferta', 'remato', 'usb', 'led',
    'nuevo', 'nueva', 'nuevos', 'nuevas', 'usado', 'usada', 'original', 'originales', 'vintage', 'nice', 'new', 'used', 'good', 'cute', 'great', 'beautiful',
    'bonito', 'bonita', 'bonitos', 'bonitas', 'lindo', 'linda', 'lindos', 'lindas', 'hermoso', 'hermosa', 'precioso', 'preciosa', 'buen', 'bueno', 'buena', 'buenos', 'buenas', 'excelente', 'elegante', 'barato', 'barata', 'increible', 'practico', 'practica', 'portatil',
]);

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** cable/cables, monitor/monitores, luz/luces → one group. */
export const stem = (s: string) => fold(s).replace(/(?:es|s|e)$/, '').replace(/z$/, 'c');

const words = (title: string): string[] =>
    // Two letters only count as a name when written like one: CD, TV, PC.
    (title.match(/[\p{L}][\p{L}\p{M}\p{N}-]*/gu) ?? []).filter(w => (w.length > 2 || /^\p{Lu}{2}$/u.test(w)) && !SKIP.has(fold(w)));

/** The first word of a Spanish title that names the thing. */
export const headWord = (title: string): string | null => words(title)[0] ?? null;

/** English puts the thing last: "F9 wireless earbuds" → "earbuds", "Steel flask, 1 L" → "flask". */
const lastWord = (title: string): string | null => words(title.split(/[,;:(|/]| - | for | with | of | in /i)[0]).pop() ?? null;
/** 不错的 CD → CD, 全新蓝牙耳机 → 蓝牙耳机 */
const plainChinese = (title: string): string => title.trim().replace(/^(?:(?:全新|二手|正品|不错|好看|漂亮|精美|优质|高品质|新款)的?\s*)+/, '').trim() || title.trim();
/** iPhone, PS5 and CD keep their capitals. */
const plain = (word: string) => (/\p{Lu}/u.test(word.slice(1)) ? word : word.toLowerCase());

const roundUp = (n: number): number => {
    const step = n < 100 ? 10 : n < 1000 ? 50 : n < 10000 ? 500 : 1000;
    return Math.ceil(n / step) * step;
};

type Listed = Pick<Product, 'title' | 'title_es' | 'title_en' | 'title_zh' | 'price' | 'status' | 'currency'>;

export const popularThings = (products: Listed[], language: Language, currency: string, max = 6): PopularThing[] => {
    const groups = new Map<string, Listed[]>();
    for (const p of products) {
        if (p.status === 'sold' || (p.currency || 'MXN') !== currency || !(Number(p.price) > 0)) continue;
        const head = headWord(p.title_es || p.title);
        if (!head) continue;
        const key = stem(head);
        groups.set(key, [...(groups.get(key) ?? []), p]);
    }
    return [...groups.values()]
        .sort((a, b) => b.length - a.length)
        .slice(0, max)
        .map(group => {
            const name = (p: Listed) => (language === 'es' ? headWord(p.title_es || p.title)
                : language === 'en' ? (p.title_en ? lastWord(p.title_en) : headWord(p.title))
                : p.title_zh && plainChinese(p.title_zh)) || p.title;
            const names = group.map(p => (language === 'zh' ? name(p).trim() : plain(name(p).trim())));
            // The name most sellers use ("audífonos", not "audífono"); in Chinese, the plainest title.
            const word = language === 'zh'
                ? [...names].sort((a, b) => a.length - b.length)[0]
                : [...names].sort((a, b) => names.filter(t => t === b).length - names.filter(t => t === a).length)[0];
            const prices = group.map(p => Number(p.price)).sort((a, b) => a - b);
            return { word: word.slice(0, 40), count: group.length, budget: roundUp(prices[Math.floor((prices.length - 1) * 0.75)] * 1.1) };
        });
};
