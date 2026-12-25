const box = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); } } });

import { cameFrom, noteSource } from './cameFrom';

const visit = (address: string, referrer = '') => noteSource(new URL(address, 'https://descu.ai'), referrer);
beforeEach(() => box.clear());
afterEach(() => jest.useRealTimers());

test('the link of a post says where it was; the last one counts', () => {
    visit('/mayoreo/c/globos?utm_source=facebook&utm_medium=grupo&utm_campaign=papelerias-cdmx');
    expect(cameFrom()).toBe('facebook / grupo / papelerias-cdmx');
    visit('/mayoreo', 'https://descu.ai/');
    visit('/mayoreo');
    expect(cameFrom()).toBe('facebook / grupo / papelerias-cdmx');
    visit('/mayoreo', 'https://www.google.com/search?q=bolsas');
    expect(cameFrom()).toBe('google.com');
});
test('two posts of one campaign are told apart, in what the server takes', () => {
    visit('/mayoreo?lista=M-1.12&utm_source=facebook&utm_medium=grupo&utm_campaign=2000-pesos&utm_content=calcetines');
    expect(cameFrom()).toBe('facebook / grupo / 2000-pesos / calcetines');
    visit(`/?${['source', 'medium', 'campaign', 'content'].map(k => `utm_${k}=${k[0].repeat(60)}`).join('&')}`);
    expect(cameFrom()!.length).toBeLessThanOrEqual(125);
});
test('it is forgotten after a month, and nonsense is cut down', () => {
    visit('/?utm_source=%3Cscript%3Ealert(1)%3C/script%3E&utm_medium=' + 'x'.repeat(200));
    expect(cameFrom()).toMatch(/^[\p{L}\p{N} ._-]{1,40} \/ x{40}$/u);
    jest.useFakeTimers({ now: Date.now() + 31 * 86_400_000 });
    expect(cameFrom()).toBeNull();
    box.set('descu.from.v1', '{');
    expect(cameFrom()).toBeNull();
});
