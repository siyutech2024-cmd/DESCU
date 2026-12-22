import { nextSearch, parseIntent, searchFromParams, searchPath, sellOffer, sellSubject, wishOf } from './intent';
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
