/** The phone's speech recognition seen as the browser's: same events, same names for problems. */
type Listener = (e: Record<string, unknown>) => void;
const phone = {
    listeners: new Map<string, Listener>(),
    start: jest.fn<Promise<void>, [{ language: string; alternatives: number }]>(() => Promise.resolve()),
    stop: jest.fn(() => Promise.resolve()),
    cancel: jest.fn(() => Promise.resolve()),
    available: jest.fn(() => Promise.resolve({ available: true })),
    addListener: jest.fn((event: string, listener: Listener) => {
        phone.listeners.set(event, listener);
        return Promise.resolve({ remove: () => { phone.listeners.delete(event); return Promise.resolve(); } });
    }),
};
const app = { native: true, plugin: true };
jest.mock('@capacitor/core', () => ({
    Capacitor: { isNativePlatform: () => app.native, isPluginAvailable: () => app.plugin },
    registerPlugin: () => phone,
}));

import { hasNativeSpeech, NativeRecognition } from './nativeSpeech';
import { readResults } from './recognition';

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const listen = async () => {
    const r = new NativeRecognition();
    r.lang = 'zh-CN';
    r.maxAlternatives = 4;
    const heard: { text: string; others: string[] }[] = [];
    const errors: (string | undefined)[] = [];
    let ends = 0;
    r.onresult = e => heard.push(readResults(e.results));
    r.onerror = e => errors.push(e.error);
    r.onend = () => { ends++; };
    r.start();
    await settle();
    return { r, heard, errors, ends: () => ends };
};

beforeEach(() => { jest.clearAllMocks(); phone.listeners.clear(); app.native = true; app.plugin = true; });

test('only the app has it, and only versions that ship the plugin', () => {
    app.native = false;
    expect(hasNativeSpeech()).toBe(false);
    app.native = true;
    app.plugin = false;
    expect(hasNativeSpeech()).toBe(false);
    app.plugin = true;
    expect(hasNativeSpeech()).toBe(true);
});

test('words arrive while they are said, then all readings of the sentence', async () => {
    const { heard, errors, ends } = await listen();
    expect(phone.start).toHaveBeenCalledWith({ language: 'zh-CN', alternatives: 4 });
    phone.listeners.get('heard')?.({ final: false, alternatives: ['便宜'] });
    phone.listeners.get('heard')?.({ final: true, alternatives: ['便宜的自行车', '便宜的自信车'] });
    phone.listeners.get('ended')?.({});
    await settle();
    expect(heard).toEqual([{ text: '便宜', others: [] }, { text: '便宜的自行车', others: ['便宜的自信车'] }]);
    expect(errors).toEqual([]);
    expect(ends()).toBe(1);
    expect(phone.listeners.size).toBe(0);
});

test('a microphone that is not allowed ends with the browser name for it', async () => {
    phone.start.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'not-allowed' }));
    const { errors, ends } = await listen();
    expect(errors).toEqual(['not-allowed']);
    expect(ends()).toBe(1);
});

test('after giving up nothing else is heard', async () => {
    const { r, heard, ends } = await listen();
    const late = phone.listeners.get('heard');
    r.abort();
    late?.({ final: true, alternatives: ['tarde'] });
    await settle();
    expect(phone.cancel).toHaveBeenCalledTimes(1);
    expect(heard).toEqual([]);
    expect(ends()).toBe(1);
    expect(phone.listeners.size).toBe(0);
});
