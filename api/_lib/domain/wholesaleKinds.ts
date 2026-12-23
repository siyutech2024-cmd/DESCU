/**
 * Ways to narrow a long wholesale catalogue, read from the product names. Shared by the web page (filters)
 * and the order proposal (variety). A name has up to three parts: "Bolsa de regalo chica · Unicornios · 18 × 23 × 10 cm".
 */
type Words = Record<'es' | 'en' | 'zh', string>;
export interface Kind {
    id: string;
    /** On a button. */
    name: Words;
    /** Inside a sentence: "Agrega más de cumpleaños, tamaño grande." */
    say: Words;
    match: RegExp;
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const kind = (id: string, match: RegExp, es: [string, string], en: [string, string], zh: [string, string]): Kind =>
    ({ id, match, name: { es: es[0], en: en[0], zh: zh[0] }, say: { es: es[1], en: en[1], zh: zh[1] } });

/** What it shows or what it is for. The first that matches is the main one. */
export const KINDS: readonly Kind[] = [
    kind('cumple', /cumpleanos/, ['Cumpleaños', 'de cumpleaños'], ['Birthday', 'for birthdays'], ['生日', '生日款']),
    kind('bebe', /\bbebe\b|baby shower/, ['Bebé', 'para bebé'], ['Baby', 'for babies'], ['宝宝', '宝宝款']),
    kind('boda', /\bxv anos\b|\bboda\b/, ['XV años y boda', 'para XV años y boda'], ['XV and weddings', 'for XV and weddings'], ['成人礼和婚礼', '成人礼和婚礼款']),
    kind('ninos', /capibara|unicornio|sirena|\bhadas\b|munequita|animal|osito|carrit|carros|ninos|futbol|perros/, ['Infantil', 'para niños'], ['Children', 'for children'], ['儿童', '儿童款']),
    kind('flores', /flor|\brosas\b|tulipan|girasol|mariposa|\bhojas\b/, ['Flores', 'con flores'], ['Flowers', 'with flowers'], ['花卉', '花卉款']),
    kind('corazon', /corazon/, ['Corazones', 'con corazones'], ['Hearts', 'with hearts'], ['爱心', '爱心款']),
    kind('ventana', /\bventana\b/, ['Con ventana', 'con ventana'], ['With a window', 'with a window'], ['开窗', '开窗款']),
    kind('brillo', /metalica|tornasol|brillantina|brillo/, ['Metálicas y con brillo', 'metálico y con brillo'], ['Metallic and glitter', 'metallic and with glitter'], ['金属和闪光', '金属和闪光款']),
    kind('mono', /\bmonos?\b|\bmonitos?\b|liston/, ['Con moño', 'con moño'], ['Bows', 'with bows'], ['蝴蝶结', '蝴蝶结款']),
    kind('lisa', /\blisa\b/, ['Lisas', 'liso'], ['Plain', 'in plain colours'], ['纯色', '纯色款']),
    kind('dorado', /dorad/, ['Con dorado', 'con dorado'], ['With gold', 'with gold'], ['烫金', '烫金款']),
    kind('geo', /geometric|mosaico|rayas|rombos|cuadros|cuadricula|lunares|circulos|estrella|zigzag|\blineas\b/, ['Geométricas', 'geométrico'], ['Geometric', 'with geometric patterns'], ['几何', '几何款']),
];
export const SIZES: readonly Kind[] = [
    kind('chica', /\b(chica|mini)\b/, ['Chica', 'tamaño chico'], ['Small', 'small'], ['小号', '小号']),
    kind('mediana', /\bmediana\b/, ['Mediana', 'tamaño mediano'], ['Medium', 'medium'], ['中号', '中号']),
    kind('grande', /\bgrande\b/, ['Grande', 'tamaño grande'], ['Large', 'large'], ['大号', '大号']),
    kind('extra', /\b(extragrande|jumbo)\b/, ['Extragrande', 'tamaño extragrande'], ['Extra large', 'extra large'], ['特大号', '特大号']),
];

/** The filters a product passes. The size is only looked for in the first part of the name. */
export const kindsOf = (title: string): string[] => { const t = fold(title); return KINDS.filter(k => k.match.test(t)).map(k => k.id); };
export const sizeOf = (title: string): string | null => { const t = fold(title.split(' · ')[0]); return SIZES.find(s => s.match.test(t))?.id ?? null; };

/** The design without size and measures: the same picture in three sizes is one design. */
export const designOf = (title: string): string | null => { const parts = title.split(' · '); return parts.length === 3 ? parts[1] : null; };
/** "18 × 23 × 10 cm" */
export const measuresOf = (title: string): string | null => { const last = title.split(' · ').pop() ?? ''; return /\d ?cm$/.test(last) ? last : null; };
