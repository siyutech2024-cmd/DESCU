import { CHATTER, CHATTER_ZH, CHEAP, FOR_PETS, OCCASIONS, PACKED, SHOP_WORDS, THINGS, TRAITS } from './wholesaleThings.js';
import { FOCUS } from './wholesaleShelf.js';
import { GROUP_IDS, categoryById } from './wholesaleGroups.js';
import { alikeOf, categoryCalled, codesIn, fold, groupsCalled } from './wholesaleIndex.js';

/**
 * What somebody means who types or says something in the wholesale catalogue: the thing itself, what it should be like, up to
 * what price. The database (wholesale_search in database/migrations/2026-12-24_search_and_ranking.sql) looks for the thing and
 * puts what is like it first. Everything here is worked out from the words alone, so it is the same for everybody and instant.
 */

/** One way the thing may be written. All patterns are regular expressions over the folded name, a space around every word. */
export interface Way {
    /** How much it is what was meant, 1 = exactly. */
    q: number;
    name?: string; start?: string; after?: string;
    /** Signs of the Chinese name, as LIKE patterns over the words of the index: any of these, each of which are several at once. */
    zh?: string[][]; zhEnd?: string[][];
    /** To find candidates by the index: any of these, each of which are several at once. */
    find: string[][];
    grp?: string[]; /** Everything in these groups is meant. */ all?: boolean;
    not?: string;
}
export interface Wish { w: number; ways: Way[]; /** Good to have, but its absence does not make it another thing: "1 litro". */ soft?: boolean }
export interface Meant {
    /** Exactly these products. */
    codes?: string[];
    head: Way[];
    wishes: Wish[];
    /** Words nobody here knows: perhaps misspelt. */
    unknown: string[];
    max?: number;
    cheap?: boolean;
    /** A day, an occasion or a kind of shop: many things answer it, so they are mixed. */
    broad?: boolean;
    /** The words as they were typed: a name that says the same goes before one that says it another way. */
    typed?: string[];
    /** Nobody spoke of a pet: what is for them comes after the rest. */
    people?: boolean;
    /** What was looked for, for the numbers: folded, without chatter. */
    said: string;
}

const LINK = '(?:(?:de|del|para|el|la|los|las|en|con|y|tipo) )*';
const SMALL = new Set(['de', 'del', 'para', 'el', 'la', 'los', 'las', 'en', 'con', 'y', 'a', 'al', 'the', 'for', 'of', 'pa', 'mi', 'mis', 'tu', 'su', 'un', 'una', 'my']);
/** The same for one and for many: aretes = arete, flores = flor, luces = luz (as "luc"). */
export const canon = (w: string): string => (/^[a-z]{2}z$/.test(w) ? `${w.slice(0, 2)}c` : w.length < 4 || /\d/.test(w) ? w : w.replace(/z$/, 'c').replace(/e?s$/, '').replace(/e$/, ''));
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** One word in one or many, as a pattern without the spaces around it. */
const grown = (w: string): string => {
    const c = canon(w);
    if (c.length < 3 || /\d/.test(c)) return escape(c);
    return c.endsWith('c') ? `${escape(c.slice(0, -1))}(?:z|ces?|cs?)` : `${escape(c)}(?:e|es|s)?`;
};
const HAN = /\p{Script=Han}+/gu;
const isHan = (s: string) => /\p{Script=Han}/u.test(s);
const split = (s: string): string[] => fold(s).replace(HAN, ' ').split(/[^\p{L}\p{N}.]+/u).map(w => w.replace(/^\.+|\.+$/g, '')).filter(Boolean);
const list = (s: string | undefined) => (s ?? '').split(',').map(x => x.trim()).filter(Boolean);
const any = (all: string[]) => (all.length === 1 ? all[0] : `(?:${all.join('|')})`);

/** Signs as the index keeps them: two at a time, and the last one of a run alone. */
const signs = (zh: string): { all: string[]; end: string[] } | null => {
    const run = (zh.match(HAN) ?? []).join('');
    if (!run) { const w = split(zh)[0]; return w ? { all: [`% ${w} %`], end: [`% ${w} %`] } : null; }
    const two = Array.from({ length: run.length - 1 }, (_, i) => `% ${run.slice(i, i + 2)} %`), last = `% ${run.slice(-1)} %`;
    return run.length === 1 ? { all: [last], end: [last] } : { all: two, end: [...two, last] };
};

/** `lite`: only what a name begins with and what the Chinese one ends with, for ways that are one of many. PostgreSQL keeps 32 patterns ready; with more, every row takes a hundred times as long. */
const wayOf = (given: string[], zh: string[], { q = 1, grp = [], all = false, not = [], lite = false }: { q?: number; grp?: string[]; all?: boolean; not?: string[]; lite?: boolean } = {}): Way => {
    const only = new Set(given.filter(n => n.startsWith('^')).map(n => n.slice(1))), names = given.map(n => n.replace('^', '')), anywhere = given.filter(n => !n.startsWith('^'));
    const cut = [...new Map(names.map(n => split(n).filter(w => !SMALL.has(w))).filter(n => n.length > 0).map(n => [n.join(' '), n])).values()];
    const said = (list: string[]) => { const all = list.map(n => split(n).filter(w => !SMALL.has(w))).filter(n => n.length > 0); return all.length > 0 ? any([...new Set(all.map(n => n.map(w => (only.has(w) ? w : grown(w))).join(` ${LINK}`)))]) : undefined; };
    const start = said(names), name = said(anywhere);
    const seen = zh.map(signs).filter(x => x !== null);
    const single = new Set(cut.filter(n => n.length === 1).map(n => n[0]));
    const find = [
        ...(single.size > 0 ? [[` ${any([...single].map(grown))} `]] : []),
        // "broche de cabello" is found by "broche" already.
        ...cut.filter(n => n.length > 1 && !n.some(w => single.has(w))).map(n => n.map(w => ` ${grown(w)} `)),
    ];
    const unlike = not.length > 0 ? { not: ` ${any(not.map(n => split(n).map(w => `${escape(canon(w))}[a-z]*`).join(' ')))} ` } : {};
    if (lite) return { q, find, ...(start ? { start: `^ ${start} ` } : {}), ...(seen.length > 0 ? { zhEnd: seen.map(s => s.end) } : {}), ...unlike };
    return {
        q, find, ...(start ? { start: `^ ${start} ` } : {}),
        ...(name ? { name: ` ${name} `, after: ` (?:para|con|de|del|en|forma|tipo|diseno|estampad[oa]|estampados?|efecto|acabado|motivo) ${LINK}${name} ` } : {}),
        ...(seen.length > 0 ? { zh: seen.map(s => s.all), zhEnd: seen.map(s => s.end) } : {}),
        ...(grp.length > 0 ? { grp, ...(all ? { all } : {}) } : {}),
        ...unlike,
    };
};

interface Entry { kind: 'thing' | 'trait' | 'occasion' | 'shop'; id: number | string; en?: boolean }
const book = new Map<string, Entry>();
const bookZh: { zh: string; entry: Entry }[] = [];
const key = (words: string[]) => words.map(canon).join(' ');
const put = (names: string[], entry: Entry) => {
    for (const n of names.map(x => x.replace('^', ''))) {
        if (isHan(n)) { bookZh.push({ zh: n, entry }); continue; }
        const k = key(split(n).filter(w => !SMALL.has(w)));
        if (k && !book.has(k)) book.set(k, entry);
    }
};
interface Read { es: string[]; en: string[]; zh: string[]; grp: string[]; all: boolean; not: string[] }
const read = (line: string): Read => {
    const parts = line.split(';').map(s => s.trim()), at = parts.find(p => p.startsWith('@')), not = parts.find(p => p.startsWith('!')), [es, en, zh] = parts.filter(p => !p.startsWith('@') && !p.startsWith('!'));
    return { es: list(es), en: list(en), zh: list(zh), grp: list(at?.slice(1).replace(/^\+/, '')), all: !!at?.startsWith('@+'), not: list(not?.slice(1)) };
};
const things = THINGS.map(read), traits = TRAITS.map(read);
OCCASIONS.forEach((o, id) => put(list(o.said), { kind: 'occasion', id }));
for (const [id, said] of Object.entries(SHOP_WORDS)) put(list(said), { kind: 'shop', id });
things.forEach((t, id) => { put([...t.es, ...t.zh], { kind: 'thing', id }); put(t.en, { kind: 'thing', id, en: true }); });
const bookOfTraits = new Map<string, Entry>();
traits.forEach((t, id) => {
    for (const [names, en] of [[t.es, false], [t.en, true]] as const) for (const n of names) { const k = key(split(n).filter(w => !SMALL.has(w))); if (k && !bookOfTraits.has(k)) bookOfTraits.set(k, { kind: 'trait', id, en }); }
    for (const n of t.zh) if (n.length > 1) bookZh.push({ zh: n, entry: { kind: 'trait', id } });
});
bookZh.sort((a, b) => b.zh.length - a.zh.length);
/** 女鞋, 男袜, 童靴: one sign in front of the thing says for whom. */
const WHOM_ZH = new Map(([['女', '女士'], ['男', '男士'], ['童', '儿童']] as const).map(([sign, name]) => [sign as string, bookZh.find(b => b.zh === name)!.entry]));
const LONGEST = Math.max(...[...book.keys(), ...bookOfTraits.keys()].map(k => k.split(' ').length));
/** Every word of the book, to put a misspelt one right. */
const FULL = new Map<string, string>();
for (const names of [...things.map(t => [...t.es, ...t.en]), ...traits.map(t => [...t.es, ...t.en]), ...OCCASIONS.map(o => list(o.said).filter(n => !isHan(n)))]) for (const n of names) for (const w of split(n)) if (canon(w).length > 3 && !FULL.has(canon(w))) FULL.set(canon(w), w);
const BOOK_WORDS: readonly string[] = [...FULL.keys()];

const thingWay = (id: number, q = 1, lite = false, not?: string[]): Way => { const t = things[id]; return wayOf(t.es, t.zh, { q, grp: t.grp, all: t.all, not: not ?? (lite ? [] : t.not), lite }); };
/** A thing by its Spanish name, as the occasions and the assistant call it. */
const wayCalled = (name: string, q: number, lite = false, not?: string[]): Way => {
    const known = book.get(key(split(name).filter(w => !SMALL.has(w))));
    return known?.kind === 'thing' ? thingWay(known.id as number, q, lite, not) : wayOf([name], [], { q, lite, not });
};
const occasionWays = (id: number): Way[] => {
    const o = OCCASIONS[id], [es, zh] = o.own.split(';'), not = list(o.not ?? FOR_PETS);
    // "Perro 7\"" is a toy; what is for a dog says so further on.
    const { start: _start, ...own } = wayOf(list(es), list(zh));
    return [o.who ? { ...own, q: 0.7 } : own, ...list(o.things).slice(0, 7).map((t, i) => wayCalled(t, 0.8 - i * 0.03, true, not))];
};
/** Goods for pets seldom say for which: all of the pet shop will do, unless the name says another animal. */
const PETS = categoryById('mascotas')!.groups.map(g => g.id), OTHER_PETS = ['hamster', 'roedor', 'pajaro', 'loro', 'pecera', 'acuario', 'tortuga'];
/** Everything else: a bib and a tie are for people as long as nobody says a pet. */
export const FOR_PEOPLE: Wish = { w: 2, soft: true, ways: [{ q: 1, find: [], grp: GROUP_IDS.filter(g => !PETS.includes(g)), all: true }] };
/** Said another way, it is nearly the same: what is for children comes before what is for women when it is for a baby. */
const NEARLY: Record<string, string[]> = { bebe: ['nino', 'infantil'], nina: ['infantil', 'nino', 'escolar'], nino: ['escolar'] };
const ANIMALS: Record<string, string[]> = { perro: ['gato', 'gata', 'gatito', 'arenero', 'rascador', ...OTHER_PETS], gato: ['perro', 'perrito', 'cachorro', ...OTHER_PETS], mascota: [] };
/**
 * Said is said: "para mujer" is for women wherever it stands, and a Chinese name in which the sign is not found speaks not against it (女运动鞋
 * is kept as 女运, 运动 and 动鞋). For colours it does: a "vela en forma de rosa" is no pink one.
 */
const forSure = ({ start: _start, after: _after, zh, zhEnd, ...way }: Way): Way[] => [way, ...(zh ? [{ q: way.q, find: [], zh, zhEnd, ...(way.not ? { not: way.not } : {}) }] : [])];
/** For whom or what for something is. */
const FOR_WHOM = new Set(['nina', 'nino', 'bebe', 'mujer', 'hombre', 'adulto', 'cabello', 'cocina', 'auto', 'iphone', 'celular', 'cumpleanos', 'fiesta']);
const traitWays = (id: number): Way[] => {
    const { es, zh, not } = traits[id], others = ANIMALS[es[0]];
    // Wherever the name says it: one pattern is enough.
    const said = (names: string[], more: Parameters<typeof wayOf>[2]) => { const { start: _start, after: _after, ...way } = wayOf(names, [], more); return way; };
    if (!others) { const way = wayOf(es, zh, { not }); return [...(FOR_WHOM.has(es[0]) ? forSure(way) : [way]), ...(NEARLY[es[0]] ? [said(NEARLY[es[0]], { q: 0.5 })] : [])]; }
    return [wayOf(es, zh), said(['mascota'], { q: 0.8, grp: PETS, all: true, not: others })];
};
/** The animal that is said, as a word of its own or as the day "perro": nothing else in the book is one. */
const petOf = (e?: Entry): number | undefined => {
    const id = e?.kind === 'trait' ? e.id as number : e?.kind === 'occasion' ? bookOfTraits.get(key(split(list(OCCASIONS[e.id as number].said)[0])))?.id as number | undefined : undefined;
    return id !== undefined && ANIMALS[traits[id].es[0]] ? id : undefined;
};
/** What this part of a sentence is called, for what is not meant unless it is said: a comb for pets, a plate for dogs. */
const namesOf = (e?: Entry): string[] => (petOf(e) !== undefined ? Object.keys(ANIMALS) : e?.kind === 'thing' ? things[e.id as number].es : e?.kind === 'trait' ? traits[e.id as number].es : []);
const waysOf = (e: Entry): Way[] => e.kind === 'thing' ? [thingWay(e.id as number)] : e.kind === 'trait' ? traitWays(e.id as number)
    : e.kind === 'occasion' ? occasionWays(e.id as number) : (FOCUS[e.id] ?? []).map((g, i) => ({ q: 1 - i * 0.03, find: [], grp: [g], all: true }));

/** "Regalo" is an occasion of its own; next to another one, or to a thing, it says nothing more. */
const GIFT = OCCASIONS.findIndex(o => o.said.startsWith('regalo,'));
const isGift = (e?: Entry) => e?.kind === 'occasion' && e.id === GIFT;

/** A word that is in no book: as it is and in many, and what else it is called. */
const plainWay = (w: string): Way => {
    const c = canon(w), others = alikeOf(w), grp = groupsCalled(w);
    if (c.length < 4 || /\d/.test(c)) return { ...wayOf([w, ...others], []), ...(grp.length > 0 && w.length > 2 ? { grp } : {}) };
    // Also a little longer: "deport" finds "deportivo".
    const name = any([`${escape(c)}[a-z]{0,4}`, ...others.map(grown)]);
    return { ...wayOf([w], []), name: ` ${name} `, start: `^ ${name} `, after: ` (?:para|con|de|en) ${LINK}${name} `, find: [[` ${name} `]], ...(grp.length > 0 ? { grp } : {}) };
};
const hanWay = (run: string): Way => {
    const groups = groupsCalled(run), pieces = run.length > 3 ? Array.from({ length: Math.ceil(run.length / 2) }, (_, i) => run.slice(2 * i, 2 * i + 2)) : [run];
    return { ...wayOf([], [pieces.join('')]), ...(pieces.length > 1 ? { zh: [pieces.flatMap(p => signs(p)!.all)], zhEnd: [signs(run)!.end] } : {}), ...(groups.length > 0 ? { grp: groups, all: true } : {}) };
};

/** One pattern finds the single words of all ways together, instead of one for each. */
const together = (ways: Way[]): Way[] => {
    const single = [...new Set(ways.flatMap(w => w.find.filter(f => f.length === 1).map(f => f[0].trim())))];
    return ways.length < 2 || single.length < 2 ? ways : ways.map((w, i) => ({ ...w, find: [...(i === 0 ? [[` ${any(single)} `]] : []), ...w.find.filter(f => f.length > 1)] }));
};

/** How many letters have to change to make one of the other; more than `most` is all the same. */
const apart = (a: string, b: string, most: number): number => {
    if (Math.abs(a.length - b.length) > most) return most + 1;
    let row = Array.from({ length: b.length + 1 }, (_, i) => i), before: number[] = [];
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? before[j - 2] + 1 : Infinity);
        before = row; row = next;
    }
    return row[b.length];
};
/** As it sounds in Mexico: v and b, z, s and c, ll and y, a silent h. */
const sound = (w: string) => w.replace(/h(?!$)/g, '').replace(/v/g, 'b').replace(/z|c(?=[ei])/g, 's').replace(/ll/g, 'y').replace(/qu|k/g, 'c').replace(/(.)\1/g, '$1');
/** The word of the book that a misspelt one stands for; null when none is near. */
export const rightWord = (w: string): string | null => {
    const c = canon(w), most = c.length < 4 ? 0 : c.length < 7 ? 1 : 2;
    if (most === 0) return null;
    let best: string | null = null, least = most + 0.5;
    for (const b of BOOK_WORDS) {
        const d = apart(c, b, most), s = d === 0 ? 0 : sound(c) === sound(b) ? 0.4 : d + (c[0] === b[0] ? 0 : 0.6);
        if (s < least) { least = s; best = b; }
    }
    return best && FULL.get(best)!;
};
/** Said the same but for a slip or two of the finger; "autismo" is no misspelt "auto". */
export const slipOf = (w: string, word: string): boolean => { const c = canon(w), most = c.length < 7 ? 1 : 2; return apart(c, canon(word), most) <= most || sound(c) === sound(canon(word)); };
/** Somebody says what for and leaves it to us what: "algo para vender afuera de una escuela". */
export const isNeed = (q: string): boolean => /\b(algo|cosas?|vend(?:er|an|en)|something|stuff|things?|sell)\b/.test(fold(q)) || /[\u4e00-\u9fff]{7}/.test(q);

const PRICE = /(?:\b(?:menos de|por menos de|hasta|maximo|max|no mas de|under|below|less than|up to)|不超过|低于|最多)\s*\$?\s*(\d[\d,.]*)\s*(?:pesos|mxn|varos|pesitos|比索|块)?|(\d[\d,.]*)\s*(?:比索|块|pesos|mxn)\s*(?:以内|以下|o menos|max)/;

/** Null: nothing was asked for. `right`: words put right after nobody knew them. */
export const meantBy = (q: string | undefined, right: Record<string, string> = {}): Meant | null => {
    const codes = codesIn(q ?? '');
    if (codes.length > 0) return { codes, head: [], wishes: [], unknown: [], said: codes.join(' ') };
    let text = fold(q ?? '').replace(/["“”'´`¿?¡!.,;:()]+(?=\s|$)|(?<=^|\s)["“”'´`¿?¡!.,;:()]+/g, ' ');
    if (!text.trim()) return null;
    const amount = PRICE.exec(text), max = amount ? Number((amount[1] ?? amount[2]).replace(/,/g, '')) : undefined;
    if (amount) text = text.replace(amount[0], ' ');
    // "de 8 años" is somebody's age.
    text = text.replace(/\b(?:de )?\d{1,2}(?: (?:a|y) \d{1,2})? (?:anos?|meses|years? old)\b/g, ' ');
    const cheap = CHEAP.test(text);
    text = text.replace(new RegExp(CHEAP, 'g'), ' ');

    // "Globo letra A": after "letra" a single letter is the one that is wanted; "letra y número" is not.
    const letter = / (?:letra|inicial|letter|initial) (?![yo] \w)([a-z])(?= |$)/.exec(` ${text.trim()} `.replace(/\s+/g, ' '))?.[1];

    // ---------- Chinese: the longest names of the book first; the thing is what is said last ----------
    const zhParts: { at: number; entry?: Entry; run?: string }[] = [];
    let zh = (text.match(HAN) ?? []).join(' ');
    if (zh) {
        const whole = zh;
        const take = () => {
            for (const { zh: name, entry } of bookZh) { if (!isHan(name)) continue; const at = zh.indexOf(name); if (at >= 0 && (name.length > 1 || zh.trim().length === 1)) { zhParts.push({ at, entry }); zh = zh.slice(0, at) + ' '.repeat(name.length) + zh.slice(at + name.length); } }
        };
        take();
        zh = zh.replace(CHATTER_ZH, m => ' '.repeat(m.length));
        for (const m of zh.matchAll(HAN)) {
            const whom = WHOM_ZH.get(m[0][0]), thing = m[0].length === 2 ? bookZh.find(b => b.zh === m[0][1]) : undefined;
            if (whom && (thing || m[0].length === 1)) zhParts.push({ at: m.index, entry: whom }, ...(thing ? [{ at: m.index + 1, entry: thing.entry }] : []));
            else if (m[0].length > 1 || whole.trim().length === 1) zhParts.push({ at: m.index, run: m[0] });
        }
        zhParts.sort((a, b) => a.at - b.at);
    }

    // ---------- Spanish and English: phrases before words; the thing comes first, in English last ----------
    const said = split(text).map(w => right[w] ?? w).flatMap(w => w.split(' '));
    const parts: { entry?: Entry; word?: string }[] = [], unknown: string[] = [];
    const words = said.filter(w => !SMALL.has(w));
    for (let i = 0; i < words.length;) {
        let taken = 0;
        for (let n = Math.min(LONGEST, words.length - i); n > 0 && !taken; n--) {
            const k = key(words.slice(i, i + n)), trait = bookOfTraits.get(k), has = parts.some(p => p.entry?.kind === 'thing');
            // After the thing itself "rojo", "mujer" or "perro" say what it is like.
            const entry = has && trait ? trait : book.get(k) ?? trait;
            if (entry && !(n === 1 && CHATTER.has(words[i]) && entry.kind !== 'thing')) { parts.push({ entry }); taken = n; }
        }
        if (taken) { i += taken; continue; }
        if (PACKED.has(words[i]) && i < words.length - 1) { i++; continue; }
        if (!CHATTER.has(words[i])) { parts.push({ word: words[i] }); if (words[i].length > 2 && !/\d/.test(words[i])) unknown.push(words[i]); }
        i++;
    }
    if ([...parts, ...zhParts].some(p => p.entry?.kind === 'occasion' && !isGift(p.entry))) for (const all of [parts, zhParts]) for (let i = all.length - 1; i >= 0; i--) if (isGift(all[i].entry)) all.splice(i, 1);
    // Only words like "todo" or "algo": then these are what is meant.
    if (parts.length === 0 && zhParts.length === 0) for (const w of words) { parts.push({ word: w }); if (w.length > 3) unknown.push(w); }
    if (parts.length === 0 && zhParts.length === 0) return cheap || max ? { head: [], wishes: [], unknown: [], max, cheap, said: '' } : null;

    // One word that is the name of a whole part of the catalogue.
    const alone = parts.length === 1 && zhParts.length === 0 && words.length > 0 && (parts[0].word || parts[0].entry?.kind === 'trait') ? categoryCalled(words[words.length - 1]) : null;
    if (alone) return { head: [{ q: 1, find: [], grp: alone.groups.map(g => g.id), all: true }, plainWay(words[words.length - 1])], wishes: [], unknown: [], ...(max ? { max } : {}), ...(cheap ? { cheap } : {}), broad: true, said: words.join(' ') };

    type Part = { ways: Way[]; kind: Entry['kind'] | 'word'; soft?: boolean; like?: string; /** Which pet. */ pet?: number };
    const told = (e: Entry): Part => { const o = e.kind === 'occasion' ? OCCASIONS[e.id as number] : null; return { ways: waysOf(e), kind: e.kind, like: o?.like ?? (o?.who && o.own), pet: petOf(e), ...(isGift(e) ? { soft: true } : {}) }; };
    const all: Part[] = [
        ...parts.map((p): Part => (p.entry ? told(p.entry) : { ways: [plainWay(p.word!)], kind: 'word', soft: /\d|^.{1,2}$/.test(p.word!) })),
        ...zhParts.map((p): Part => (p.entry ? told(p.entry) : { ways: [hanWay(p.run!)], kind: 'word' })),
    ];
    const english = parts.length > 0 && parts.filter(p => p.entry).every(p => p.entry!.en) && parts.some(p => p.entry);
    const order = english || parts.length === 0 ? all.map((_, i) => i).reverse() : all.map((_, i) => i);
    const first = (kinds: Part['kind'][]) => order.find(i => kinds.includes(all[i].kind));
    // An unknown word before the thing is the thing ("estuche para lentes"); numbers and short words never are.
    const strong = order.find(i => all[i].kind === 'thing' || (all[i].kind === 'word' && !all[i].soft));
    const h = strong ?? first(['occasion']) ?? first(['shop']) ?? first(['trait']) ?? order[0];
    const rest = ` ${[...parts, ...zhParts].flatMap((p, i) => (i === h ? [] : [...namesOf(p.entry), ...('word' in p && p.word ? [p.word] : [])])).join(' ')} `;
    const head: Part = { ...all[h], ways: all[h].ways.map(({ not, ...way }) => (not && !new RegExp(not).test(rest) ? { ...way, not } : way)) };
    const wishes = all.filter((_, i) => i !== h).map((p): Wish => ({ w: p.kind === 'trait' || p.pet !== undefined ? 2 : p.kind === 'shop' || p.soft ? 1 : 3, ...(p.soft ? { soft: true } : {}), // "de maquillaje" is what is called so, not every lipstick.
        ways: p.pet !== undefined ? traitWays(p.pet) : p.kind === 'occasion' ? p.ways.slice(0, 1).flatMap(way => forSure({ ...way, q: 1 })) : p.kind === 'shop' ? p.ways : p.ways.map(({ all: _all, ...way }) => way),
    })).filter(w => w.ways.some(x => x.name || x.zh || x.all)).slice(0, 6);
    // Of what sells for a woman or a dog, first what says that it is for one.
    if (head.like) { const [es, zh] = head.like.split(';'); wishes.push({ w: 1.5, soft: true, ways: forSure(wayOf(list(es), list(zh))) }); }
    if (letter) { const name = ` (?:letra|inicial) ${letter} `; wishes.unshift({ w: 4, ways: [{ q: 1, name, find: [[name]] }] }); }
    const broad = head.kind === 'occasion' || head.kind === 'shop' || head.ways.some(w => w.all);
    const people = !broad && [...parts, ...zhParts].every(p => petOf(p.entry) === undefined) && !head.ways.some(w => w.grp?.some(g => PETS.includes(g)));
    const typed = words.filter(w => !CHATTER.has(w) && !PACKED.has(w) && w.length > 2).slice(0, 3).map(w => ` ${grown(w)} `);
    return {
        head: together(head.ways), wishes, ...(typed.length > 0 && head.ways.length < 3 ? { typed } : {}), unknown: [...new Set(unknown)], ...(max && max > 0 ? { max } : {}), ...(cheap ? { cheap } : {}), ...(broad ? { broad: true } : {}), ...(people ? { people: true } : {}),
        said: [...words.filter(w => !CHATTER.has(w)), ...zhParts.map(p => p.run ?? bookZh.find(b => b.entry === p.entry)!.zh)].join(' ').slice(0, 80),
    };
};

/** What the assistant made of a sentence the book could not read: things by their Spanish names, the best first. */
export const meantByThings = (names: string[], like: string[], more: { max?: number; cheap?: boolean; said: string }): Meant => ({
    head: together(names.slice(0, 8).map((n, i) => wayCalled(n, 1 - i * 0.06, i > 1))),
    wishes: like.slice(0, 4).map(w => { const known = bookOfTraits.get(key(split(w).filter(x => !SMALL.has(x)))); return { w: 2, ways: known ? waysOf(known) : [wayOf([w], [])] }; }).filter(w => w.ways.some(x => x.name)),
    unknown: [], broad: names.length > 2, ...more,
});
