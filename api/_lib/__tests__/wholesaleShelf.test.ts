import { publicWholesale } from '../domain/wholesale';
import type { WholesaleProduct } from '../domain/wholesaleOrder';
import { CARDS, NO_DEPOT, bySizes, directory, isSlug, propose, shelf, similarTo, sizesOf, type Ask } from '../domain/wholesaleShelf';
import { pick, stock, unsorted } from '../domain/wholesaleStock';
import type { StoredWholesale } from '../domain/wholesale';

let n = 0;
const make = (title_es: string, price = 9, over: object = {}): WholesaleProduct => {
    n++;
    return publicWholesale({ id: `p${n}`, code: `M-${String(n).padStart(4, '0')}`, title_es, title_zh: '', description_es: '', note_zh: '', images: [`${n}.jpg`], tiers: [{ min: 12, price }], step: 12, in_stock: true, status: 'active', created_at: '2026-12-01', ...over });
};
const bag = (size: string, design: string, price: number, over: object = {}) => make(`Bolsa de regalo ${size} · ${design} · 18 × 23 × 10 cm`, price, { title_zh: '小号礼品袋', ...over });
let goods: WholesaleProduct[];
beforeEach(() => {
    n = 0;
    goods = [
        bag('grande', 'Unicornios', 15), bag('chica', 'Unicornios', 9), bag('mediana', 'Unicornios', 12), bag('chica', 'Flores de primavera', 9), bag('mediana', 'Ramos de flores', 12), bag('chica', 'Jardín de flores', 9),
        make('Cable USB tipo C de 1 m', 14), make('Cable USB tipo C de 2 m', 19, { depot: '7' }), make('Globo metálico', 3, { in_stock: false }), make('Peluche de oso', 40, { depot: '7' }),
    ];
});
const codes = (ask: Ask) => shelf(goods, ask).cards.map(c => c.map(p => p.code));

describe('the shelf', () => {
    it('finds names in Spanish or Chinese, codes and categories, with or without accents and plurals', () => {
        expect(codes({ q: 'unicornio' })).toEqual([['M-0002', 'M-0003', 'M-0001']]);
        expect(codes({ q: 'flor chicas' })).toEqual([['M-0004'], ['M-0006']]);
        expect(codes({ q: 'JARDIN' })).toEqual([['M-0006']]);
        expect(codes({ q: 'm-0007' })).toEqual([['M-0007']]);
        expect(shelf(goods, { q: '礼品袋' }).products).toBe(6);
        expect(codes({ q: 'electrónica' }).flat()).toEqual(['M-0007', 'M-0008']);
        expect(shelf(goods, { q: '18x23x10' }).products).toBe(6);
        expect(shelf(goods, { q: 'bicicleta' })).toMatchObject({ products: 0, near: false, cards: [] });
    });
    it('without a match for everything it shows what has most of the words, and says so', () => {
        expect(shelf(goods, { q: 'cable usb morado' })).toMatchObject({ near: true, products: 2 });
        expect(shelf(goods, { q: '生日礼品袋' })).toMatchObject({ near: true, products: 6 });
    });
    it('one card per design, its sizes from the cheapest up; what is sold out goes last', () => {
        expect(codes({ slug: 'bolsas-de-regalo' })).toEqual([['M-0002', 'M-0003', 'M-0001'], ['M-0004'], ['M-0005'], ['M-0006']]);
        goods[1].in_stock = false;
        expect(codes({ q: 'unicornios' })).toEqual([['M-0003', 'M-0001', 'M-0002']]);
        expect(codes({}).slice(-1)).toEqual([['M-0009']]);
        // Two warehouses never have the same design, whatever they call it.
        goods.push(bag('chica', 'Unicornios', 8, { depot: '9' }));
        expect(shelf(goods, { q: 'unicornios' }).designs).toBe(2);
    });
    it('narrows by group, motif, size and warehouse, and offers only what several designs have', () => {
        const all = shelf(goods, { slug: 'bolsas-de-regalo' });
        expect(all).toMatchObject({ category: 'regalos', group: 'bolsas-de-regalo', from: 9, to: 15, least: 12, kinds: [{ id: 'flores', designs: 3, picture: '4.jpg' }], sizes: [{ id: 'chica', designs: 3 }] });
        expect(codes({ slug: 'bolsas-de-regalo', kind: 'flores', size: 'mediana' })).toEqual([['M-0005']]);
        expect(codes({ depot: '7' }).flat().sort()).toEqual(['M-0008', 'M-0010']);
        expect(shelf(goods, { depot: NO_DEPOT }).products).toBe(8);
        expect(shelf(goods, {}).kinds).toEqual([]); // between bags and cables a motif says nothing
    });
    it('counts every category for the way on, in the order of the page', () => {
        expect(shelf(goods, {}).categories!.map(c => [c.id, c.designs])).toEqual([['regalos', 4], ['fiesta', 1], ['juguetes', 1], ['electronica', 2]]);
        expect(directory(goods).find(c => c.id === 'electronica')!.groups.map(g => [g.id, g.designs])).toEqual([['cables-y-cargadores', 2]]);
        // A catalogue with one category starts inside it.
        expect(shelf(goods.slice(0, 6))).toMatchObject({ category: 'regalos', group: 'bolsas-de-regalo' });
        expect([isSlug('regalos'), isSlug('globos'), isSlug('nada')]).toEqual([true, true, false]);
    });
    it('cheapest first, one screen at a time, every design once', () => {
        goods = Array.from({ length: 60 }, (_, i) => make(`Globo ${i}`, 60 - i));
        const pages = [1, 2, 3].map(page => shelf(goods, { cheap: true, page }));
        expect(pages.map(p => p.cards.length)).toEqual([CARDS, CARDS, 12]);
        expect(pages[0]).toMatchObject({ pages: 3, designs: 60 });
        expect(pages.flatMap(p => p.cards.map(c => c[0].tiers[0].price))).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
        expect(shelf(goods, { page: 9 }).cards).toEqual([]);
        expect(pages[1].categories).toBeUndefined();
    });
    it('sizes of a design and others of its kind', () => {
        expect(sizesOf(goods, goods[0]).map(p => p.code)).toEqual(['M-0002', 'M-0003', 'M-0001']);
        expect(sizesOf(goods, goods[6]).map(p => p.code)).toEqual(['M-0007']);
        expect(bySizes(goods).find(l => l.length > 1)!.map(p => p.code)).toEqual(['M-0002', 'M-0003', 'M-0001']);
        expect(similarTo(goods, goods[3]).map(p => p.code)).toEqual(['M-0005', 'M-0006', 'M-0002']); // flowers first
    });
    it('proposes a list for a shop and a budget, also when nothing is meant for that shop', () => {
        const party = propose(goods, 'fiestas', 1000);
        expect(party.suited).toBe(true);
        expect(party.list).toMatch(/^M-\d{4}\.\d+(_M-\d{4}\.\d+)*$/);
        expect(propose(goods, 'mascotas', 1000)).toMatchObject({ suited: false });
        expect(propose([], 'papeleria', 1000)).toEqual({ products: [], list: '', suited: false });
    });
});

describe('the stock of the back office', () => {
    const rows = [
        { id: '1', code: 'M-0001', title_es: 'Bolsa de regalo', title_zh: '礼品袋', note_zh: 'WH-11 | DS-1', status: 'active', in_stock: true },
        { id: '2', code: 'M-0002', title_es: 'Sw071', title_zh: '', note_zh: '', depot: '7', status: 'hidden', in_stock: true },
        { id: '3', code: 'M-0003', title_es: 'Globo', title_zh: '气球', note_zh: '', depot: '7', status: 'active', in_stock: false },
    ].map(r => ({ description_es: '', shops: [], images: [], tiers: [{ min: 1, price: 1 }], step: 1, box_units: null, box_weight_kg: null, floor_price: null, created_at: '2026-12-01', ...r })) as StoredWholesale[];
    it('counts for every filter, and changes exactly what it shows', () => {
        const all = stock(rows, {});
        expect(all).toMatchObject({ total: 3, found: 3, shows: { all: 3, active: 2, hidden: 1, out: 1 }, unsorted: 1 });
        expect(all.depots.map(d => [d.id, d.count])).toEqual([['7', 2], ['11', 1]]);
        expect(all.categories.map(c => [c.id, c.count])).toEqual([['regalos', 1], ['fiesta', 1], ['otros', 1]]);
        expect(stock(rows, { depot: '7', show: 'out' }).products.map(p => p.code)).toEqual(['M-0003']);
        expect(pick(rows, { q: 'ds-1' }).map(r => r.id)).toEqual(['1']);
        expect(pick(rows, { slug: 'globos' }).map(r => r.id)).toEqual(['3']);
        expect(unsorted(rows).map(r => r.id)).toEqual(['2']);
    });
});
