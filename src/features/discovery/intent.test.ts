import { parseIntent } from './intent';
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
