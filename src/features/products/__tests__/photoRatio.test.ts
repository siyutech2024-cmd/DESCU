import { photoRatio, splitColumns } from '../photoRatio';

test('reads the proportions from the file name and caps extremes', () => {
    expect(photoRatio('https://x/p/0.12_1200x1000.jpg')).toBeCloseTo(1.2);
    expect(photoRatio('https://x/p/0.12_400x2000.webp?v=1')).toBe(3 / 4);
    expect(photoRatio('https://x/p/0.123.jpg')).toBe(1);
    expect(photoRatio(undefined)).toBe(1);
});
test('columns fill the shortest first and stay put when more items arrive', () => {
    const height = (n: number) => n;
    const first = splitColumns([3, 1, 1, 2], 2, height);
    expect(first).toEqual([[3], [1, 1, 2]]);
    expect(splitColumns([3, 1, 1, 2, 5, 1], 2, height).map((c, i) => c.slice(0, first[i].length))).toEqual(first);
});
