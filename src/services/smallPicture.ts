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
