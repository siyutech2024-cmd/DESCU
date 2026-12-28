import { pagesAround } from './pagesAround';

test('all of a few pages, and of many the first, the last and what is around', () => {
    expect([1, 5].map(n => pagesAround(1, n))).toEqual([[1], [1, 2, 3, 4, 5]]);
    expect([1, 3, 4, 6].map(p => pagesAround(p, 6))).toEqual([[1, 2, 3, null, 6], [1, 2, 3, null, 6], [1, null, 4, 5, 6], [1, null, 4, 5, 6]]);
    expect(pagesAround(5, 9)).toEqual([1, null, 5, null, 9]);
    // Wherever somebody is, the page stands there itself.
    for (let pages = 1; pages <= 12; pages++) for (let page = 1; page <= pages; page++) expect(pagesAround(page, pages)).toContain(page);
});
