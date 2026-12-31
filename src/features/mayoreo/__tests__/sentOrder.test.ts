import { phoneIn } from '../reply';
import { keepPhone, phoneShown, readPhone, savedPhone } from '../phone';
import { lastSent, numberFor, sendOrder } from '../sentOrder';

jest.mock('@/services/apiConfig', () => ({ API_BASE_URL: '' }));
jest.mock('@/lib/cameFrom', () => ({ cameFrom: () => null }));
jest.mock('../partner', () => ({ broughtBy: () => null }));

let sent: Record<string, unknown>[];
beforeEach(() => {
    const kept = new Map<string, string>();
    sent = [];
    Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } }, configurable: true, writable: true });
    globalThis.fetch = (async (_: string, init: { body: string }) => { sent.push(JSON.parse(init.body)); return { ok: true, status: 201 }; }) as unknown as typeof fetch;
});
const order = (list: string, phone: string) => ({ number: numberFor(list, phone), list, shop: null, city: 'Puebla', phone, language: 'es' as const });
const settled = () => new Promise(done => setTimeout(done, 0));

test('a number one can write to, however it is typed; a slip is not one', () => {
    for (const same of ['5512345678', '55 1234 5678', ' (55) 1234-5678 ', '+52 55 1234 5678', '+52 1 55 1234 5678', '525512345678', '5215512345678']) expect(readPhone(same)).toBe('525512345678');
    expect(readPhone('+1 305 555 1234')).toBe('13055551234');
    expect(readPhone('1 305 555 1234')).toBe('13055551234');
    expect(readPhone('+34 612 345 678')).toBe('34612345678');
    for (const no of ['', '55 1234 567', '55 1234 56789', '551234567890', '0000000000', '5555555555', '1234567890', 'laura@correo.mx', 'mi número']) expect(readPhone(no)).toBe('');
});
test('the back office opens the chat from what is written with the order', () => {
    for (const phone of ['525512345678', '522221234567', '13055551234', '34612345678']) expect(phoneIn(phoneShown(phone))).toBe(phone);
    expect([phoneShown('525512345678'), phoneShown('522221234567'), phoneShown('13055551234')]).toEqual(['55 1234 5678', '222 123 4567', '+13055551234']);
});
test('it is asked once', () => {
    expect(savedPhone()).toBe('');
    keepPhone('525512345678');
    expect(savedPhone()).toBe('525512345678');
});
test('the number goes with the list; pressed again it is the same order', async () => {
    const first = order('M-0001.12', '525512345678');
    sendOrder(first);
    await settled();
    expect(sent).toEqual([expect.objectContaining({ number: first.number, list: 'M-0001.12', phone: '525512345678', replaces: null })]);
    sendOrder(order('M-0001.12', '525512345678'));
    await settled();
    expect(sent).toHaveLength(1);
});
test('another telephone, or one that was missing, takes the place of the order sent before', async () => {
    const old = { number: numberFor('M-0001.12'), list: 'M-0001.12', shop: null, city: '', language: 'es' as const };
    sendOrder(old);
    await settled();
    const mended = order('M-0001.12', '525512345678');
    expect(mended.number).not.toBe(old.number);
    sendOrder(mended);
    await settled();
    expect(sent[1]).toMatchObject({ number: mended.number, phone: '525512345678', replaces: old.number });
    expect(lastSent()).toMatchObject({ number: mended.number, recorded: true });
});
