const box = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); }, removeItem: (k: string) => { box.delete(k); } } });

import { broughtBy, notePartner, partnerPath } from '../partner';

beforeEach(() => box.clear());
afterEach(() => jest.useRealTimers());

test('the last link counts, for thirty days', () => {
    jest.useFakeTimers({ now: Date.UTC(2026, 11, 24) });
    expect(broughtBy()).toBeNull();
    notePartner(new URL('https://descu.ai/mayoreo?socio=k7q2m'));
    expect(broughtBy()).toBe('K7Q2M');
    notePartner(new URL('https://descu.ai/mayoreo/M-0001?lang=es&socio=ABCDE'));
    expect(broughtBy()).toBe('ABCDE');
    jest.setSystemTime(Date.UTC(2027, 0, 22));
    expect(broughtBy()).toBe('ABCDE');
    jest.setSystemTime(Date.UTC(2027, 0, 24));
    expect(broughtBy()).toBeNull();
});
test('nonsense in the address changes nothing', () => {
    notePartner(new URL('https://descu.ai/mayoreo?socio=ABCDE'));
    for (const bad of ['', '?socio=', '?socio=ABC', '?socio=<b>xx', '?socio=ABCDEF', '?socio=ABCD0']) notePartner(new URL(`https://descu.ai/mayoreo${bad}`));
    expect(broughtBy()).toBe('ABCDE');
    box.set('descu.socio.v1', '{');
    expect(broughtBy()).toBeNull();
});
test('any page can carry the code', () => {
    expect(partnerPath('ABCDE')).toBe('/mayoreo?socio=ABCDE');
    expect(partnerPath('ABCDE', '/mayoreo?lista=M-0001.12')).toBe('/mayoreo?lista=M-0001.12&socio=ABCDE');
});
