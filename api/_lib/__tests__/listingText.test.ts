import { conditionOf } from '../domain/condition';
import { headWord, isThing } from '../domain/headWord';
import { listingFaq, listingHead, type ListingFacts } from '../seo/listingText';

const listing = (o: Partial<ListingFacts> = {}): ListingFacts => ({ id: 'p-1', title_es: 'Mochila roja', price: 100, currency: 'MXN', category: 'Clothing', status: 'active', city: 'Tlalnepantla', delivery_type: 'meetup', ...o });

test.each([
    ['new', 'Mochila Roja - ¡Nuevo!', ''], ['new', 'Taza', 'Nunca usada.'], ['new', 'Set de tazas', 'Sin abrir, en su caja.'], ['new', 'Caja', 'Nuevo, en excelentes condiciones.'],
    ['used', 'Taza', 'Como nueva, en su empaque original.'], ['used', 'Radio', 'Parece nuevo en su caja.'], ['used', 'Bolso', 'Usado, pero en buenas condiciones.'], ['used', 'Silla', 'En buen estado.'],
    [null, 'Taza', 'De cerámica, para café.'], [null, 'Playera de Nuevo León', ''], [null, 'Lámpara', 'Vuelve a brillar de nuevo.'], [null, 'Gorra', null],
])('%s: %s. %s', (said, title, description) => expect(conditionOf({ title_es: title, description_es: description })).toBe(said));
test('what the listing states goes before its words', () => {
    expect(conditionOf({ condition: 'new', description: 'En buen estado' })).toBe('new');
    expect(conditionOf({ condition: 'like_new', description: 'Nuevo' })).toBe('used');
});

test('answers follow the way the seller hands over, in every language', () => {
    const answers = (o: Partial<ListingFacts>, lang: 'es' | 'en' | 'zh' = 'es') => listingFaq(listing(o), lang).map(q => q.a).join(' ');
    expect(answers({})).toMatch(/en efectivo.*En persona en Tlalnepantla, México\. Este vendedor no hace envíos\.$/);
    expect(answers({ delivery_type: 'shipping' })).toMatch(/\$50 MXN de envío.*Sale de Tlalnepantla\.$/);
    expect(answers({ delivery_type: 'shipping' })).not.toMatch(/efectivo|persona/);
    expect(answers({ delivery_type: 'both' })).toContain('En persona en Tlalnepantla, o con envío a domicilio en México por $50 MXN.');
    expect(answers({ delivery_type: null })).toContain('Como lo acuerdes con el vendedor');
    expect(answers({}, 'en')).toContain('This seller does not ship.');
    expect(answers({ delivery_type: 'shipping' }, 'en')).not.toMatch(/cash|person/);
    expect(answers({}, 'zh')).toContain('这位卖家不寄送。');
    expect(answers({ status: 'sold' }, 'en')).toBe('No, it has been sold. It was listed for $100 MXN.');
    expect(answers({ city: 'Unknown' })).not.toContain('Unknown');
    expect(['Mochila Roja - ¡Nuevo!', 'Bolígrafo 3D - ¡Dibuja tus Sueños!', '¡Basta! El Original', 'Luz de pared solar - 48 LED'].map(title_es => listingFaq(listing({ title_es }), 'es')[0].q))
        .toEqual(['¿Cuánto cuesta Mochila Roja?', '¿Cuánto cuesta Bolígrafo 3D?', '¿Cuánto cuesta ¡Basta! El Original?', '¿Cuánto cuesta Luz de pared solar - 48 LED?']);
});
test('title and description: price, condition and place first', () => {
    expect(listingHead(listing({ description_es: 'Nueva,  en su\nempaque.' }), 'es')).toEqual({ title: 'Mochila roja, $100 MXN en Tlalnepantla | DESCU', desc: '$100 MXN, nuevo, en Tlalnepantla. Nueva, en su empaque.' });
    expect(listingHead(listing({ title_en: 'Red backpack with a very long name that says everything about it' }), 'en').title).toBe('Red backpack with a very long name that says everything about it, $100 MXN | DESCU');
    expect(listingHead(listing({ description_es: 'x'.repeat(400) }), 'es').desc).toHaveLength(158);
});
test('the word that names the thing', () => {
    expect(['Set de Pestañas Postizas', 'Nuevo Cepillo para Mascotas', '4 cintas antiponchaduras', 'Buen CD', '¡Nuevo!'].map(headWord)).toEqual(['Pestañas', 'Cepillo', 'cintas', 'CD', null]);
});
describe('the thing itself, not what is for it', () => {
    test.each<[string[], string[], string[]]>([
        [['iphone 13'], ['iPhone 13 Pro 128 GB', 'Celular iPhone 13', 'Apple iPhone 13 azul', 'Lote de 2 iPhone 13'], ['Funda iPhone 13', 'Pantalla para iPhone 13', 'Caja de iPhone 13', 'iPhone 130', 'Par de cables de iPhone a USB-C']],
        [['samsung galaxy', 'samsung a5'], ['Samsung Galaxy S21', 'Celular Samsung A54'], ['Cargador para Samsung Galaxy Watch', 'Samsung funda Galaxy S21']],
        [['ps5', 'playstation 5', 'nintendo switch'], ['Consola PS5 con control', 'PS 5 Slim', 'Sony PlayStation 5', 'Nintendo Switch OLED'], ['Juego PS5 FIFA 24', 'Juegos de Nintendo Switch', 'Control PS5', 'Base de Carga para Joy-Con']],
        [['bicicleta', 'bici'], ['Bicicleta de montaña', 'Vendo bici rodada 26'], ['Soporte de teléfono para bicicleta', 'Accesorios para bicicleta', 'Kit para bicicleta', 'Casco AXK con diseño']],
        [['refrigerador', 'refri'], ['Mini refri', 'Refrigerador Samsung 11 pies'], ['Contenedores de Almacenamiento para Refrigerador (Juego)', 'Ventilador de Refrigeración CF-008']],
        [['laptop', 'notebook'], ['HP Laptop 15', 'Laptop'], ['Cuaderno Rosa Nuevo', 'Funda Gris para Laptop']],
        [['smart tv', 'tv led', 'pantalla smart', 'pantalla lg'], ['Smart TV Samsung 50"', 'Samsung Smart TV 43', 'Pantalla LG 43 pulgadas', 'Tv LED 32'], ['Antena para TV', 'Pantalla para iPhone 13']],
        [['lavadora'], ['LG Lavadora 18 kg'], ['Hidrolavadora Portátil SMILOVII']],
        [['motorola', 'moto g8'], ['Motorola Razr 40', 'Celular Motorola Edge', 'Moto G84 5G'], ['Moto gris Italika', 'Funda Motorola Edge', 'Cargador Motorola']],
        [['italika', 'moto honda', 'moto 125'], ['Moto Italika FT150', 'Italika DM200', 'Moto Honda Wave', 'Moto 125 roja'], ['Casco de moto', 'Maletas Laterales para Moto', 'Moto G84']],
        [['xiaomi', 'redmi', 'poco x'], ['Xiaomi 13T', 'Redmi Note 13', 'Celular Poco X6 Pro'], ['Xbox One con poco uso', 'Funda Xiaomi']],
        [['mesa'], ['Mesa de centro'], ['Lámpara de Mesa Diamante Rosa', 'Futbolito de mesa', 'Juego de mesa Monopoly', '']],
        [['juego ps5'], ['Juego PS5 FIFA 24', 'Juego para PS5'], ['PS5 Slim']],
        [['bocinas', 'ollas'], ['Bocina Inalámbrica', 'Juego de Ollas Royal Mark'], []],
        [['bicicleta para niña'], ['Bicicleta niña rodada 16'], ['Bicicleta de montaña']],
        [['', '¿?', 'de'], [], ['Mesa']],
    ])('%j', (words, own, others) => {
        expect(own.filter(t => !isThing(t, words))).toEqual([]);
        expect(others.filter(t => isThing(t, words))).toEqual([]);
    });
});
