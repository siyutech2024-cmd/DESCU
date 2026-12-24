import { createHash } from 'node:crypto';
import type { Sharp } from 'sharp';
import { supabase } from '../db/supabase.js';

/**
 * Pictures that are still in the app the suppliers use are copied into our own storage, with the small copy next to them that
 * the pages show: what src/services/smallPicture.ts does in the browser for pictures from a folder. Nothing else is opened.
 * On the way the supplier's name, number and notes are taken off, as the table says (`Retouch`).
 */
const APP = /^https:\/\/img-mx-1\.freex\.es\/img\/[\w/-]+$/;
export const isInApp = (url: string): boolean => APP.test(url);

const LARGE = 1200, SMALL = 400, FOREVER = '31536000', HEAVY = 8 * 1024 * 1024, TRIES = 4;
/** Pictures at a time. */
const AT_ONCE = 10;
const pause = (turn: number) => new Promise(on => setTimeout(on, 300 * 2 ** turn + Math.random() * 200));
/** Nothing changes by asking again. */
const final = (message: string) => Object.assign(new Error(message), { gone: true });

/** Tries again what a busy server refuses; what is not there stays not there. */
const again = async <T>(work: () => Promise<T>): Promise<T> => {
    for (let turn = 0; ; turn++) {
        try { return await work(); } catch (err) { if (turn === TRIES - 1 || (err as { gone?: boolean }).gone) throw err; await pause(turn); }
    }
};
const download = (url: string): Promise<Buffer> => again(async () => {
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15_000), headers: { 'user-agent': 'DESCU/1.0 (+https://descu.ai)' } });
    if (!res.ok) throw Object.assign(new Error(`图片取不到（${res.status}）`), { gone: res.status === 404 || res.status === 410 });
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length === 0 || bytes.length > HEAVY) throw final('图片是空的或者太大');
    return bytes;
});
/** Under a name that says what is in it, so the same picture is never stored twice. */
const store = (name: string, bytes: Buffer, contentType: string): Promise<void> => again(async () => {
    const { error } = await supabase.storage.from('products').upload(name, bytes, { contentType, cacheControl: FOREVER, upsert: false });
    if (error && !/exists|duplicate/i.test(error.message)) throw error;
});

/**
 * What is done to a picture before it is kept, in this order, each step a line of its own between semicolons:
 *   size:61234                     the file this was worked out from; another one is left alone
 *   0,0,290,110#ffffff             an area painted over
 *   0,0,290,110>240#ffffff         only what is as light as that or lighter in it: a faint mark on paper
 *   12,30~<PNG in base64>#ffffff   what is white in this drawing painted over
 *   12,30@<WebP in base64>         a repaired piece put in
 *   -10,20,700,700=ffffff          the part that stays, last; what reaches beyond the picture gets that colour
 */
interface Area { x: number; y: number; w: number; h: number; from: number; colour: Buffer }
interface Drawn { x: number; y: number; bytes: Buffer; colour: Buffer }
type Step = { does: 'size'; bytes: number } | ({ does: 'fill' } & Area) | ({ does: 'lighten' } & Area) | ({ does: 'keep' } & Area) | ({ does: 'mask' } & Drawn) | ({ does: 'piece' } & Drawn);
const AREA = /^(-?\d{1,5}),(-?\d{1,5}),(\d{1,5}),(\d{1,5})(?:>(\d{1,3}))?([#=])([0-9a-f]{6})$/, DRAWN = /^(\d{1,5}),(\d{1,5})([~@])([A-Za-z0-9+/]+=*)(?:#([0-9a-f]{6}))?$/;
export const readRetouch = (text: string): Step[] => text.split(';').filter(Boolean).map((part): Step => {
    const size = /^size:(\d+)$/.exec(part), area = AREA.exec(part), drawn = DRAWN.exec(part);
    if (size) return { does: 'size', bytes: +size[1] };
    if (area) return { does: area[6] === '=' ? 'keep' : area[5] ? 'lighten' : 'fill', x: +area[1], y: +area[2], w: Math.max(1, +area[3]), h: Math.max(1, +area[4]), from: +(area[5] ?? 0), colour: Buffer.from(area[7], 'hex') };
    if (drawn) return { does: drawn[3] === '~' ? 'mask' : 'piece', x: +drawn[1], y: +drawn[2], bytes: Buffer.from(drawn[4], 'base64'), colour: Buffer.from(drawn[5] ?? 'ffffff', 'hex') };
    throw final('图片清理写得不对');
});
/** The picture with all that done to it, as pixels. */
const retouched = async (sharp: typeof import('sharp'), source: Buffer, steps: Step[]): Promise<{ data: Buffer; width: number; height: number }> => {
    let { data, info: { width, height } } = await sharp(source).rotate().flatten({ background: '#ffffff' }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    /** Every line of an area that is inside the picture: where it begins in `data`, how long it is, and which line and column of the area that is. */
    const lines = function* (x: number, y: number, w: number, h: number) {
        const left = Math.max(0, x), right = Math.min(width, x + w);
        if (right > left) for (let row = Math.max(0, y); row < Math.min(height, y + h); row++) yield { at: (row * width + left) * 3, many: right - left, line: row - y, column: left - x };
    };
    for (const step of steps) {
        if (step.does === 'size') { if (step.bytes !== source.length) throw final('供应商换过图片'); continue; }
        if (step.does === 'mask' || step.does === 'piece') {
            const channels = step.does === 'mask' ? 1 : 3, drawing = step.does === 'mask' ? sharp(step.bytes).toColourspace('b-w') : sharp(step.bytes).toColourspace('srgb');
            const { data: put, info } = await drawing.removeAlpha().raw().toBuffer({ resolveWithObject: true });
            if (info.channels !== channels) throw final('图片清理写得不对');
            for (const { at, many, line, column } of lines(step.x, step.y, info.width, info.height)) {
                const from = (line * info.width + column) * channels;
                if (channels === 3) put.copy(data, at, from, from + many * 3);
                else for (let i = 0; i < many; i++) if (put[from + i] > 127) step.colour.copy(data, at + i * 3);
            }
        } else if (step.does === 'keep') {
            const out = Buffer.alloc(step.w * step.h * 3, step.colour);
            for (const { at, many, line, column } of lines(step.x, step.y, step.w, step.h)) data.copy(out, (line * step.w + column) * 3, at, at + many * 3);
            [data, width, height] = [out, step.w, step.h];
        } else {
            const paint = Buffer.alloc(Math.min(step.w, width) * 3, step.colour);
            for (const { at, many } of lines(step.x, step.y, step.w, step.h)) {
                if (step.does === 'fill') paint.copy(data, at, 0, many * 3);
                else for (let i = at; i < at + many * 3; i += 3) if (data[i] >= step.from && data[i + 1] >= step.from && data[i + 2] >= step.from) step.colour.copy(data, i);
            }
        }
    }
    return { data, width, height };
};

/** Copies one picture and answers its new address. `ref`: the product it belongs to, part of its name; `retouch`: what to take off. */
export const bring = async (url: string, ref: string, retouch = ''): Promise<string> => {
    const { default: sharp } = await import('sharp');
    const source = await download(url);
    const meta = await sharp(source).metadata().catch(() => { throw final('图片打不开'); }), turned = (meta.orientation ?? 1) > 4;
    let [w, h] = turned ? [meta.height, meta.width] : [meta.width, meta.height], picture: Sharp = sharp(source).rotate().flatten({ background: '#ffffff' });
    if (retouch) {
        const { data, width, height } = await retouched(sharp, source, readRetouch(retouch));
        [w, h, picture] = [width, height, sharp(data, { raw: { width, height, channels: 3 } })];
    }
    const scale = Math.min(1, LARGE / Math.max(w, h, 1));
    const drawn = (most: number) => picture.clone().resize({ width: most, height: most, fit: 'inside', withoutEnlargement: true });
    const [large, small] = await Promise.all([
        !retouch && meta.format === 'jpeg' && scale === 1 && (meta.orientation ?? 1) === 1 && source.length <= 400 * 1024 ? source : drawn(LARGE).jpeg({ quality: 84 }).toBuffer(),
        drawn(SMALL).webp({ quality: 74 }).toBuffer(),
    ]);
    const name = `m-${createHash('sha256').update(`${ref}|${retouch}|`).update(source).digest('hex').slice(0, 20)}_${Math.round(w * scale)}x${Math.round(h * scale)}.jpg`;
    await Promise.all([store(name, large, 'image/jpeg'), store(`s-${name}`, small, 'image/webp')]);
    return supabase.storage.from('products').getPublicUrl(name).data.publicUrl;
};

/** The products with their pictures in our storage, and those whose picture could not be had: they are not imported without it. */
export const bringAll = async <P extends { ref: string; images: string[]; retouch?: string }>(products: P[]): Promise<{ ready: Omit<P, 'retouch'>[]; failed: { ref: string; why: string }[] }> => {
    const there = new Map<string, Omit<P, 'retouch'>>(), failed: { ref: string; why: string }[] = [], todo = [...products];
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, todo.length) }, async () => {
        for (let p = todo.shift(); p; p = todo.shift()) {
            const { retouch, ...product } = p;
            try {
                there.set(p.ref, { ...product, images: await Promise.all(p.images.map(url => (isInApp(url) ? bring(url, p!.ref, retouch) : url))) });
            } catch (err) { failed.push({ ref: p.ref, why: (err as Error).message || '图片没有存好' }); }
        }
    }));
    return { ready: products.flatMap(p => there.get(p.ref) ?? []), failed };
};
