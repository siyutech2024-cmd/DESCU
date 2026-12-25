import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

jest.mock('@/services/supabase', () => ({ supabase: { auth: { getSession: jest.fn() } } }));
jest.mock('@/services/apiConfig', () => ({ API_BASE_URL: '' }));

import { api } from '../client';

const script = /<script>\s*(\(function \(\) \{[\s\S]*?__early[\s\S]*?\}\)\(\);)\s*<\/script>/.exec(readFileSync(join(process.cwd(), 'index.html'), 'utf8'))![1];
const answer = (body: unknown, ok = true) => { const r = { ok, status: ok ? 200 : 404, json: async () => body, text: async () => JSON.stringify(body), clone: () => r }; return r; };

/** Runs the lines of index.html on this address and says what they asked for and which photos they loaded. */
const open = async (address: string, { kept = null as string | null, body = {} as unknown, ok = true, offline = false } = {}) => {
    const at = new URL(address, 'https://descu.ai'), window: any = {}, photos: any[] = [];
    const fetch = jest.fn(() => (offline ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(answer(body, ok))));
    vm.runInNewContext(script, { window, fetch, location: { pathname: at.pathname, search: at.search }, localStorage: { getItem: () => kept }, URLSearchParams, Image: class { constructor() { photos.push(this); } } });
    await new Promise(done => setTimeout(done, 0));
    return { asked: fetch.mock.calls.map(c => (c as unknown[])[0]), window, photos: photos.map(p => ({ ...p })) };
};
const LISTING = '51d7893e-47d2-43b8-8fd5-c65673c358b4';

describe('the first answer of a page, asked for before the app has loaded', () => {
    it('is the product or the listing in the language of the page, with its first photo', async () => {
        const goods = await open('/mayoreo/M-29855?utm_source=google', { body: { product: { images: ['https://img/1.webp', 'https://img/2.webp'] } } });
        expect(goods).toMatchObject({ asked: ['/api/mayoreo/products/M-29855'], photos: [{ src: 'https://img/1.webp', fetchPriority: 'high' }] });
        expect((await open(`/product/${LISTING}`, { body: { images: ['https://img/3.webp'] } })).photos).toEqual([{ src: 'https://img/3.webp', fetchPriority: 'high' }]);
        const asked = async (address: string, kept: string | null = null) => (await open(address, { kept })).asked;
        expect(await asked(`/product/${LISTING}`)).toEqual([`/api/products/${LISTING}?lang=es`]);
        expect(await asked(`/product/${LISTING}`, 'zh')).toEqual([`/api/products/${LISTING}?lang=zh`]);
        expect(await asked(`/product/${LISTING}?lang=en`, 'zh')).toEqual([`/api/products/${LISTING}?lang=en`]);
        expect(await asked(`/product/${LISTING}?lang=fr`, 'x')).toEqual([`/api/products/${LISTING}?lang=es`]);
    });
    it('is nothing on other pages, and no photo when there is none', async () => {
        for (const address of ['/', '/mayoreo', '/mayoreo/socios', '/mayoreo/c/regalos', '/mayoreo/t/14-de-febrero', '/product/x', '/envios-y-devoluciones']) expect((await open(address)).asked).toEqual([]);
        for (const body of [{}, { product: { images: [] } }]) expect((await open('/mayoreo/M-1', { body })).photos).toEqual([]);
        expect((await open('/mayoreo/M-1', { ok: false, body: { images: ['x'] } })).photos).toEqual([]);
    });
    it('is taken by the app once, for that address, and asked for again when it failed', async () => {
        const fetch = (globalThis as any).fetch = jest.fn(async () => answer({ from: 'network' }));
        const page = async (options?: Parameters<typeof open>[1]) => { (globalThis as any).window = (await open('/mayoreo/M-1', { body: { from: 'early' }, ...options })).window; };
        await page();
        expect(await api.get('/api/mayoreo/products/M-2')).toEqual({ from: 'network' });
        expect(await api.get('/api/mayoreo/products/M-1')).toEqual({ from: 'early' });
        expect(await api.get('/api/mayoreo/products/M-1')).toEqual({ from: 'network' });
        await page({ offline: true });
        expect(await api.get('/api/mayoreo/products/M-1')).toEqual({ from: 'network' });
        await page({ ok: false });
        await expect(api.get('/api/mayoreo/products/M-1')).rejects.toMatchObject({ status: 404 });
        expect(fetch).toHaveBeenCalledTimes(3);
        delete (globalThis as any).window;
    });
});
