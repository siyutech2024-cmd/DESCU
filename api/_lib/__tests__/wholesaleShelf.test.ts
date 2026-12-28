process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://test.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-key';

import { db, resetDb } from './helpers/fakeSupabase';
import { closeWholesale, sql } from './helpers/wholesaleDb';

const mockSays = jest.fn<Promise<unknown>, unknown[]>();
jest.mock('../lib/gemini', () => ({ ...jest.requireActual('../lib/gemini'), generateJson: (...a: unknown[]) => mockSays(...a) }));

jest.mock('../db/supabase', () => ({ supabase: jest.requireActual('./helpers/wholesaleDb').wholesaleSupabase }));

import { indexOf, soughtBy } from '../domain/wholesaleIndex';
import { CARDS, FOCUS, NO_DEPOT, TURNS, byDesign, commonOf, isSlug, optionsOf, type Ask } from '../domain/wholesaleShelf';
import { GROUP_IDS } from '../domain/wholesaleGroups';
import { SHOP_TYPES } from '../domain/shops';
import { arranged } from '../domain/wholesaleStock';
import { countChanged, countLater, detailOf, directory, everything, forgetRead, getReady, goodsBy, knownRefs, lookAt, newestOf, partsOf, propose, readNew, stockOf } from '../services/wholesaleCatalogue';

jest.setTimeout(60_000);
afterAll(closeWholesale);

let n = 0;
/** The first one is the newest. */
const make = (title_es: string, price = 9, over: object = {}) => {
    n++;
    return { code: `M-${String(n).padStart(4, '0')}`, title_es, title_zh: '', description_es: '', note_zh: '', images: [`https://x.mx/${n}.jpg`], tiers: [{ min: 12, price }], step: 12, shops: [], in_stock: true, status: 'active', created_at: new Date(Date.UTC(2026, 11, 20) - n * 60_000).toISOString(), ...over };
};
const bag = (size: string, design: string, price: number, over: object = {}) => make(`Bolsa de regalo ${size} · ${design} · 18 × 23 × 10 cm`, price, { title_zh: '小号礼品袋', ...over });
/** Codes begin with M-0001 again. */
const seed = (goods: () => object[]) => { n = 0; resetDb({ wholesale_products: goods() as any[] }); };
beforeEach(() => {
    mockSays.mockReset().mockRejectedValue(new Error('nobody there'));
    seed(() => [
        bag('grande', 'Unicornios', 15), bag('chica', 'Unicornios', 9), bag('mediana', 'Unicornios', 12), bag('chica', 'Flores de primavera', 9), bag('mediana', 'Ramos de flores', 12), bag('chica', 'Jardín de flores', 9),
        make('Cable USB tipo C de 1 m', 14), make('Cable USB tipo C de 2 m', 19, { depot: '7' }), make('Globo metálico', 3, { in_stock: false }), make('Peluche de oso', 40, { depot: '7' }),
    ]);
});
const codes = async (ask: Ask) => (await lookAt(ask)).cards.map(c => c.map(p => p.code));

describe('the shelf', () => {
    it('finds names in Spanish or Chinese, codes and categories, with or without accents and plurals', async () => {
        expect(await codes({ q: 'unicornio' })).toEqual([['M-0002', 'M-0003', 'M-0001']]);
        // Bags with flowers; the Chinese name of all of them says small.
        expect((await codes({ q: 'flor chicas' })).flat().sort()).toEqual(['M-0004', 'M-0005', 'M-0006']);
        expect(await codes({ q: 'JARDIN' })).toEqual([['M-0006']]);
        expect(await codes({ q: 'm-0007' })).toEqual([['M-0007']]);
        expect(await codes({ q: 'M7, m-10' })).toEqual([['M-0007'], ['M-0010']]);
        expect((await lookAt({ q: '礼品袋' })).products).toBe(6);
        expect((await codes({ q: 'electrónica' })).flat()).toEqual(['M-0007', 'M-0008']);
        expect((await lookAt({ q: '18x23x10' })).products).toBe(6);
        expect(await lookAt({ q: 'bicicleta' })).toMatchObject({ products: 0, cards: [] });
        // Under another name, from the middle of a word, and misspelled.
        expect((await codes({ q: 'globo' })).flat()).toEqual(['M-0009']);
        expect(await lookAt({ q: 'nicornio' })).toMatchObject({ designs: 1, near: false });
        expect(await lookAt({ q: 'peluhce' })).toMatchObject({ designs: 1, near: false, right: 'peluche' });
    });
    it('a sentence no name answers is read by the assistant, once', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        // Several of these are one plain word, and one of them has no Chinese name in the book.
        mockSays.mockResolvedValue({ things: ['juguete para perro', 'pelota', 'mordedera', 'peluche', 'cable usb', 'frisbee'], like: [] });
        const ask = { q: 'algo zutano para que mengano no se aburra' };
        expect((await codes(ask)).flat().sort()).toEqual(['M-0007', 'M-0008', 'M-0010']);
        expect((await codes(ask)).flat()).toHaveLength(3);
        expect(mockSays).toHaveBeenCalledTimes(1);
        // Nobody there to read it: nothing is found, and nothing breaks.
        mockSays.mockRejectedValue(new Error('nobody there'));
        expect(await lookAt({ q: 'zutano mengano perengano' })).toMatchObject({ designs: 0, cards: [] });
        jest.restoreAllMocks();
    });
    it('nobody waits for the assistant when every word is known: what comes nearest is shown at once', async () => {
        for (const q of ['cable usb morado', 'peluche rosa para perro', 'bolsa de regalo unicornoi negra']) expect([q, await lookAt({ q })]).toMatchObject([q, { near: true }]);
        expect(mockSays).not.toHaveBeenCalled();
        // A word that says nothing to us, and a need: these are read.
        mockSays.mockResolvedValue({ things: ['peluche'], like: [] });
        expect((await lookAt({ q: 'peluche sensorial zutano' })).designs).toBe(1);
        expect(mockSays).toHaveBeenCalledTimes(1);
        await lookAt({ q: 'cosas moradas con unicornio y cable' });
        expect(mockSays).toHaveBeenCalledTimes(2);
    });
    it('what is chosen from thousands stands ready: the kept answer at once, a new one behind it', async () => {
        jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout', 'queueMicrotask'] });
        try {
            seed(() => [make('Peluche de oso'), make('Taza de cerámica'), make('Cable USB')]);
            const q = 'día de las madres', first = await codes({ q });
            expect(first.flat().sort()).toEqual(['M-0001', 'M-0002']);
            const kept = () => (db.search_meanings ?? []).filter(m => m.side === 'ready');
            await new Promise(on => setTimeout(on, 20));
            expect(kept()).toHaveLength(1);
            // Something new came in: the kept answer is given until it is older, then once more while the new one is worked out.
            db.wholesale_products.push(make('Collar para mamá'));
            expect((await codes({ q })).flat()).toHaveLength(2);
            jest.setSystemTime(Date.now() + 50 * 60_000);
            expect((await codes({ q })).flat()).toHaveLength(2);
            await new Promise(on => setTimeout(on, 200));
            expect((await codes({ q })).flat()).toHaveLength(3);
            // The hourly job waits for the new one. Further pages, and what is one thing, are always worked out anew.
            db.wholesale_products.push(make('Perfume para dama'));
            jest.setSystemTime(Date.now() + 50 * 60_000);
            expect((await lookAt({ q }, {}, true)).designs).toBe(4);
            expect(await getReady()).toBeGreaterThan(20);
            expect((await codes({ q: 'peluche' })).flat()).toEqual(['M-0001']);
        } finally { jest.useRealTimers(); }
    });
    it('a necklace with an initial is one with a letter', async () => {
        seed(() => [make('Collar de acero inoxidable con dije letra M'), make('Collar de acero inoxidable con dije corazón')]);
        expect((await codes({ q: 'collar inicial' }))[0]).toEqual(['M-0001']);
        expect(await lookAt({ q: 'collar con inicial' })).toMatchObject({ near: false, exact: 1 });
    });
    it('for whom a thing is, its name says for sure: sneakers for women are no slippers, however the Chinese name is cut', async () => {
        seed(() => [
            ...Array.from({ length: 24 }, (_, i) => make(`Pantuflas para mujer modelo ${i + 1}`, 9, { title_zh: '女士拖鞋' })),
            make('Tenis para mujer color negro', 9, { title_zh: '女运动鞋 黑色' }), make('Tenis casuales para mujer color dorado', 9, { title_zh: '女板鞋 金色' }),
            make('Botas para mujer color negro', 9, { title_zh: '女靴 黑色' }), make('Zapatos para niños', 9, { title_zh: '童鞋' }), make('Calcetines para niños', 9, { title_zh: '童袜' }),
        ]);
        const found = async (q: string) => { const s = await lookAt({ q }); return [q, s.exact, s.cards.slice(0, s.exact).flat().map(p => p.code).sort()]; };
        for (const q of ['tenis para mujer', 'tenis de dama', 'sneakers for women', '女运动鞋']) expect(await found(q)).toEqual([q, 2, ['M-0025', 'M-0026']]);
        for (const [q, code] of [['botas para mujer', 'M-0027'], ['zapatos para niño', 'M-0028'], ['童鞋', 'M-0028'], ['calcetines para niño', 'M-0029'], ['童袜', 'M-0029']]) expect(await found(q)).toEqual([q, 1, [code]]);
        expect(await lookAt({ q: '女鞋' })).toMatchObject({ exact: 26, designs: 26 });
        // Of a colour the Chinese name is still a witness: this rose is a shape.
        seed(() => [make('Vela en forma de rosa', 9, { title_zh: '玫瑰蜡烛' }), make('Vela color rosa', 9, { title_zh: '蜡烛 粉色' })]);
        expect(await found('vela rosa')).toEqual(['vela rosa', 1, ['M-0002']]);
    });
    it('a short word counts as a word of its own', async () => {
        seed(() => [make('Cable micro USB'), make('Cable USB tipo C'), make('Diadema de moño'), make('Vela día de muertos')]);
        expect(await codes({ q: 'cable usb c' })).toEqual([['M-0002']]);
        expect(await codes({ q: 'día' })).toEqual([['M-0004']]);
    });
    it('what is meant goes first: the group that is called so, names that begin with the word, then what only its group says', async () => {
        seed(() => [make('Termómetro para niños'), make('Vaso con tapa', 9, { title_zh: '保温杯' }), make('Tapa para termo'), make('Termo de acero 600 ml')]);
        // The Chinese name of the cup says it keeps things warm; a lid is only for one; a thermometer is something else.
        expect(await codes({ q: 'termo' })).toEqual([['M-0004'], ['M-0002'], ['M-0003']]);
        seed(() => [make('Mochila transportadora para mascotas', 9, { filed: '宠物包' }), make('Bolsa no tejida'), make('Mochila escolar'), make('Bolsa de regalo grande')]);
        expect(await codes({ q: 'mochila' })).toEqual([['M-0003'], ['M-0001']]);
        expect((await codes({ q: 'bolsa de regalo' }))[0]).toEqual(['M-0004']);
        expect(soughtBy('bolsa de regalo')!.home).toEqual(['bolsas-de-regalo']);
        expect(soughtBy('unicornio')!.home).toBeUndefined();
    });
    it('without a match for everything it shows what has most of the words, and says so', async () => {
        expect(await lookAt({ q: 'cable usb morado' })).toMatchObject({ near: true, products: 2 });
        expect(await lookAt({ q: '生日礼品袋' })).toMatchObject({ near: true, products: 6 });
        expect(soughtBy('生日礼品袋')!.words.map(w => w.like[0])).toEqual(['% 生日 %', '% 礼品 %', '% 品袋 %']);
    });
    it('one card per design, its sizes from the cheapest up; what is sold out goes last', async () => {
        expect(await codes({ slug: 'bolsas-de-regalo' })).toEqual([['M-0002', 'M-0003', 'M-0001'], ['M-0004'], ['M-0005'], ['M-0006']]);
        db.wholesale_products.find(p => p.code === 'M-0002')!.in_stock = false;
        expect(await codes({ q: 'unicornios' })).toEqual([['M-0003', 'M-0001', 'M-0002']]);
        expect((await codes({})).slice(-1)).toEqual([['M-0009']]);
        // Two warehouses never have the same design, whatever they call it.
        db.wholesale_products.push(bag('chica', 'Unicornios', 8, { depot: '9' }));
        expect((await lookAt({ q: 'unicornios' })).designs).toBe(2);
    });
    it('the supplier says which products are one design in several colours', async () => {
        seed(() => ['rojo', 'azul', 'verde'].map((color, i) => make(`Globo látex color ${color} 25 pzas`, 20 + i, { family: 'WH-21-T1', depot: '21' })));
        const { cards, designs } = await lookAt();
        expect(designs).toBe(1);
        expect(optionsOf(cards[0])).toEqual(['rojo', 'azul', 'verde']);
        expect((await detailOf('M-0002'))!.sizes.map(p => p.code)).toEqual(['M-0001', 'M-0002', 'M-0003']);
    });
    it('narrows by group, motif, size and warehouse, and offers only what several designs have', async () => {
        expect(await lookAt({ slug: 'bolsas-de-regalo' })).toMatchObject({ category: 'regalos', group: 'bolsas-de-regalo', from: 9, to: 15, least: 12, kinds: [{ id: 'flores', designs: 3, picture: 'https://x.mx/4.jpg' }], sizes: [{ id: 'chica', designs: 3 }] });
        const narrowed = await lookAt({ slug: 'bolsas-de-regalo', kind: 'flores', size: 'mediana' });
        expect(narrowed.cards.flat().map(p => p.code)).toEqual(['M-0005']);
        expect(narrowed.kinds!.map(k => k.id)).toEqual(['flores']);
        expect((await codes({ depot: '7' })).flat().sort()).toEqual(['M-0008', 'M-0010']);
        expect((await lookAt({ depot: NO_DEPOT })).products).toBe(8);
        expect((await lookAt({})).kinds).toEqual([]); // between bags and cables a motif says nothing
    });
    it('counts every category for the way on, in the order of the page', async () => {
        expect((await lookAt({})).categories!.map(c => [c.id, c.designs])).toEqual([['regalos', 4], ['fiesta', 1], ['juguetes', 1], ['electronica', 2]]);
        expect((await lookAt({ q: 'cable' })).categories!.map(c => [c.id, c.designs])).toEqual([['electronica', 2]]);
        const held = await directory();
        expect(held.find(c => c.id === 'electronica')).toMatchObject({ designs: 2, products: 2, from: 14, to: 19, least: 12, groups: [{ id: 'cables-y-cargadores', designs: 2 }] });
        // A catalogue with one category starts inside it.
        seed(() => db.wholesale_products.filter(p => p.title_es.startsWith('Bolsa')));
        expect(await lookAt()).toMatchObject({ category: 'regalos', group: 'bolsas-de-regalo' });
        expect([isSlug('regalos'), isSlug('globos'), isSlug('nada')]).toEqual([true, true, false]);
    });
    it('is counted again after an answer: nobody waits for it, and nothing is counted twice in a row', async () => {
        const designs = async () => (await lookAt()).designs, later = async () => (await sql('select public.wholesale_catch_up() as r'))[0].r;
        expect(await designs()).toBe(8);
        await sql(`update public.wholesale_products set status = 'hidden' where code = 'M-0007'`);
        await sql(`update public.wholesale_state set counted_at = now() - interval '5 minutes'`);
        expect(await designs()).toBe(8); // the numbers there were
        expect(await later()).toBe(true);
        expect(await designs()).toBe(7);
        expect(await later()).toBe(false); // just done
        // A count that takes long has more time until the next one.
        await sql(`update public.wholesale_products set status = 'hidden' where code = 'M-0008'`);
        await sql(`update public.wholesale_state set counted_at = now() - interval '1 minute', took = interval '20 seconds'`);
        expect(await later()).toBe(false);
        await sql(`update public.wholesale_state set counted_at = now() - interval '4 minutes'`);
        expect(await later()).toBe(true);
        expect(await designs()).toBe(6);
        // Nothing a customer sees changed since, so there is nothing to count. That counting puts another size in front does not count.
        await sql(`update public.wholesale_products set updated_at = now() - interval '2 hours', lead = not lead`);
        await sql(`update public.wholesale_state set counted_at = now() - interval '1 hour'`);
        expect(await later()).toBe(false);
        await sql(`update public.wholesale_products set depot = '7' where code = 'M-0010'`);
        expect(await later()).toBe(true);
    });
    it('after a change it is counted half a minute later, once for many changes, without anybody looking', async () => {
        const counted = async () => (await sql('select sum(designs)::integer as n from public.wholesale_counts'))[0].n;
        await sql(`update public.wholesale_products set status = 'hidden' where code in ('M-0007', 'M-0008')`);
        await sql(`update public.wholesale_state set counted_at = now() - interval '5 minutes'`);
        const wait = jest.spyOn(global, 'setTimeout').mockImplementation(((run: () => void, ms: number) => { waits.push([run, ms]); return { unref: () => undefined }; }) as never), waits: [() => void, number][] = [];
        db.search_meanings = [{ side: 'ready', q: 'x', meaning: {} }, { side: 'mayoreo', q: 'y', meaning: {} }];
        try { countChanged(); countChanged(); } finally { wait.mockRestore(); }
        expect(waits.map(([, ms]) => ms)).toEqual([31_000]);
        expect(await counted()).toBe(8);
        waits[0][0]();
        for (let i = 0; i < 100 && await counted() !== 6; i++) await new Promise(r => setTimeout(r, 20));
        expect(await counted()).toBe(6);
        // Answers that stand ready may show what is hidden now: they go; what the assistant made of a sentence stays true.
        for (let i = 0; i < 100 && db.search_meanings.length > 1; i++) await new Promise(r => setTimeout(r, 20));
        expect(db.search_meanings.map(m => m.side)).toEqual(['mayoreo']);
        // Somebody who only looks has it done at once.
        await sql(`update public.wholesale_products set status = 'active' where code = 'M-0007'`);
        await sql(`update public.wholesale_state set counted_at = now() - interval '5 minutes'`);
        countLater();
        for (let i = 0; i < 100 && await counted() !== 7; i++) await new Promise(r => setTimeout(r, 20));
        expect(await counted()).toBe(7);
    });
    it('cheapest first, one screen at a time, every design once', async () => {
        seed(() => Array.from({ length: 60 }, (_, i) => make(`Globo ${i}`, 60 - i)));
        const pages = await Promise.all([1, 2, 3].map(page => lookAt({ cheap: true, page })));
        expect(pages.map(p => p.cards.length)).toEqual([CARDS, CARDS, 12]);
        expect(pages[0]).toMatchObject({ pages: 3, designs: 60 });
        expect(pages.flatMap(p => p.cards.map(c => c[0].tiers[0].price))).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
        expect((await lookAt({ page: 9 })).cards).toEqual([]);
        expect(pages[1].categories).toBeUndefined();
        const newest = await Promise.all([1, 2, 3].map(page => lookAt({ page })));
        expect(new Set(newest.flatMap(p => p.cards.map(c => c[0].code))).size).toBe(60);
        expect(newest[0].cards[0][0].code).toBe('M-0001');
    });
    it('goods of all kinds take turns, so that the first screen shows how much there is', async () => {
        seed(() => [...Array.from({ length: 30 }, (_, i) => make(`Globo ${i}`)), ...Array.from({ length: 30 }, (_, i) => make(`Mochila ${i}`)), make('Perfume')]);
        const first = (await lookAt()).cards.map(c => c[0].group);
        expect(first.slice(0, 5)).toEqual(['globos', 'mochilas', 'perfumes', 'globos', 'mochilas']);
        const all = await Promise.all([1, 2, 3].map(page => codes({ page })));
        expect(new Set(all.flat(2)).size).toBe(61);
    });
    it('sizes of a design and others of its kind', async () => {
        const one = (await detailOf('m-0001'))!;
        expect(one.sizes.map(p => p.code)).toEqual(['M-0002', 'M-0003', 'M-0001']);
        expect((await detailOf('M-0007'))!.sizes.map(p => p.code)).toEqual(['M-0007']);
        expect((await detailOf('M-0004'))!.similar.map(p => p.code).slice(0, 2).sort()).toEqual(['M-0005', 'M-0006']); // flowers first
        expect(await detailOf('M-9999')).toBeNull();
        expect((await goodsBy(['M-0003', 'm-0001', 'M-0777'])).map(p => p.code)).toEqual(['M-0003', 'M-0001']);
    });
    it('proposes a list for a shop and a budget, also when nothing is meant for that shop', async () => {
        const party = await propose('fiestas', 1000);
        expect(party.suited).toBe(true);
        expect(party.list).toMatch(/^M-\d{4}\.\d+(_M-\d{4}\.\d+)*$/);
        expect(await propose('mascotas', 1000)).toMatchObject({ suited: false });
        seed(() => []);
        expect(await propose('papeleria', 1000)).toEqual({ products: [], list: '', suited: false });
    });
    it('a first order is made of what such a shop lives on, of as few warehouses as the money is worth', async () => {
        const kinds = ['Cuaderno', 'Pluma azul', 'Tijeras', 'Calcomanía', 'Bolsa de regalo', 'Listón', 'Globo'], goods: object[] = [];
        for (const depot of ['1', '2', '3']) for (const kind of kinds) for (let i = 0; i < 6; i++) goods.push(make(`${kind} ${i}`, 10 + i, { depot }));
        for (let i = 0; i < 40; i++) goods.push(make(`Perfume ${i}`, 10, { depot: '1' }));
        seed(() => goods);
        const small = await propose('papeleria', 3000);
        expect(new Set(small.products.map(p => p.depot)).size).toBe(1);
        expect(small.products.some(p => p.group === 'perfumes')).toBe(false);
        expect(new Set(small.products.map(p => p.group)).size).toBeGreaterThan(5);
        expect(new Set((await propose('papeleria', 12_000)).products.map(p => p.depot)).size).toBe(2);
    });
});

describe('what is written next to a product', () => {
    it('knows every group and every shop', () => {
        expect([...TURNS].sort()).toEqual([...GROUP_IDS].sort());
        expect(Object.keys(FOCUS).sort()).toEqual([...SHOP_TYPES].sort());
        for (const groups of Object.values(FOCUS)) for (const g of groups) expect(GROUP_IDS).toContain(g);
    });
    it('cuts names into words both ways', () => {
        const { words, heading } = indexOf({ title_es: 'Moño para niña 30 × 40 cm', title_zh: '生日礼品袋' });
        expect(words).toBe(' mono para nina 30x40 cm 生日 日礼 礼品 品袋 袋 ');
        expect(heading).toBe(' mono para nina 30x40 cm | 生日礼品袋 ');
        expect(soughtBy('  de la ')!.words.map(w => w.like[0])).toEqual(['% de %', '% la %']);
        expect(soughtBy('')).toBeNull();
        expect(soughtBy("100% _' algodón")!.words.map(w => w.like[0])).toEqual(['% 100 %', '% algodon%']);
    });
    it('tells options apart, and what they have in common', () => {
        const names = (...all: string[]) => all.map((title_es, i) => ({ code: `M-${i}`, title_es }));
        expect(optionsOf(names('Vaso color azul marino 500 ml', 'Vaso color rojo 500 ml'))).toEqual(['azul marino', 'rojo']);
        expect(commonOf(names('Vaso color azul marino 500 ml', 'Vaso color rojo 500 ml'))).toBe('Vaso 500 ml');
        expect(optionsOf(names('Caja 10 × 20 cm', 'Caja 10 × 30 cm'))).toEqual(['10 × 20 cm', '10 × 30 cm']);
        expect(optionsOf(names('Caja', 'Caja'))).toEqual(['M-0', 'M-1']);
        expect(byDesign([{ code: 'a', first: 1 }, { code: 'b', first: null }, { code: 'c', first: 1 }]).map(l => l.map(p => p.code))).toEqual([['a', 'c'], ['b']]);
    });
});

describe('for other machines', () => {
    it('everything by number, and the day something changed', async () => {
        const all: string[] = [], first: (number | null)[] = [];
        for await (const some of everything()) { all.push(...some.map(p => p.code)); first.push(...some.map(p => p.first)); }
        expect(all).toEqual(Array.from({ length: 10 }, (_, i) => `M-${String(i + 1).padStart(4, '0')}`));
        expect(first.slice(0, 4)).toEqual([1, 1, 1, null]);
        const some: string[] = [];
        for await (const part of everything({ slug: 'electronica' })) some.push(...part.map(p => p.code));
        expect(some).toEqual(['M-0007', 'M-0008']);
        expect(await partsOf(4)).toMatchObject([{ part: 1, goods: 4 }, { part: 2, goods: 4 }, { part: 3, goods: 2 }]);
        expect((await newestOf(undefined, 3)).map(x => [x.product.code, x.sizes])).toEqual([['M-0002', 3], ['M-0004', 1], ['M-0005', 1]]);
    });
});

describe('the stock of the back office', () => {
    beforeEach(() => seed(() => [
        { code: 'M-0001', title_es: 'Bolsa de regalo', title_zh: '礼品袋', note_zh: 'WH-11 | DS-1', depot: '11', supplier_sku: 'KK-77' },
        { code: 'M-0002', title_es: 'Sw071', depot: '7', status: 'hidden', doubt: '疑似品牌' },
        { code: 'M-0003', title_es: 'Globo', title_zh: '气球', depot: '7', in_stock: false },
    ].map((r, i) => ({ title_zh: '', note_zh: '', description_es: '', shops: [], images: [], tiers: [{ min: 1, price: 1 }], step: 1, in_stock: true, status: 'active', created_at: `2026-12-0${3 - i}`, ...r }))));
    const found = async (ask: object) => (await stockOf(ask)).products.map(p => p.code);
    it('counts for every filter, and changes exactly what it shows', async () => {
        const all = arranged(await stockOf({}));
        expect(all).toMatchObject({ total: 3, found: 3, shows: { all: 3, active: 2, hidden: 1, out: 1, doubt: 1 }, unsorted: 1 });
        expect(all.depots.map(d => [d.id, d.count])).toEqual([['7', 2], ['11', 1]]);
        expect(all.categories.map(c => [c.id, c.count])).toEqual([['regalos', 1], ['fiesta', 1], ['otros', 1]]);
        expect(await found({ depot: '7', show: 'out' })).toEqual(['M-0003']);
        expect(await found({ q: 'ds-1' })).toEqual(['M-0001']);
        expect(await found({ q: 'kk-77 礼品' })).toEqual(['M-0001']);
        expect(await found({ slug: 'globos' })).toEqual(['M-0003']);
        expect(await found({ show: 'doubt' })).toEqual(['M-0002']);
        // Signs with a meaning of their own in a database are only signs.
        expect(await found({ q: "%_'\\" })).toEqual([]);
    });
    it('knows the warehouse and the reference of the first products from their note, and writes nothing into them', async () => {
        await lookAt();
        await sql(`insert into wholesale_products (code, title_es, note_zh, tiers) values ('M-0900', 'Lámpara de mesa', 'WH-09 | DS-MX-00077 | 友购 | 进价 60', '[{"min": 6, "price": 80}]')`);
        forgetRead();
        // Its own page is the first that a new server is asked for.
        expect((await detailOf('m-0900'))?.product).toMatchObject({ code: 'M-0900', depot: '9', group: 'luces' });
        expect(await goodsBy(['M-0900'])).toHaveLength(1);
        expect((await lookAt({ depot: '9' })).designs).toBe(1);
        expect((await knownRefs(['DS-MX-00077'])).map(k => k.code)).toEqual(['M-0900']);
        expect((await stockOf({ depot: '9' })).products[0]).toMatchObject({ depot: '9', ref: 'DS-MX-00077' });
        expect(await sql(`select depot, ref, title_es from wholesale_products where code = 'M-0900'`)).toEqual([{ depot: null, ref: null, title_es: 'Lámpara de mesa' }]);
    });
    it('changes everything that is meant, a piece at a time', async () => {
        await lookAt();
        const [{ n }] = await sql('select count(*)::int n from wholesale_products');
        await sql('update wholesale_products set in_stock = true');
        const lefts: number[] = [];
        for (let left = 1; left > 0 && lefts.length < 50;) { [{ left }] = await sql(`select (wholesale_change(null, '{}', '{"in_stock": false}', 2)->>'left')::int as left`) as { left: number }[]; lefts.push(left); }
        expect(lefts).toEqual(Array.from({ length: Math.ceil(n / 2) }, (_, i) => Math.max(0, n - 2 * (i + 1))));
        expect(await sql('select count(*)::int n from wholesale_products where in_stock')).toEqual([{ n: 0 }]);
    });
    it('reads what somebody wrote into the database by hand', async () => {
        await lookAt();
        await sql(`insert into wholesale_products (title_es, tiers) values ('Lámpara de mesa', '[{"min": 6, "price": 80}]')`);
        expect((await lookAt({ q: 'lampara' })).designs).toBe(0);
        forgetRead();
        expect(await readNew()).toBe(1);
        expect((await lookAt({ q: 'lampara' })).cards[0][0]).toMatchObject({ group: 'luces', category: 'electronica' });
        // A name changed by hand is read again as well.
        await sql(`update wholesale_products set title_es = 'Mochila' where title_es = 'Lámpara de mesa'`);
        await readNew({ now: true });
        expect((await lookAt({ q: 'mochila' })).designs).toBe(1);
    });
});
