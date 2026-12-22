import { popularThings } from '../popularThings';

const item = (title_es: string, price: number, title_zh = '', status = 'active') => ({ title: title_es, title_es, title_zh, price, status, currency: 'MXN' }) as any;
const real = [
    item('Audífonos inalámbricos F9', 100, '无线耳机 F9'), item('Audífonos inalámbricos', 80, '无线耳机'), item('Audífonos alambricos Sony', 70, '索尼有线耳机'),
    item('Mouse Logitech M170', 50), item('Mouse Logitech G203', 80), item('Luces led decorativas', 90), item('Luces LED de Estrellas', 120), item('Led', 80),
    item('Par de cables entrada iPhone a USB C', 80), item('Cable doble entrada tipo C', 80), item('4 cintas antiponchaduras', 125), item('Vendida', 9, '', 'sold'),
];

test('offers what is really on sale, most common first', () => {
    const out = popularThings(real, 'es', 'MXN');
    expect(out[0]).toEqual({ word: 'audífonos', count: 3, budget: 90 });
    expect(out.map(x => x.word)).toEqual(expect.arrayContaining(['mouse', 'luces', 'cables', 'cintas']));
    expect(out.find(x => x.word.startsWith('cable'))!.count).toBe(2);
    expect(out.map(x => x.word)).not.toContain('vendida');
});
test('other languages use a title of the same group', () => {
    expect(popularThings(real, 'zh', 'MXN')[0].word).toBe('无线耳机');
});
test('English names the thing, not a whole title', () => {
    const en = (title_es: string, title_en: string) => ({ ...item(title_es, 80), title_en });
    const words = popularThings([
        en('Audífonos F9', 'F9 wireless earbuds'), en('Audífonos Sony', 'Sony wired earphones'), en('Audífonos JBL', 'Wireless earbuds'), en('Termo de acero 1 L', 'Steel flask, 1 L'),
        en('Cable iPhone', 'Cable for iPhone'), en('Bicicleta Trek', 'Trek Marlin 5 bike, 29"'), en('Celular', 'iPhone'),
    ], 'en', 'MXN').map(x => x.word);
    expect(words).toEqual(['earbuds', 'flask', 'cable', 'bike', 'iPhone']);
});
test('has nothing to offer without listings', () => {
    expect(popularThings([], 'es', 'MXN')).toEqual([]);
    expect(popularThings(real, 'es', 'USD')).toEqual([]);
});
test('praise and packaging are not things', () => {
    const out = popularThings([item('Buen CD', 200, '不错的 CD'), item('Bonito CD', 200, '不错的CD'), item('Bonito CD', 200), item('Juego de vasos', 90), item('Lámpara bonita', 100)], 'es', 'MXN');
    expect(out[0]).toMatchObject({ word: 'CD', count: 3 });
    expect(out.map(x => x.word)).toEqual(['CD', 'vasos', 'lámpara']);
    expect(popularThings([item('Buen CD', 200, '不错的 CD')], 'zh', 'MXN')[0].word).toBe('CD');
});
