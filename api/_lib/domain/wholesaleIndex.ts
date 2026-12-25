import { hasContact, isBarred } from './pluginGoods.js';
import { ALL_CATEGORIES, groupOf } from './wholesaleGroups.js';
import { designOf, kindsOf, sizeOf } from './wholesaleKinds.js';

/**
 * How a wholesale product is found among hundreds of thousands: what is written next to it when it is saved, and what a
 * search asks for. The database compares the two (database/migrations/2026-12-24_wholesale_scale.sql). Both sides cut words
 * the same way, so they live together here.
 */

/** Lower case without accents; "30 × 40" is one word, "30x40". */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/(\d)\s*[×x*]\s*(?=\d)/g, '$1x');
const HAN = /\p{Script=Han}+/gu;
/** Words of Spanish and English, in order: letters and digits, "1.5" stays one. */
const latin = (folded: string): string[] => folded.replace(HAN, ' ').split(/[^\p{L}\p{N}.]+/u).map(w => w.replace(/^\.+|\.+$/g, '')).filter(Boolean);
/** Chinese has no spaces: 生日礼品袋 is kept as 生日 日礼 礼品 品袋 袋. */
const pairs = (run: string): string[] => [...Array.from({ length: Math.max(0, run.length - 1) }, (_, i) => run.slice(i, i + 2)), run.slice(-1)];

export interface Named {
    title_es: string; title_zh?: string | null; description_es?: string | null; grp?: string | null; category?: string | null;
    /** Where the supplier's file has it. */
    filed?: string | null;
    /** Said by the supplier's file: these are one design in several sizes or colours. */
    family?: string | null;
}
/** The columns the database searches and counts by. */
export interface Indexed { shelf_cat: string; shelf_grp: string; design: string | null; kinds: string[]; size_id: string | null; heading: string; words: string; plugin_ok: boolean }

export const indexOf = (p: Named): Indexed => {
    const group = groupOf(p), es = latin(fold(p.title_es)), zh = fold(p.title_zh ?? '');
    const words = new Set([...es, ...latin(zh), ...(zh.match(HAN) ?? []).flatMap(pairs), ...(fold(p.title_es).match(HAN) ?? []).flatMap(pairs)]);
    return {
        shelf_cat: group.category, shelf_grp: group.id, design: p.family || designOf(p.title_es), kinds: kindsOf(p.title_es), size_id: sizeOf(p.title_es),
        heading: ` ${es.join(' ')} | ${zh.replace(/\s+/g, '')} `, words: ` ${[...words].filter(Boolean).join(' ')} `,
        plugin_ok: !hasContact(p.title_es) && !isBarred(`${p.title_es} ${p.description_es ?? ''}`),
    };
};

/** Words that say nothing about the goods. "uñas" is not one of them, "unas" is: see `wordsOf`. */
const EMPTY = new Set('a al an and con de del el en for in la las los mi of para por pulgada pulgadas que sin the to un una unas unos with y'.split(' '));

/** The same thing under another name: suppliers write in the Spanish of many countries. Folded, singular. */
const ALIKE: readonly string[][] = [
    ['audifono', 'auricular', 'headphone', 'earbud'], ['bocina', 'altavo', 'parlante', 'speaker'], ['lente', 'gafa', 'anteojo'], ['arete', 'pendiente', 'arracada'],
    ['sticker', 'calcomania', 'pegatina'], ['popote', 'pajita', 'pajilla', 'pitillo'], ['playera', 'camiseta'], ['tenis', 'zapatilla'], ['foco', 'bombilla', 'bombillo'],
    ['cobija', 'manta', 'frazada', 'cobertor'], ['desarmador', 'destornillador'], ['pluma', 'boligrafo', 'lapicero'], ['cuaderno', 'libreta'], ['tapete', 'alfombra'],
    ['cartera', 'billetera', 'monedero'], ['paraguas', 'sombrilla'], ['cojin', 'almohadon'], ['diadema', 'cintillo', 'vincha'], ['labial', 'pintalabio', 'lipstick'],
    ['celular', 'telefono', 'movil'], ['carro', 'coche', 'auto'], ['dije', 'colgante'], ['pasador', 'broche', 'horquilla'], ['dona', 'scrunchie'], ['bolsa', 'bolso'],
    ['portarretrato', 'marco'], ['despertador', 'reloj'], ['mouse', 'raton'], ['refrigerador', 'refri', 'nevera'], ['licuadora', 'batidora'], ['trapeador', 'mopa'],
    ['estuche', 'funda'], ['resistol', 'pegamento'], ['peluche', 'felpa'], ['cobertor', 'edredon'], ['chamarra', 'chaqueta'], ['calceta', 'calcetin'], ['bateria', 'pila'],
];
const alike = new Map<string, string[]>();
for (const set of ALIKE) for (const w of set) alike.set(w, [...new Set([...(alike.get(w) ?? []), ...set.filter(x => x !== w)])]);

/** What else a word is called. */
export const alikeOf = (w: string): string[] => [...new Set(singular(fold(w)).flatMap(s => alike.get(s) ?? alike.get(`${s}e`) ?? []))];

/** "flores" is looked for as "flor", "luces" as "luz" and "luc", "vasos" as "vaso". */
const singular = (w: string): string[] =>
    /\d/.test(w) || w.length < 4 ? [w] : w.length > 4 && w.endsWith('ces') ? [`${w.slice(0, -3)}z`, w.slice(0, -2)] : w.length > 4 && w.endsWith('es') ? [w.slice(0, -2)] : w.endsWith('s') ? [w.slice(0, -1)] : [w];

/** What was typed, in words that mean something. */
export const wordsOf = (q: string): string[] => {
    const all = q.toLowerCase().split(/[^\p{L}\p{M}\p{N}.×*-]+/u).flatMap(raw => {
        const w = fold(raw);
        return [...(w.match(HAN) ?? []).map(run => ({ w: run, counts: true })), ...latin(w).map(x => ({ w: x, counts: !EMPTY.has(x) || /ñ/.test(raw.normalize('NFC')) }))];
    });
    const said = all.filter(x => x.counts);
    return [...new Set((said.length > 0 ? said : all).map(x => x.w))].slice(0, 12);
};

const isHan = (w: string) => /^\p{Script=Han}/u.test(w);
/** One word: its spellings as LIKE patterns, and the groups it is the name of. */
export interface Word { like: string[]; grp?: string[] }
export interface Sought {
    /** Exactly these products: only codes were typed. */
    codes?: string[];
    /** Every word has to be there, at the beginning of a word. */
    words: Word[];
    /** The same, anywhere inside a word: "retrato" finds "portarretrato". */
    wide?: Word[];
    /** When nothing has all of them: the pieces that count for "almost". */
    pieces?: Word[];
    /** The words themselves, for spelling mistakes. */
    plain?: string[];
    /** How the names begin that are certainly meant, the best first: the word itself, then longer ones. */
    start: string[][];
    /** The groups that are called what was typed: "bolsa de regalo" is bolsas-de-regalo, not every bag. */
    home?: string[];
}

interface Called { id: string; words: string[]; zh: string }
const called = (id: string, ...names: { es: string; en: string; zh: string }[]): Called => ({
    id, zh: names.map(n => n.zh).join(' '),
    words: [...new Set(latin(fold(names.flatMap(n => [n.es, n.en]).join(' '))).filter(w => !EMPTY.has(w) && !/^(otros|other|mas|more|productos?|products?)$/.test(w)))],
});
/** Groups by the words of their names and of their category's, in every language; and by those of their own name only. */
const NAMED = ALL_CATEGORIES.flatMap(c => c.groups.map(g => called(g.id, g.name, c.name))), OWN = ALL_CATEGORIES.flatMap(c => c.groups.map(g => called(g.id, g.name)));
const groupsNamed = (spellings: string[], all: Called[] = NAMED): string[] => all.filter(g => spellings.some(s => (isHan(s) ? g.zh.includes(s) : s.length > 2 && g.words.some(w => w.startsWith(s))))).map(g => g.id);

/** The category that is called like this word: "electrónica", "blancos", "jardín". */
const CATEGORY_WORDS = new Map(ALL_CATEGORIES.flatMap(c => called(c.id, c.name).words.flatMap(w => singular(w).map(s => [s, c] as const))).reverse());
export const categoryCalled = (w: string) => singular(fold(w)).map(s => CATEGORY_WORDS.get(s)).find(Boolean) ?? null;

/** The groups that are called like this word, or else those of a category that is. */
export const groupsCalled = (w: string): string[] => { const said = isHan(w) ? [w] : singular(fold(w)), own = groupsNamed(said, OWN); return own.length > 0 ? own : groupsNamed(said); };

const word = (w: string): Word => {
    if (isHan(w)) return { like: [w.length === 1 ? `% ${w}%` : `% ${w} %`] };
    // Short words only count as a word of their own: "usb c" is not every cable, "día" no "diadema".
    if (w.length < 4) return { like: w.length < 3 || /\d/.test(w) ? [`% ${w} %`] : own3(w) };
    const own = singular(w);
    return { like: [...own, ...own.flatMap(s => alike.get(s) ?? alike.get(`${s}e`) ?? [])].map(s => `% ${s}%`) };
};
/** "luz" is also "luces", "set" also "sets". */
const own3 = (w: string): string[] => [`% ${w} %`, `% ${w}s %`, ...(w.endsWith('z') ? [`% ${w.slice(0, -1)}ces %`] : [`% ${w}es %`])];
/** "M-0005", "m 5", "m0005" */
const CODE = /^m[\s-]*(\d{1,9})$/;
export const codesIn = (q: string): string[] => {
    const parts = q.toLowerCase().split(/[,;\n]+|(?<=\d)\s+(?=m)/).map(s => s.trim()).filter(Boolean), codes = parts.map(s => CODE.exec(s)?.[1]);
    return codes.length > 0 && codes.every(Boolean) ? codes.slice(0, 100).map(n => `M-${String(Number(n)).padStart(4, '0')}`) : [];
};

/** Null: nothing was asked for. */
export const soughtBy = (q: string | undefined): Sought | null => {
    const codes = codesIn(q ?? '');
    if (codes.length > 0) return { codes, words: [], start: [] };
    const said = wordsOf(q ?? '');
    if (said.length === 0) return null;
    // A long run of Chinese, two signs at a time: 生日蜡烛 is 生日 and 蜡烛, also where 数字 stands between them.
    const cut = [...new Set(said.flatMap(w => (isHan(w) && w.length > 2 ? [...Array.from({ length: Math.floor(w.length / 2) }, (_, i) => w.slice(2 * i, 2 * i + 2)), w.slice(-2)] : [w])))];
    const words = cut.map((w): Word => {
        const one = word(w), grp = groupsNamed(isHan(w) ? [w] : singular(w));
        return grp.length > 0 ? { ...one, grp } : one;
    });
    const long = cut.filter(w => !isHan(w) && w.length > 2), first = said[0];
    // The groups every word that names one agrees on; else those of the first, which in Spanish is the thing itself.
    const homes = cut.map(w => groupsNamed(isHan(w) ? [w] : singular(w), OWN)).filter(g => g.length > 0), agreed = (homes[0] ?? []).filter(id => homes.every(h => h.includes(id))), home = agreed.length > 0 ? agreed : homes[0] ?? [];
    return {
        words, ...(home.length > 0 ? { home } : {}),
        ...(long.length > 0 ? { wide: cut.map((w, i) => (isHan(w) || w.length < 3 ? words[i] : { ...words[i], like: singular(w).map(s => `%${s}%`) })) } : {}),
        ...(words.length > 1 ? { pieces: words } : {}),
        ...(long.some(w => w.length > 3 && !/\d/.test(w)) ? { plain: long.filter(w => w.length > 3 && !/\d/.test(w)) } : {}),
        start: isHan(first) ? [[`%| ${first}%`], [`%${first} `, `%${first}/%`]] : [[...new Set([first, ...singular(first)])].flatMap(s => [` ${s} %`, ` ${s}s %`, ` ${s}es %`]), singular(first).map(s => ` ${s}%`)],
    };
};
