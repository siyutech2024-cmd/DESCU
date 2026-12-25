import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const script = /<script>\s*(window\.dataLayer[\s\S]*?)<\/script>/.exec(readFileSync(join(process.cwd(), 'index.html'), 'utf8'))![1];

/** Runs the lines of index.html in a window of its own. */
const page = () => {
    const heard = new Map<string, () => void>(), added: string[] = [];
    const window: any = { addEventListener: (what: string, run: () => void) => heard.set(what, run), removeEventListener: (what: string) => heard.delete(what) };
    const document = { createElement: () => ({ src: '' }), head: { appendChild: (tag: { src: string }) => added.push(tag.src) } };
    const context = vm.createContext(new Proxy(window, { get: (w, name) => (name in w ? w[name] : ({ window, document, setTimeout: (run: () => void) => run(), Date } as any)[name]) }));
    vm.runInContext(script, context);
    return { window, added, happen: (what: string) => heard.get(what)?.() };
};
const TAGS = ['https://www.googletagmanager.com/gtag/js?id=G-28QG45QVWS', 'https://www.googletagmanager.com/gtm.js?id=GTM-MNNHDHX6'];

describe('Google’s tags', () => {
    it('come after the page has loaded, and what happened before waits for them', () => {
        const { window, added, happen } = page();
        expect(added).toEqual([]);
        expect(window.dataLayer.map((x: any) => x[0])).toEqual(['js', 'config']);
        happen('load');
        expect(added).toEqual(TAGS);
        expect(window.dataLayer[2]).toMatchObject({ event: 'gtm.js' });
    });
    it('come earlier when somebody already uses the page, and only once', () => {
        const { added, happen } = page();
        happen('scroll');
        happen('pointerdown');
        happen('load');
        expect(added).toEqual(TAGS);
    });
});
