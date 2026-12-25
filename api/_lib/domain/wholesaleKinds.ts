/**
 * Ways to narrow a long wholesale catalogue, read from the product names. Shared by the web page (filters)
 * and the order proposal (variety). A name has up to three parts: "Bolsa de regalo chica · Unicornios · 18 × 23 × 10 cm".
 */
type Words = Record<'es' | 'en' | 'zh', string>;
export interface Kind {
    id: string;
    name: Words;
    match: RegExp;
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const kind = (id: string, match: RegExp, es: string, en: string, zh: string): Kind => ({ id, match, name: { es, en, zh } });

/** What it shows or what it is for. The first that matches is the main one. */
export const KINDS: readonly Kind[] = [
    kind('cumple', /cumpleanos/, 'Cumpleaños', 'Birthday', '生日'),
    kind('bebe', /\bbebe\b|baby shower/, 'Bebé', 'Baby', '宝宝'),
    kind('boda', /\bxv anos\b|\bboda\b/, 'XV años y boda', 'XV and weddings', '成人礼和婚礼'),
    kind('ninos', /capibara|unicornio|sirena|\bhadas\b|munequita|animal|osito|carrit|carros|ninos|futbol|perros/, 'Infantil', 'Children', '儿童'),
    kind('flores', /flor|\brosas\b|tulipan|girasol|mariposa|\bhojas\b/, 'Flores', 'Flowers', '花卉'),
    kind('corazon', /corazon/, 'Corazones', 'Hearts', '爱心'),
    kind('ventana', /\bventana\b/, 'Con ventana', 'With a window', '开窗'),
    kind('brillo', /metalica|tornasol|brillantina|brillo/, 'Metálicas y con brillo', 'Metallic and glitter', '金属和闪光'),
    kind('mono', /\bmonos?\b|\bmonitos?\b|liston/, 'Con moño', 'Bows', '蝴蝶结'),
    kind('lisa', /\blisa\b/, 'Lisas', 'Plain', '纯色'),
    kind('dorado', /dorad/, 'Con dorado', 'With gold', '烫金'),
    kind('geo', /geometric|mosaico|rayas|rombos|cuadros|cuadricula|lunares|circulos|estrella|zigzag|\blineas\b/, 'Geométricas', 'Geometric', '几何'),
];
export const SIZES: readonly Kind[] = [
    kind('chica', /\b(chica|mini)\b/, 'Chica', 'Small', '小号'),
    kind('mediana', /\bmediana\b/, 'Mediana', 'Medium', '中号'),
    kind('grande', /\bgrande\b/, 'Grande', 'Large', '大号'),
    kind('extra', /\b(extragrande|jumbo)\b/, 'Extragrande', 'Extra large', '特大号'),
];

/** The filters a product passes. The size is only looked for in the first part of the name. */
export const kindsOf = (title: string): string[] => { const t = fold(title); return KINDS.filter(k => k.match.test(t)).map(k => k.id); };
export const sizeOf = (title: string): string | null => { const t = fold(title.split(' · ')[0]); return SIZES.find(s => s.match.test(t))?.id ?? null; };

/** The design without size and measures: the same picture in three sizes is one design. */
export const designOf = (title: string): string | null => { const parts = title.split(' · '); return parts.length === 3 ? parts[1] : null; };
/** "18 × 23 × 10 cm" */
const MEASURES = /(?:^|[\s(])(\d[\d.,/]*(?: ?[×x*] ?\d[\d.,/]*){0,3} ?(?:cm|mm|m))\)?$/i;
export const measuresOf = (title: string): string | null => {
    const parts = title.split(' · '), last = parts[parts.length - 1];
    return parts.length > 1 ? (/\d ?cm$/.test(last) ? last : null) : MEASURES.exec(title)?.[1] ?? null;
};

/** What a description says under a heading: "Color: negro y café. Material: vidrio." */
const told = (text: string | null | undefined, heading: string): string | null => new RegExp(`(?:^|[.\\n]\\s*)${heading}(?:es)?: ([^.\\n]{2,70})`).exec(text ?? '')?.[1].trim() ?? null;
/** "negro, café y blanco" → "negro/café/blanco", as shopping platforms want it: the first is the main one, three at most. */
const slashed = (words: string): string => words.split(/, | y | e (?=i|hi)/).map(w => w.trim()).filter(Boolean).slice(0, 3).join('/');
const COLOURS = 'negro|blanco|dorado|plateado|rosa|azul|rojo|cafe|beige|gris|verde|fucsia|morado|amarillo|oro rosa|oro|naranja|vino|champan|caqui|lila|camel|turquesa|bronce|plata|cobre|coral|crema|violeta|mostaza|transparente|tornasol|marfil|durazno';
const SHADES = 'claro|oscuro|marino|cielo|rey|pastel|neon|militar|menta|olivo|turquesa|brillante|mate|pasto|musgo|limon|agua|crema|vino|nude|bebe';
const NAMED = new RegExp(`\\bcolor (?:${COLOURS})(?: (?:${SHADES}))?(?: y (?:${COLOURS})(?: (?:${SHADES}))?)?(?![a-z])`);
/** The colour, where the description or the name says it; "colores surtidos" is none. */
export const colourOf = (p: { title_es: string; description_es?: string | null }): string | null => {
    const said = told(p.description_es, 'Color');
    if (said) return slashed(said);
    // Folding keeps the length, so the words are taken as they are written.
    const found = NAMED.exec(fold(p.title_es));
    return found && fold(p.title_es).length === p.title_es.length ? slashed(p.title_es.slice(found.index + 6, found.index + found[0].length).toLowerCase()) : null;
};
/** What it is made of, where the description says it. */
export const materialOf = (p: { description_es?: string | null }): string | null => { const said = told(p.description_es, 'Material'); return said && slashed(said); };
