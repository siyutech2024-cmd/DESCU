import { BatchSchema } from '../../api/_lib/schemas/events';
import { about, dontCount, forgetAll, pressed, sentList, tell, turnPage, waitingNow } from './events';

jest.mock('@/services/apiConfig', () => ({ API_BASE_URL: '' }));

const store = () => { const kept = new Map<string, string>(); return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } }; };
const at = { pathname: '/mayoreo' };
beforeEach(() => {
    for (const [name, value] of Object.entries({ localStorage: store(), sessionStorage: store(), location: at, window: { countMe: true }, navigator: {}, document: { documentElement: { lang: 'es-MX' } } })) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    at.pathname = '/mayoreo';
    forgetAll();
});
afterEach(forgetAll);

test('what is put on the list is known to come from the search it was found in', () => {
    pressed('mayoreo', 'M-0001', { surface: 'search', q: 'vaso', pos: 4 });
    about('add', 'mayoreo', 'M-0001', { n: 12, value: 240 });
    about('add', 'mayoreo', 'M-0002', { n: 1 });
    expect(waitingNow()).toMatchObject([{ name: 'click', items: ['M-0001'], pos: [4], q: 'vaso' }, { name: 'add', items: ['M-0001'], q: 'vaso', surface: 'search', n: 12, value: 240 }, { name: 'add', items: ['M-0002'] }]);
    expect(waitingNow()[2].q).toBeUndefined();
});
test('a list that goes out says once what it is worth, and to every search what it brought', () => {
    pressed('mayoreo', 'M-0001', { surface: 'search', q: 'vaso' });
    pressed('mayoreo', 'M-0002', { surface: 'search', q: 'globo' });
    waitingNow().length = 0;
    sentList('mayoreo', ['M-0001', 'M-0002', 'M-0003'], 900, 36);
    expect(waitingNow().map(e => [e.name, e.q, e.items, e.value])).toEqual([['lead', 'vaso', ['M-0001'], 900], ['list', 'globo', ['M-0002'], undefined], ['list', undefined, ['M-0003'], undefined]]);
    waitingNow().length = 0;
    sentList('mayoreo', [], 0, 0);
    expect(waitingNow()).toHaveLength(1);
});
test('the team is not counted, and chats and people are not named', () => {
    at.pathname = '/chat/abc-123';
    tell('tap');
    expect(waitingNow()[0].path).toBe('/chat/…');
    waitingNow().length = 0;
    dontCount();
    tell('page');
    expect(waitingNow()).toHaveLength(0);
});
test('one page ends when the next begins', () => {
    turnPage('/mayoreo'); turnPage('/mayoreo'); turnPage('/');
    expect(waitingNow().filter(e => e.name === 'page').map(e => e.path)).toEqual(['/mayoreo', '/']);
});
test('the server takes what makes sense and drops the rest', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const read = BatchSchema.parse({ visitor: id, visit: id, lang: 'es', events: [{ name: 'click', side: 'mayoreo', items: ['M-0001'] }, { name: 'drop table', side: 'x' }, { name: 'click', items: ['<script>'] }, { name: 'search', q: 'a'.repeat(300), extra: { ms: 3 } }] });
    expect(read.events.map(e => e.name)).toEqual(['click', 'search']);
    expect(read.events[1].q).toHaveLength(80);
    expect(BatchSchema.safeParse({ visitor: 'me', visit: id, events: [{ name: 'page' }] }).success).toBe(false);
});
