import { meetingOptions, offeredAmount } from './suggestions';

test('ambiguous hour presents two editable times, including across year end', () => {
  const now = new Date(2026, 11, 31, 23, 45);
  const options = meetingOptions('mañana a las 6', now);
  expect(options).toEqual([6, 18].map((h) => new Date(2027, 0, 1, h).toISOString()));
  expect(meetingOptions('tomorrow at 6 pm', now)).toEqual([options[1]]);
  expect(meetingOptions('明天下午6点', now)).toEqual([options[1]]);
  expect(meetingOptions('mañana', now)).toEqual([]);
  expect(meetingOptions('hoy a las 14:30', now)).toEqual([]);
});
test('uses explicit amounts only', () => {
  expect(offeredAmount('Te ofrezco $1,500.')).toBe('1500');
  expect(offeredAmount('iPhone 14')).toBeUndefined();
});
