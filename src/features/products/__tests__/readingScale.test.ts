import { readingScale } from '../analyzeApi';

jest.mock('@/lib/api/client', () => ({ api: {}, apiLines: jest.fn() }));

test('the copy the assistant reads is neither slow to send nor too small to see', () => {
    // A photo from a phone, 1200 × 1600.
    expect(1600 * readingScale(1600, 1400)).toBe(1400);
    expect(readingScale(1200, 1400)).toBe(1);
    // A cut-out from a screenshot, a thumbnail.
    expect(Math.round(700 * readingScale(700, 1400))).toBe(1100);
    expect(readingScale(300, 1400)).toBe(2);
    // The second photo and the ones after it only help along.
    expect([readingScale(700, 800), 1600 * readingScale(1600, 800)]).toEqual([1, 800]);
});
