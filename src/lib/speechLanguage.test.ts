import { rememberSpeech, speechLanguage } from './speechLanguage';

const kept = new Map<string, string>();
const browser = (language: string) => Object.defineProperty(globalThis, 'navigator', { value: { language }, configurable: true });
beforeEach(() => {
    kept.clear();
    Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) }, configurable: true });
    browser('es-MX');
});

test('listens in the language of the page', () => expect([speechLanguage('es'), speechLanguage('en')]).toEqual(['es', 'en']));
test('listens in Chinese in a Chinese browser, whatever the page is set to', () => {
    browser('zh-CN');
    expect(speechLanguage('en')).toBe('zh');
});
test('remembers what was last spoken, until the page changes language', () => {
    browser('zh-CN');
    rememberSpeech('en', 'es');
    expect(speechLanguage('en')).toBe('es');
    expect(speechLanguage('es')).toBe('zh');
});
test('works without storage', () => {
    Object.defineProperty(globalThis, 'localStorage', { get: () => { throw new Error('blocked'); }, configurable: true });
    expect(speechLanguage('es')).toBe('es');
    expect(() => rememberSpeech('es', 'zh')).not.toThrow();
});
