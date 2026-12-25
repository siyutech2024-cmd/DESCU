/** Smaller than this and the assistant takes frayed edges for tufts: worn trousers were "a blanket" at 700 pixels and trousers at 1100. */
const ENOUGH = 1100;
/** How much larger or smaller the longest side gets: small enough to leave a phone quickly, large enough to see details. */
export const readingScale = (longest: number, side: number): number =>
    (longest > side ? side / longest : longest < ENOUGH && side >= ENOUGH ? Math.min(2, ENOUGH / longest) : 1);

/** A copy for reading: it leaves a phone much faster than the photo of the listing. */
export const readingCopy = (src: string, side: number): Promise<string> =>
    new Promise(resolve => {
        const img = new Image();
        img.onload = () => {
            const k = readingScale(Math.max(img.naturalWidth, img.naturalHeight), side);
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.naturalWidth * k);
            canvas.height = Math.round(img.naturalHeight * k);
            const g = canvas.getContext('2d');
            if (!g) { resolve(src); return; }
            g.imageSmoothingQuality = 'high';
            g.drawImage(img, 0, 0, canvas.width, canvas.height);
            const copy = canvas.toDataURL('image/jpeg', 0.78);
            resolve(k > 1 || copy.length < src.length ? copy : src);
        };
        img.onerror = () => resolve(src);
        img.src = src;
    });
