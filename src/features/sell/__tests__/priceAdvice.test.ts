import { adjustRange, factorAmount, floorBounds, priceFor, startingFloor } from '../priceAdvice';

const range = { low: 2900, mid: 3200, high: 3500 };
const scratch = { label: 'Raspón', percent: -5, seen: true, on: true };
const receipt = { label: 'Factura', percent: 10, seen: false, on: false };

test('what the photos already show is not counted twice', () => {
    expect(adjustRange(range, [scratch, receipt], 'MXN')).toEqual(range);
});
test('switching a factor moves the whole range', () => {
    expect(adjustRange(range, [{ ...scratch, on: false }], 'MXN').mid).toBeGreaterThan(3300);
    expect(adjustRange(range, [{ ...receipt, on: true }], 'MXN').mid).toBeCloseTo(3500, -2);
});
test('pace picks an end of the range', () => {
    expect([priceFor('fast', range), priceFor('fair', range), priceFor('patient', range)]).toEqual([2900, 3200, 3500]);
});
test('factor labels carry the sign of the effect', () => {
    expect(factorAmount(range, scratch, 'MXN')).toBeLessThan(0);
    expect(factorAmount(range, receipt, 'MXN')).toBeGreaterThan(200);
});
test('the minimum stays within reach of the price', () => {
    expect(startingFloor(100, 'MXN')).toBeLessThanOrEqual(100);
    expect(floorBounds(80, 'MXN')).toEqual({ min: 48, max: 80, step: 1, currency: 'MXN' });
    expect(floorBounds(3200, 'MXN')).toMatchObject({ min: 1950, max: 3200, step: 50 });
});
