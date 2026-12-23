import { EVERYTHING, designName, designs, kindChoices, narrow, sizeChoices, sizeLabel, sizesOf } from '../catalogue';
import type { WholesaleProduct } from '../order';

const bag = (code: string, size: string, design: string, price: number, over: Partial<WholesaleProduct> = {}): WholesaleProduct => ({
    id: code, code, title_es: `Bolsa de regalo ${size} · ${design} · 18 × 23 × 10 cm`, title_zh: '小号礼品袋', description_es: '', category: 'papeleria', shops: [], images: [],
    tiers: [{ min: 12, price }], step: 12, box_units: null, box_weight_kg: null, in_stock: true, ...over,
});
const goods = [
    bag('M-0001', 'grande', 'Unicornios', 15), bag('M-0002', 'chica', 'Unicornios', 9), bag('M-0003', 'mediana', 'Unicornios', 12),
    bag('M-0004', 'chica', 'Flores de primavera', 9), bag('M-0005', 'mediana', 'Ramos de flores', 12), bag('M-0006', 'chica', 'Jardín de flores', 9),
    { ...bag('M-0007', '', '', 14), title_es: 'Cable USB tipo C de 1 m', category: 'celulares' },
];
const codes = (list: WholesaleProduct[]) => list.map(p => p.code);

test('words find names in Spanish or Chinese and codes, with or without accents and plurals', () => {
    expect(codes(narrow(goods, { ...EVERYTHING, text: 'unicornio' }))).toEqual(['M-0001', 'M-0002', 'M-0003']);
    expect(codes(narrow(goods, { ...EVERYTHING, text: 'flor chicas' }))).toEqual(['M-0004', 'M-0006']);
    expect(codes(narrow(goods, { ...EVERYTHING, text: 'JARDIN' }))).toEqual(['M-0006']);
    expect(codes(narrow(goods, { ...EVERYTHING, text: 'm-0007' }))).toEqual(['M-0007']);
    expect(narrow(goods, { ...EVERYTHING, text: '礼品袋' })).toHaveLength(7);
    expect(narrow(goods, { ...EVERYTHING, text: 'bicicleta' })).toEqual([]);
});
test('motif, size and category narrow together', () => {
    expect(codes(narrow(goods, { ...EVERYTHING, kind: 'flores' }))).toEqual(['M-0004', 'M-0005', 'M-0006']);
    expect(codes(narrow(goods, { ...EVERYTHING, kind: 'flores', size: 'mediana' }))).toEqual(['M-0005']);
    expect(codes(narrow(goods, { ...EVERYTHING, category: 'celulares' }))).toEqual(['M-0007']);
});
test('one card per design, its sizes from the cheapest up; what is sold out goes last', () => {
    expect(designs(goods).map(d => codes(d.products))).toEqual([['M-0002', 'M-0003', 'M-0001'], ['M-0004'], ['M-0005'], ['M-0006'], ['M-0007']]);
    expect(codes(designs([{ ...goods[1], in_stock: false }, goods[2]])[0].products)).toEqual(['M-0003', 'M-0002']);
    expect(codes(sizesOf(goods, goods[0]))).toEqual(['M-0002', 'M-0003', 'M-0001']);
    expect(codes(sizesOf(goods, goods[6]))).toEqual(['M-0007']);
    expect(sizeLabel(goods[0], 'es')).toBe('18 × 23 × 10 cm');
});
test('only motifs and sizes that several designs have are offered', () => {
    expect(kindChoices(goods, 'es')).toEqual([{ id: 'flores', name: 'Flores', count: 3, picture: null }]);
    expect(sizeChoices(goods, 'zh')).toEqual([{ id: 'chica', name: '小号', count: 3, picture: null }]);
    const pictured = goods.map(p => ({ ...p, images: [`${p.code}.jpg`] }));
    expect(kindChoices([bag('M-0008', 'chica', 'Cumpleaños con flores', 9, { images: ['cake.jpg'] }), ...pictured], 'es')[0].picture).toBe('M-0004.jpg'); // flowers are what it is about
    expect(designName(goods[0], 'es')).toBe('Unicornios');
    expect(designName(goods[6], 'es')).toBe('Cable USB tipo C de 1 m');
    expect(kindChoices([goods[6]], 'es')).toEqual([]);
});
