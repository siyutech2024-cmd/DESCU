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
