import { englishArticle } from '../englishArticle';

test.each([
    ['CD', 'a '], ['mountain bike', 'a '], ['umbrella', 'an '], ['iPhone 13', 'an '], ['USB cable', 'a '], ['LED lamp', 'an '], ['Xbox', 'an '], ['dress', 'a '], ['MP3 player', 'an '], ['lamp', 'a '], ['hat', 'a '], ['mochila', 'a '],
    ['earbuds', ''], ['art supplies', ''], ['glasses', ''], ['makeup', ''], ['vintage furniture', ''], ['自行车', ''], ['a bike', ''], ['', ''],
])('"%s" takes "%s"', (thing, article) => expect(englishArticle(thing)).toBe(article));
