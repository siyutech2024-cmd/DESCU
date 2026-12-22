import { aboutLooks, isPlainThing, nextSearch, parseIntent, readAlone, searchFromParams, searchPath, sellOffer, sellSubject, wantedInWords, wishOf } from './intent';
import { commonWords } from './commonThings';
test.each([
  ['Busco una bici hasta $1,500, a 5 km en persona', 'bici', 'meetup'],
  ['Find a bike under $1500 within 5 km shipping', 'bike', 'shipping'],
  ['帮我找单车，预算1500，5公里以内面交', '单车', 'meetup'],
])('interprets %s', (input, q, delivery) => {
  expect(parseIntent(input)).toEqual({ q, delivery, max_price: 1500, radius_km: 5 });
});
test('preserves model numbers and supports filter-only refinements', () => {
  expect(parseIntent('iPhone 14 Pro')).toEqual({ q: 'iPhone 14 Pro' });
  expect(parseIntent('solo en persona')).toEqual({ q: '', delivery: 'meetup' });
});
test.each([
  ['Quiero comprar una lámpara por menos de 200 pesos', 'lámpara'],
  ['I want to buy a lamp under $200', 'lamp'],
  ['我想买台灯，200以内', '台灯'],
])('drops the polite part of %s', (input, q) => {
  expect(parseIntent(input)).toEqual({ q, max_price: 200 });
});
test.each([
  ['Vendo mi bici', 'sell'],
  ['quiero vender un sofá', 'sell'],
  ['我想卖手机', 'sell'],
  ['Busco quien venda refacciones', 'buy'],
  ['audífonos', 'buy'],
  ['Quiero surtir mi papelería', 'wholesale'],
  ['耳机批发', 'wholesale'],
])('%s is about %s', (text, wish) => expect(wishOf(text)).toBe(wish));
test('a search survives the trip through its link', () => {
  const value = { q: 'mouse gamer', max_price: 300, radius_km: 10, delivery: 'meetup' as const, sort: 'price_asc' as const };
  const path = searchPath(value, 'Electronics');
  expect(searchFromParams(new URL(path, 'https://descu.ai').searchParams)).toEqual({ value, category: 'Electronics' });
  expect(searchPath({ q: '' })).toBe('/buscar');
  expect(searchFromParams(new URLSearchParams('max=-5&km=abc&sort=drop&d=x')).value).toEqual({ q: '' });
});
test.each([
  ['Quiero vender mi bici Trek Marlin.', 'bici Trek Marlin'],
  ['vendo una lámpara', 'lámpara'],
  ['I want to sell my old guitar', 'old guitar'],
  ['我想卖我的手机', '手机'],
  ['vender', ''],
])('%s sells "%s"', (text, thing) => expect(sellSubject(text)).toBe(thing));
test.each([
  ['vendo mi bici en 2000 pesos', { title: 'bici', price: 2000 }],
  ['Quiero vender mi bici Trek Marlin en $3,200.', { title: 'bici Trek Marlin', price: 3200 }],
  ['vendo iPhone 13 por 6500', { title: 'iPhone 13', price: 6500 }],
  ['vendo iPhone 13', { title: 'iPhone 13' }],
  ['vendo mesa a MX$800 pesos', { title: 'mesa', price: 800 }],
  ['I want to sell my guitar for $150', { title: 'guitar', price: 150 }],
  ['我想卖我的手机 1500元', { title: '手机', price: 1500 }],
  ['vendo una lámpara de 40 cm', { title: 'lámpara de 40 cm' }],
])('%s names the thing and the price', (text, offer) => expect(sellOffer(text)).toEqual(offer));
test('a new thing starts over, a condition refines', () => {
  const now = { q: 'mouse', max_price: 100, radius_km: 10 };
  expect(nextSearch(now, { q: 'silla' })).toEqual({ q: 'silla', radius_km: 10 });
  expect(nextSearch(now, { q: '', delivery: 'shipping' })).toEqual({ ...now, delivery: 'shipping' });
});
test.each([
  ['我想要一个好看的自行车', { q: '自行车', wish: '好看的' }],
  ['帮我找一辆便宜的自行车', { q: '自行车', wish: '便宜的', sort: 'price_asc' }],
  ['有没有便宜的耳机', { q: '耳机', wish: '便宜的', sort: 'price_asc' }],
  ['给女儿买的玩具', { q: '玩具', wish: '给女儿买的' }],
  ['自行车', { q: '自行车' }],
  ['Quiero una bicicleta bonita y barata', { q: 'bicicleta', wish: 'bonita barata', sort: 'price_asc' }],
  ['estoy buscando un celular usado', { q: 'celular', wish: 'usado' }],
  ['oye me gustaría una mesa', { q: 'mesa' }],
  ['I want a nice cheap bike', { q: 'bike', wish: 'nice cheap', sort: 'price_asc' }],
])('the device alone understands %s', (text, meant) => expect(parseIntent(text)).toEqual(meant));
test.each([
  ['bicicleta', true], ['iPhone 13', true], ['耳机', true], ['mouse gamer Logitech', true],
  ['quiero una bici', false], ['我想要自行车', false], ['algo para mi hija', false], ['mouse 100 pesos', false], ['una bici bonita', false], ['', false],
])('"%s" is a plain name: %s', (text, plain) => expect(isPlainThing(text)).toBe(plain));
test('a wish travels in the link and a new thing drops the old one', () => {
  const value = { q: '自行车', wish: '好看的', min_price: 100, max_price: 900 };
  expect(searchFromParams(new URL(searchPath(value), 'https://descu.ai').searchParams).value).toEqual(value);
  expect(nextSearch(value, { q: '耳机' })).toEqual({ q: '耳机' });
  expect(nextSearch({ q: '自行车', wish: '好看的' }, { q: '', sort: 'price_asc' })).toEqual({ q: '自行车', wish: '好看的', sort: 'price_asc' });
  expect(wantedInWords({ q: 'bici', wish: 'bonita', max_price: 900, sort: 'price_asc' })).toBe('bici, bonita, max 900 MXN, the cheapest that is worth it');
});
test.each([
  ['我想要一个好看的自行车', { q: '自行车', wish: '好看的' }],
  ['给女儿买个好看的自行车', { q: '自行车', wish: '给女儿，好看的' }],
  ['busco una bici para mi hija por menos de 1500 pesos', { q: 'bici', wish: 'para mi hija', max_price: 1500 }],
  ['quiero unos audífonos bluetooth baratos', { q: 'audífonos bluetooth', wish: 'baratos', sort: 'price_asc' }],
  ['I need a desk for my son', { q: 'desk', wish: 'for my son' }],
  ['a couch under $2000', { q: 'couch', max_price: 2000 }],
])('nobody waits for %s', (text, meant) => expect(readAlone(text)).toEqual(meant));
test.each([
  '想给八岁的女儿买个生日礼物，她喜欢画画', 'algo para mi hija que le gusta pintar', 'una bici para mi hijo de 8 años', 'una bici por menos de mil pesos',
  'mesa de billar', 'something to keep my drinks cold', '晚上骑车要用的', 'una bici para niño cerca de mi casa', '不要太贵的手机',
])('the assistant reads "%s"', text => expect(readAlone(text)).toBeNull());
test.each([
  ['Bicicletas', 'bicicleta'], ['手机', 'celular'], ['headphones', 'audífonos'], ['lentes', 'lentes'], ['蓝牙耳机', 'audífonos bluetooth'], ['Xbox', 'xbox'], ['sillón', 'sofá'], ['zapatos', 'zapato'],
])('%s is a common thing: %s', (name, first) => expect(commonWords(name)[0]).toBe(first));
test('what the device does not know has no words', () => expect([commonWords('telescopio'), commonWords(''), commonWords('自行车灯')]).toEqual([[], [], []]));
test.each([['bonita', true], ['好看的', true], ['roja', true], ['para correr', false], ['给女儿', false], ['8 años', false], [undefined, false]])('"%s" is about looks: %s', (wish, looks) => expect(aboutLooks(wish)).toBe(looks));
