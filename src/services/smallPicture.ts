import { supabase, uploadProductImage } from './supabase';
import { STORED_PICTURE } from './imageOptimizer';
import { compressImage } from './utils';

/**
 * Pictures of wholesale products have a small copy next to them in the storage, "s-" before the same name. A screen of
 * the catalogue shows two dozen pictures: with the copies that is a sixth of the data on a prepaid phone.
 */
const WIDTH = 400;
/** The storage keeps names for good: a picture never changes under its address. */
const FOREVER = '31536000';
/** Makes the small copy of a picture that is stored already. Without it the page simply shows the large one. */
export const storeSmallCopy = async (url: string, file: File): Promise<boolean> => {
    const name = STORED_PICTURE.exec(url)?.[1];
    if (!name) return false;
    const small = await compressImage(file, WIDTH, 0.75, 28);
    const { error } = await supabase.storage.from('products').upload(`s-${decodeURIComponent(name)}`, small, { contentType: small.type, cacheControl: FOREVER, upsert: false });
    return !error || /exists|duplicate/i.test(error.message);
};

export const uploadWholesalePicture = async (file: File, size?: { width: number; height: number }): Promise<string | null> => {
    const url = await uploadProductImage(file, size);
    if (url) await storeSmallCopy(url, file).catch(() => false);
    return url;
};

/** How wide a stored picture may be; bigger ones are made smaller first. */
const LARGE = 1200;
const drawn = async (bitmap: ImageBitmap, most: number, type: string, quality: number): Promise<Blob> => {
    const scale = Math.min(1, most / Math.max(bitmap.width, bitmap.height)), width = Math.round(bitmap.width * scale), height = Math.round(bitmap.height * scale);
    const canvas = new OffscreenCanvas(width, height), on = canvas.getContext('2d')!;
    on.fillStyle = '#fff';
    on.fillRect(0, 0, width, height);
    on.imageSmoothingQuality = 'high';
    on.drawImage(bitmap, 0, 0, width, height);
    return canvas.convertToBlob({ type, quality });
};
/** Stored under a name of its own; there already is as good as stored. Tries again when the connection hiccups. */
const store = async (name: string, body: Blob): Promise<void> => {
    for (let turn = 0; ; turn++) {
        const { error } = await supabase.storage.from('products').upload(name, body, { contentType: body.type, cacheControl: FOREVER, upsert: false }).catch(err => ({ error: err as Error }));
        if (!error || /exists|duplicate/i.test(error.message)) return;
        if (turn === 4) throw error;
        await new Promise(done => setTimeout(done, 600 * 2 ** turn + Math.random() * 400));
    }
};
/**
 * One of many pictures of an import, together with its small copy. `named` gives it a name that depends on what is in it, so
 * the same picture is never stored twice, however often an import is started again.
 */
export const storeImported = async (file: File, named: (bytes: ArrayBuffer, size: { width: number; height: number }) => Promise<string>): Promise<string> => {
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error('图片打不开'); });
    try {
        const plain = /jpe?g/i.test(file.type) && Math.max(bitmap.width, bitmap.height) <= LARGE && file.size <= 400 * 1024;
        const scale = Math.min(1, LARGE / Math.max(bitmap.width, bitmap.height)), size = { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) };
        const [name, large, small] = await Promise.all([file.arrayBuffer().then(bytes => named(bytes, size)), plain ? file : drawn(bitmap, LARGE, 'image/jpeg', 0.82), drawn(bitmap, WIDTH, 'image/webp', 0.74)]);
        await Promise.all([store(name, large), store(`s-${name}`, small)]);
        return supabase.storage.from('products').getPublicUrl(name).data.publicUrl;
    } finally {
        bitmap.close();
    }
};
