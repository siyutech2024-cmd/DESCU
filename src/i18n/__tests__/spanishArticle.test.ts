import { spanishArticle } from '../spanishArticle';

test.each([
    ['sillón', 'un '], ['lámpara de mesa', 'una '], ['bicicleta', 'una '], ['bici roja', 'una '], ['iPhone 13', 'un '], ['laptop', 'una '], ['TV', 'una '], ['televisión', 'una '],
    ['sofá', 'un '], ['sofa', 'un '], ['microondas', 'un '], ['mouse', 'un '], ['reloj', 'un '], ['CD', 'un '], ['mapa', 'un '], ['cama', 'una '], ['Nintendo Switch', 'un '], ['luz', 'una '],
    ['audífonos', ''], ['cables', ''], ['luces', ''], ['tenis Nike', ''], ['maquillaje', ''], ['ropa de bebé', ''], ['unos tenis', ''], ['algo para mi hija', ''], ['2 sillas', ''], ['', ''], ['耳机', ''],
])('"%s" takes "%s"', (thing, article) => expect(spanishArticle(thing)).toBe(article));
