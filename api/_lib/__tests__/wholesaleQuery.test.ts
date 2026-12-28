import { FOR_PEOPLE, canon, isNeed, meantBy, meantByThings, rightWord, slipOf } from '../domain/wholesaleQuery';
import { groupById } from '../domain/wholesaleGroups';
import { OCCASIONS, SHOP_WORDS, THINGS, TRAITS } from '../domain/wholesaleThings';
import { FOCUS } from '../domain/wholesaleShelf';

const names = (way: { name?: string; start?: string } | undefined, text: string) => new RegExp(way?.name ?? way?.start ?? '$^').test(` ${text} `);
const wish = (q: string, i = 0) => meantBy(q)!.wishes[i]?.ways[0];

describe('the book of words', () => {
    test('every group it names exists, and every thing an occasion sells is in it', () => {
        for (const line of THINGS) for (const g of (/@\+?([a-z, -]+)/.exec(line)?.[1] ?? '').split(',').map(x => x.trim()).filter(Boolean)) expect([line.slice(0, 30), g, g === 'merceria' || !!groupById(g)]).toEqual([line.slice(0, 30), g, true]);
        for (const o of OCCASIONS) for (const t of o.things.split(',').map(x => x.trim())) expect([t, meantBy(t)!.unknown]).toEqual([t, []]);
        expect(Object.keys(SHOP_WORDS).sort()).toEqual(Object.keys(FOCUS).sort());
    });
    test('every pattern can be read, also by PostgreSQL (no lookbehind, no \\p)', () => {
        for (const line of [...THINGS, ...TRAITS]) for (const way of meantBy(line.split(',')[0].split(';')[0].replace('^', ''))!.head) for (const p of [way.name, way.start, way.after, way.not]) if (p) { expect(() => new RegExp(p)).not.toThrow(); expect(p).not.toMatch(/\(\?<|\\p/); }
    });
    test('PostgreSQL keeps 32 patterns ready: no search needs more', () => {
        for (const q of [...OCCASIONS.map(o => o.said.split(',')[0]), 'cepillo para perro grande rojo de plástico', 'toalla azul chica para gato']) {
            const { head, wishes } = meantBy(q)!, all = new Set([...head, ...wishes.flatMap(w => w.ways)].flatMap(w => [w.name, w.start, w.after, w.not, ...(head.includes(w) ? w.find.flat() : [])]).filter(Boolean));
            expect([q, all.size, all.size <= 29]).toEqual([q, all.size, true]);
        }
    });
});

describe('what somebody means', () => {
    test('one and many are the same', () => { for (const [a, b] of [['arete', 'aretes'], ['flor', 'flores'], ['luz', 'luces'], ['lapiz', 'lapices'], ['dulce', 'dulces'], ['diente', 'dientes']]) expect(canon(a)).toBe(canon(b)); });
    test('a phrase before its words: a brush for hair is no brush for teeth, and "pelo" is "cabello"', () => {
        const [head] = meantBy('cepillo de pelo')!.head;
        expect(names(head, 'cepillo para el cabello')).toBe(true);
        expect(names(head, 'cepillo de dientes')).toBe(false);
        expect(names(head, 'pelota saltarina')).toBe(false);
    });
    test('the Chinese name tells a pen from a feather', () => expect(meantBy('plumas')!.head[0].zh!.flat()).toContain('% 笔 %'));
    test('what is said around the thing does not count', () => {
        for (const q of ['quiero comprar vasos', 'busco vasos por mayoreo', '¿tienen vasos?', 'vasos', 'necesito unos vasos para mi tienda']) expect(names(meantBy(q)!.head[0], 'vaso 30 oz')).toBe(true);
        expect(meantBy('quiero comprar vasos')!.wishes).toEqual([]);
    });
    test('first the thing, then what it should be like', () => {
        expect(names(meantBy('mochila rosa para niña')!.head[0], 'mochila escolar')).toBe(true);
        expect(names(wish('mochila rosa para niña'), 'mochila color rosa')).toBe(true);
        expect(names(wish('estuche para lentes'), 'estuche para lentes')).toBe(true);
        expect(names(meantBy('estuche para lentes')!.head[0], 'estuche cuadrado')).toBe(true);
        expect(names(meantBy('set de cuchillos')!.head[0], 'cuchillo para fruta')).toBe(true);
    });
    test('prices, cheap, codes, ages', () => {
        expect(meantBy('vasos menos de 20 pesos')).toMatchObject({ max: 20, wishes: [] });
        expect(meantBy('calcetines baratos')).toMatchObject({ cheap: true, wishes: [] });
        expect(meantBy('M-0005, m7')).toMatchObject({ codes: ['M-0005', 'M-0007'] });
        expect(meantBy('juguetes para niños de 8 años')!.wishes).toHaveLength(1);
        expect(meantBy('   ')).toBeNull();
    });
    test('a day, an occasion or a kind of shop is many things', () => {
        for (const q of ['día de las madres', 'regalo para mi mamá', '10 de mayo', '母亲节', 'regreso a clases', '14 de febrero', 'cosas para papelería', 'recuerditos']) { expect([q, meantBy(q)!.broad]).toEqual([q, true]); expect(meantBy(q)!.head.length).toBeGreaterThan(4); }
    });
    test('a gift for a day is asked about the day; what is for pets is no gift for her; of what is for him first what says so', () => {
        const day = meantBy('día del padre')!;
        for (const q of ['regalo día del padre', 'regalos para el día del padre', '父亲节礼物']) expect([q, meantBy(q)!.head]).toEqual([q, day.head]);
        for (const q of ['san valentín', 'día del amor y la amistad', 'regalos san valentín']) expect([q, meantBy(q)!.head]).toEqual([q, meantBy('14 de febrero')!.head]);
        const her = meantBy('regalo para mujer')!, necklace = her.head.find(w => w.start && new RegExp(w.start).test(' collar para gato '))!;
        expect([new RegExp(necklace.not!).test(' collar para gato 30 cm '), new RegExp(necklace.not!).test(' collar corazon ')]).toEqual([true, false]);
        expect(her.wishes).toMatchObject([{ soft: true }]);
        expect(names(wish('regalo para mi novio'), 'cartera para hombre')).toBe(true);
        expect(meantBy('peluche para regalo')!.wishes).toMatchObject([{ soft: true }]);
    });
    test('for whom something is or for what day, the Spanish name says for sure; of a colour the Chinese one is a witness', () => {
        for (const q of ['tenis para mujer', 'reloj para hombre', 'soporte para auto', 'tijeras para cocina', 'globo para bautizo', '女鞋', '男袜']) expect([q, 'after' in wish(q), 'zh' in wish(q), !!meantBy(q)!.wishes[0].ways[1].zh]).toEqual([q, false, false, true]);
        expect([!!wish('vela rosa').after, !!wish('vela rosa').zh]).toEqual([true, true]);
        // One sign in front says for whom, unless it is part of another word.
        expect(['女鞋', '男鞋', '童鞋', '女运动鞋', '女表'].map(q => names(meantBy(q)!.head[0], q === '女表' ? 'reloj' : q === '女运动鞋' ? 'tenis' : 'zapatos'))).toEqual([true, true, true, true, true]);
        for (const q of ['女王', '美女', '童话书']) expect([q, meantBy(q)!.wishes]).toEqual([q, []]);
        expect(['鞋', 'shoes', 'zapatos'].map(q => names(meantBy(q)!.head[0], 'zapatos'))).toEqual([true, true, true]);
    });
    test('a comb is none for pets, a painting no chequered bag: unless somebody says so', () => {
        const refused = (q: string, name: string) => meantBy(q)!.head.some(w => !!w.not && new RegExp(w.not).test(` ${name} `));
        expect([refused('peine', 'peine para mascota'), refused('plato', 'plato para perro'), refused('cuadro', 'mochila a cuadros'), refused('cuadro', 'cuadro decorativo'), refused('cuadros decorativos', 'set de cuadros')]).toEqual([true, true, true, false, false]);
        for (const [q, name] of [['reloj para hombre', 'bolsa de regalo chica para caballero reloj'], ['sudadera', 'sueter para mascota 6xl'], ['tenis', 'pelota de tenis'], ['vestido para niña', 'arnes para mascota princesa'], ['vestido para niña', 'arnes con correa para gato mono princesa']]) expect([q, refused(q, name)]).toEqual([q, true]);
        for (const [q, name] of [['sudadera para perro', 'sudadera para perro'], ['vestido para mascota', 'vestido para mascota'], ['reloj', 'reloj de bolsillo']]) expect([q, refused(q, name)]).toEqual([q, false]);
        for (const q of ['peine para mascota', 'peine quitanudos mascota', 'peine perro', 'peine para gato', 'dog comb', 'comb for dogs']) expect([q, refused(q, 'peine para mascota')]).toEqual([q, false]);
    });
    test('what is for pets seldom says for which: a shampoo for pets will do for a dog, one for cats will not', () => {
        for (const q of ['shampoo para perro', 'dog shampoo', 'shampoo perro']) {
            const [, any] = meantBy(q)!.wishes[0].ways;
            expect([q, meantBy(q)!.wishes.length, any.all, any.grp]).toEqual([q, 1, true, expect.arrayContaining(['aseo-de-mascotas', 'mascotas-otros'])]);
            expect([q, names(any, 'shampoo para mascota'), new RegExp(any.not!).test(' shampoo para gato '), new RegExp(any.not!).test(' shampoo para mascota ')]).toEqual([q, true, true, false]);
        }
        for (const q of ['bolsas para popó de perro', 'bolsa popo', 'poop bags']) expect([q, names(meantBy(q)!.head[0], 'bolsas para desechos de mascota')]).toEqual([q, true]);
        expect(names(meantBy('dog brush')!.head[0], 'cepillo para mascota')).toBe(true);
        expect(names(wish('mochila a cuadros'), 'mochila a cuadros')).toBe(true);
        for (const [q, people] of [['babero', true], ['corbata negra', true], ['babero perro', undefined], ['correa', undefined], ['mascotas', undefined], ['regalo para mujer', undefined]] as const) expect([q, meantBy(q)!.people]).toEqual([q, people]);
        expect(FOR_PEOPLE.ways[0].grp).toEqual(expect.arrayContaining(['bebes', 'prendas'])); expect(FOR_PEOPLE.ways[0].grp).not.toContain('aseo-de-mascotas');
        const said = (q: string, name: string) => meantBy(q)!.wishes[0].ways.filter(w => names(w, name)).map(w => w.q);
        expect([said('calcetines bebé', 'calcetines para bebe'), said('calcetines bebé', 'calcetines para ninos'), said('mochila niña', 'mochila escolar')]).toEqual([[1], [0.5], [0.5]]);
    });
    test('what is called after what it is for is a thing of its own', () => {
        for (const [q, name] of [['toallas desmaquillantes', 'toallitas desmaquillantes 30 pzas'], ['cable auxiliar', 'cable de audio color negro'], ['lentes para nadar', 'goggles de natacion'], ['guantes de cocina', 'guante para horno de algodon'], ['caja para herramientas', 'caja de herramientas 19'], ['crema de manos', 'crema para manos 30 ml'], ['salero', 'especiero giratorio'], ['dominó', 'domino de 42 fichas'], ['poop bag', 'bolsas para desechos de mascota']]) expect([q, meantBy(q)!.head.some(w => names(w, name))]).toEqual([q, true]);
        expect(names(meantBy('raqueta de bádminton')!.head[0], 'raqueta de badminton')).toBe(true);
        expect(new RegExp(meantBy('raqueta')!.head[0].not!).test(' raqueta matamosquitos ')).toBe(true);
    });
    test('after "letra" a single letter is the one that is wanted', () => {
        for (const q of ['globo letra a', 'globo dorado con letra A', 'collar con inicial a', 'globo letra A de 16 pulgadas']) { expect([q, names(wish(q), 'globo mylar letra a color dorado')]).toEqual([q, true]); expect([q, names(wish(q), 'globo mylar letra m color dorado')]).toEqual([q, false]); }
        expect(meantBy('globo letra y numero')!.wishes.flatMap(w => w.ways.map(x => x.name)).some(p => p?.endsWith(' y '))).toBe(false);
    });
    test('a need is told from a name, and a slip of the finger from another word', () => {
        for (const q of ['algo para vender afuera de una escuela', 'cosas bonitas para niñas', '适合学校门口卖的小东西', 'something to sell at school']) expect([q, isNeed(q)]).toEqual([q, true]);
        for (const q of ['sombrero vaquero niña', 'venda elástica', 'lámpara solar jardín', '发夹', 'cosmetiquera']) expect([q, isNeed(q)]).toEqual([q, false]);
        expect([slipOf('peluhce', 'peluche'), slipOf('vela', 'bela'), slipOf('autismo', 'auto'), slipOf('escuela', 'escala')]).toEqual([true, true, false, true]);
    });
    test('English and Chinese ask for the same thing', () => {
        for (const q of ['hair clips', '发夹', 'cheap hair clips', '我想要批发一些发夹']) expect(names(meantBy(q)!.head[0], 'pinza para el cabello')).toBe(true);
        expect(names(meantBy('red backpack')!.head[0], 'mochila')).toBe(true);
        expect(names(wish('生日气球'), 'cumpleanos')).toBe(true);
    });
    test('misspelt words are put right', () => {
        for (const [wrong, right] of [['mochlas', 'mochila'], ['audifnos', 'audifono'], ['llabero', 'llavero'], ['cepiyo', 'cepillo'], ['basos', 'vaso'], ['juguetez', 'juguete']]) expect([wrong, rightWord(wrong)]).toEqual([wrong, right]);
        expect(rightWord('xqzwk')).toBeNull();
        expect(names(meantBy('mochlas', { mochlas: 'mochila' })!.head[0], 'mochila')).toBe(true);
    });
    test('patterns stay harmless whatever is typed', () => {
        for (const q of ["'; drop table x; --", '((((', '%_%', '\\d+', '.*', 'a'.repeat(80), '🎁🎁', '+++']) { const m = meantBy(q); for (const w of m?.head ?? []) for (const p of [w.name, w.start, w.after]) if (p) expect(() => new RegExp(p)).not.toThrow(); }
    });
    test('what the assistant names is looked for like any other thing', () => {
        const m = meantByThings(['dulce', 'llavero', 'cosa rara'], ['rojo'], { said: 'algo para vender' });
        expect(names(m.head[1], 'llavero')).toBe(true);
        expect(names(m.wishes[0].ways[0], 'color rojo')).toBe(true);
    });
});
