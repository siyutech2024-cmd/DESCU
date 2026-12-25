/** Amounts and packaging that come before the thing, and praise that is not the thing. */
const SKIP = new Set([
    'de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'con', 'para', 'par', 'kit', 'set', 'juego', 'paquete', 'pack', 'lote', 'accesorio', 'accesorios', 'articulo', 'articulos', 'producto', 'cosa', 'cosas',
    'mini', 'smart', 'super', 'gran', 'grande', 'pequeno', 'pequena', 'vendo', 'venta', 'oferta', 'remato', 'usb', 'led',
    'nuevo', 'nueva', 'nuevos', 'nuevas', 'usado', 'usada', 'original', 'originales', 'vintage', 'nice', 'new', 'used', 'good', 'cute', 'great', 'beautiful',
    'bonito', 'bonita', 'bonitos', 'bonitas', 'lindo', 'linda', 'lindos', 'lindas', 'hermoso', 'hermosa', 'precioso', 'preciosa', 'buen', 'bueno', 'buena', 'buenos', 'buenas', 'excelente', 'elegante', 'barato', 'barata', 'increible', 'practico', 'practica', 'portatil',
]);

export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const wordsOf = (title: string): string[] =>
    // Two letters only count as a name when written like one: CD, TV, PC.
    (title.match(/[\p{L}][\p{L}\p{M}\p{N}-]*/gu) ?? []).filter(w => (w.length > 2 || /^\p{Lu}{2}$/u.test(w)) && !SKIP.has(fold(w)));

/** The first word of a Spanish title that names the thing. */
export const headWord = (title: string): string | null => wordsOf(title)[0] ?? null;

/** Small words in what somebody asks for. */
const SMALL = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'con', 'para', 'en', 'usado', 'usada', 'usados', 'usadas', 'barato', 'barata']);
/** Said before the name of a thing: "Celular iPhone 13", "Consola PS5", "Moto Italika". */
const GENERAL = new Set(['celular', 'telefono', 'smartphone', 'consola', 'computadora', 'equipo', 'moto']);
const MAKERS = new Set(['apple', 'samsung', 'xiaomi', 'motorola', 'huawei', 'oppo', 'sony', 'microsoft', 'nintendo', 'lg', 'hp', 'dell', 'lenovo', 'acer', 'asus', 'toshiba', 'hisense', 'tcl', 'philips', 'panasonic', 'mabe', 'whirlpool', 'daewoo', 'winia', 'frigidaire', 'maytag', 'koblenz', 'benotto', 'mercurio', 'trek']);
/** "Juego de sábanas" is a set of sheets; "Juego de PS5" and "Juego de mesa" are games. */
const plain = (s: string) => fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\bps (?=\d)/g, 'ps').replace(/\bjuegos? (?:de |para )?(?=(?:mesa|ps\d|play ?station|xbox|nintendo|switch|wii)\b)/g, 'juegos ');
/** "13" begins "13 Pro" and "13pro", not "130". */
const begins = (word: string, part: string) => word.startsWith(part) && !(/^\d+$/.test(part) && /^\d/.test(word.slice(part.length)));

/** Does this Spanish title name one of these things itself, and not something for it? "Funda para laptop" is no laptop, "Lámpara de mesa" no table. */
export const isThing = (title: string, words: string[]): boolean => {
    const said = plain(title).split(' '), own = plain(title).split(' para ')[0].split(' ').filter(w => w.length > 1 && !SKIP.has(w) && !/^\d/.test(w));
    const unbranded = own.filter(w => !MAKERS.has(w)), named = unbranded.length > 0 ? unbranded : own, first = named.findIndex(w => !GENERAL.has(w)), names = first < 0 ? named : named.slice(0, first + 1), maker = own.find(w => !GENERAL.has(w));
    return words.some(phrase => {
        const all = plain(phrase).split(' ').filter(Boolean), telling = all.filter(w => !SMALL.has(w)), parts = (telling.length > 0 ? telling : all).map(w => (w.length > 4 ? w.replace(/s$/, '') : w));
        // One letter ("Poco X") says nothing by itself. A maker is the thing only for who wants anything of that maker.
        return parts.length > 0 && parts.every(p => said.some(w => begins(w, p)))
            && (names.some(n => parts.some(p => p.length > 1 && begins(n, p))) || (parts.length === 1 && MAKERS.has(parts[0]) && maker === parts[0]));
    });
};
