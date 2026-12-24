import sharp from 'sharp';
/** Pictures copied from the suppliers' app: only from there, with the supplier's marks taken off, and the small copy next to the large one. */
const stored = new Map<string, { bytes: Buffer; type: string }>();
let refuse = 0;
jest.mock('../db/supabase', () => ({
    supabase: { storage: { from: () => ({
        upload: async (name: string, bytes: Buffer, { contentType }: { contentType: string }) => {
            if (refuse > 0) { refuse--; return { error: { message: 'busy' } }; }
            if (stored.has(name)) return { error: { message: 'The resource already exists' } };
            stored.set(name, { bytes, type: contentType });
            return { error: null };
        },
        getPublicUrl: (name: string) => ({ data: { publicUrl: `https://ours/products/${name}` } }),
    }) } },
}));
import { bring, bringAll, isInApp, readRetouch } from '../services/wholesalePictures';

const APP = 'https://img-mx-1.freex.es/img/shop/12/752x562/abc';
/** White paper with a red product in the middle and a blue mark in the corner. */
const picture = () => sharp({ create: { width: 300, height: 200, channels: 3, background: '#ffffff' } })
    .composite([{ input: { create: { width: 100, height: 80, channels: 3, background: '#ff0000' } }, left: 100, top: 60 }, { input: { create: { width: 60, height: 20, channels: 3, background: '#0000ff' } }, left: 4, top: 4 }])
    .jpeg({ quality: 95 }).toBuffer();
let source: Buffer;
const answer = jest.fn(async (url: string) => (url.endsWith('gone') ? new Response('', { status: 404 }) : new Response(new Uint8Array(source))));
const at = async (bytes: Buffer, x: number, y: number) => { const { data, info } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true }); return [...data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3)]; };
const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 12);
beforeAll(async () => { source = await picture(); });
beforeEach(() => { stored.clear(); refuse = 0; answer.mockClear(); global.fetch = answer as unknown as typeof fetch; });

test('only the suppliers’ app is opened', () => {
    expect(isInApp(APP)).toBe(true);
    for (const url of ['http://img-mx-1.freex.es/img/a', 'https://img-mx-1.freex.es.evil.com/img/a', 'https://img-mx-1.freex.es/img/a?u=http://x', 'https://img-mx-1.freex.es/other/a', 'https://x/img/a']) expect(isInApp(url)).toBe(false);
});
test('a picture keeps its bytes, gets a small copy and a name that says its size; the same one is stored once', async () => {
    const url = await bring(APP, 'R1');
    expect(url).toMatch(/^https:\/\/ours\/products\/m-[0-9a-f]{20}_300x200\.jpg$/);
    const name = url.split('/').pop()!;
    expect([...stored.keys()].sort()).toEqual([name, `s-${name}`]);
    expect(stored.get(name)!.bytes.equals(source)).toBe(true);
    expect((await sharp(stored.get(`s-${name}`)!.bytes).metadata()).format).toBe('webp');
    expect(await bring(APP, 'R1')).toBe(url);
    expect(stored.size).toBe(2);
    expect(await bring(APP, 'R2')).not.toBe(url);
});
test('marks are painted over, a piece is put in, and the part that stays may reach beyond the edges', async () => {
    const piece = (await sharp({ create: { width: 10, height: 10, channels: 3, background: '#00ff00' } }).webp({ lossless: true }).toBuffer()).toString('base64');
    const url = await bring(APP, 'R1', `size:${source.length};0,0,70,30#ffffff;140,90@${piece};50,0,200,200=ffffff`), large = stored.get(url.split('/').pop()!)!.bytes;
    expect(url).toContain('_200x200.jpg');
    expect(near(await at(large, 100, 75), [255, 0, 0])).toBe(true);
    expect(near(await at(large, 94, 94), [0, 255, 0])).toBe(true);
    expect(near(await at(large, 5, 10), [255, 255, 255])).toBe(true);
    const wide = stored.get((await bring(APP, 'R1', '0,0,70,30#ffffff;0,-50,300,300=eeeeee')).split('/').pop()!)!.bytes, { width, height } = await sharp(wide).metadata();
    expect([width, height]).toEqual([300, 300]);
    expect(near(await at(wide, 150, 10), [238, 238, 238])).toBe(true);
    expect(near(await at(wide, 150, 150), [255, 0, 0])).toBe(true);
    expect(near(await at(wide, 20, 60), [255, 255, 255])).toBe(true);
});
test('a faint mark and what a drawing shows are painted over, and nothing else', async () => {
    const drawing = (await sharp({ create: { width: 60, height: 20, channels: 3, background: '#000000' } }).composite([{ input: { create: { width: 30, height: 20, channels: 3, background: '#ffffff' } }, left: 0, top: 0 }]).png().toBuffer()).toString('base64');
    const url = await bring(APP, 'R1', `4,4~${drawing}#ffffff;0,60,300,80>250#00ff00`), large = stored.get(url.split('/').pop()!)!.bytes;
    expect(near(await at(large, 14, 12), [255, 255, 255])).toBe(true);
    expect(near(await at(large, 54, 12), [0, 0, 255])).toBe(true);
    expect(near(await at(large, 40, 100), [0, 255, 0])).toBe(true);
    expect(near(await at(large, 150, 100), [255, 0, 0])).toBe(true);
    expect(near(await at(large, 150, 180), [255, 255, 255])).toBe(true);
});
test('another picture than the one looked at is not painted on, and nonsense is refused', async () => {
    await expect(bring(APP, 'R1', 'size:5;0,0,9,9#ffffff')).rejects.toThrow('供应商换过图片');
    expect(() => readRetouch('0,0,9,9#fff')).toThrow('图片清理写得不对');
    expect(stored.size).toBe(0);
});
test('products without a picture stay behind, the others go on', async () => {
    refuse = 1;
    const { ready, failed } = await bringAll([{ ref: 'A', images: [APP], retouch: '0,0,70,30#ffffff' }, { ref: 'B', images: ['https://img-mx-1.freex.es/img/gone'] }, { ref: 'C', images: ['https://ours/c.jpg'] }, { ref: 'D', images: [] }]);
    expect(ready.map(p => [p.ref, p.images.length])).toEqual([['A', 1], ['C', 1], ['D', 0]]);
    expect(ready[0]).not.toHaveProperty('retouch');
    expect(ready[1].images).toEqual(['https://ours/c.jpg']);
    expect(failed).toEqual([{ ref: 'B', why: '图片取不到（404）' }]);
});
