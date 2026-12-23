const box = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); }, removeItem: (k: string) => { box.delete(k); } } });

import type * as Store from '../listStore';
import { MAX_LIST } from '../order';

/** The page opened anew: nothing in memory, only what the device kept. */
const open = (): typeof Store => { jest.resetModules(); return require('../listStore'); };
beforeEach(() => box.clear());

test('a list lasts until the next visit, in the order things were added', () => {
    let s = open();
    s.putPieces('M-0002', 12); s.putPieces('M-0001', 24); s.putPieces('M-0002', 36);
    s.change({ shop: 'papeleria', city: 'Puebla', budget: 8000 });
    s = open();
    expect(s.list()).toMatchObject({ items: [{ code: 'M-0002', pieces: 36 }, { code: 'M-0001', pieces: 24 }], shop: 'papeleria', city: 'Puebla', budget: 8000, proposed: false });
    s.putPieces('M-0002', 0);
    expect(open().list().items).toEqual([{ code: 'M-0001', pieces: 24 }]);
});
test('nothing somebody made is lost with one tap', () => {
    const s = open();
    s.putPieces('M-0001', 24);
    s.replaceList({ items: [{ code: 'M-0009', pieces: 12 }], proposed: true });
    expect(s.list()).toMatchObject({ items: [{ code: 'M-0009', pieces: 12 }], proposed: true, before: { items: [{ code: 'M-0001', pieces: 24 }] } });
    s.bringBack();
    expect(s.list()).toMatchObject({ items: [{ code: 'M-0001', pieces: 24 }], before: null });
    // An empty list is not worth keeping: the one before it stays.
    s.replaceList({ items: [] }); s.replaceList({ items: [{ code: 'M-0005', pieces: 1 }] });
    expect(s.list().before!.items).toEqual([{ code: 'M-0001', pieces: 24 }]);
});
test('what was taken off comes back where it was', () => {
    const s = open();
    for (const code of ['M-0001', 'M-0002', 'M-0003']) s.putPieces(code, 12);
    s.putPieces('M-0002', 0);
    s.putAt({ code: 'M-0002', pieces: 24 }, 1);
    expect(s.list().items.map(i => [i.code, i.pieces])).toEqual([['M-0001', 12], ['M-0002', 24], ['M-0003', 12]]);
});
test('a full list says so, and what is on it can still be changed', () => {
    const s = open();
    s.replaceList({ items: Array.from({ length: MAX_LIST }, (_, i) => ({ code: `M-${i + 1000}`, pieces: 12 })) });
    expect(s.putPieces('M-0001', 12)).toBe(false);
    expect(s.putPieces('M-1000', 24)).toBe(true);
});
test('a damaged or foreign entry on the device is ignored', () => {
    for (const bad of ['{', '5', '{"lista":5,"tienda":"farmacia","monto":"x","antes":{"lista":"<b>"}}']) {
        box.set('descu.mayoreo.v1', bad);
        expect(open().list()).toMatchObject({ items: [], shop: null, before: null, budget: 5000 });
    }
});
