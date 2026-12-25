import { rememberSpeech, speechLanguage } from './speechLanguage';

const kept = new Map<string, string>();
const browser = (language: string) => Object.defineProperty(globalThis, 'navigator', { value: { language }, configurable: true });
beforeEach(() => {
    kept.clear();
    Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) }, configurable: true });
    browser('es-MX');
});

test('listens in Spanish, whatever the page and the browser are set to', () => {
    browser('zh-CN');
    expect([speechLanguage('es'), speechLanguage('en'), speechLanguage('zh')]).toEqual(['es', 'es', 'es']);
});
test('remembers the language somebody chose to speak, for the page in that language', () => {
    rememberSpeech('en', 'zh');
    expect(speechLanguage('en')).toBe('zh');
    expect(speechLanguage('es')).toBe('es');
});
test('works without storage', () => {
    Object.defineProperty(globalThis, 'localStorage', { get: () => { throw new Error('blocked'); }, configurable: true });
    expect(speechLanguage('es')).toBe('es');
    expect(() => rememberSpeech('es', 'zh')).not.toThrow();
});
