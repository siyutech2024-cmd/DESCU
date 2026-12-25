import type { PageKind } from '../schemas/pages.js';
import { pageView, picturesOf } from './pageService.js';

/** The large picture of a page: photos of its goods side by side. Google Discover wants at least 1,200 pixels across and 16:9; Facebook shows it with a shared link. */
const WIDE = 1280, HIGH = 720, GAP = 12, HEAVY = 8 * 1024 * 1024;
/** Where the photos go, by how many there are: [x, y, width, height] in twelfths and halves of the sheet. */
const PLACES: Record<number, [number, number, number, number][]> = {
    1: [[3, 0, 6, 2]],
    2: [[0, 0, 6, 2], [6, 0, 6, 2]],
    3: [[0, 0, 6, 2], [6, 0, 3, 2], [9, 0, 3, 2]],
    4: [[0, 0, 6, 2], [6, 0, 3, 1], [9, 0, 3, 1], [6, 1, 6, 1]],
    5: [[0, 0, 6, 2], [6, 0, 3, 1], [9, 0, 3, 1], [6, 1, 3, 1], [9, 1, 3, 1]],
    6: [[0, 0, 4, 1], [4, 0, 4, 1], [8, 0, 4, 1], [0, 1, 4, 1], [4, 1, 4, 1], [8, 1, 4, 1]],
};
const read = async (url: string): Promise<Buffer | null> => {
    try {
        const res = await fetch(url, { signal: AbortSignal.timeout(6000) }), bytes = res.ok ? Buffer.from(await res.arrayBuffer()) : null;
        return bytes && bytes.length > 0 && bytes.length <= HEAVY ? bytes : null;
    } catch { return null; }
};

export const collage = async (pictures: Buffer[]): Promise<Buffer> => {
    const { default: sharp } = await import('sharp');
    const some = pictures.slice(0, 6), places = PLACES[some.length] ?? [];
    const cell = (WIDE - GAP) / 12, row = (HIGH - GAP) / 2;
    const pieces = await Promise.all(some.map(async (bytes, i) => {
        const [x, y, w, h] = places[i], width = Math.round(w * cell - GAP), height = Math.round(h * row - GAP);
        // The whole product on white: a photo cut at the edges does not show what is for sale.
        const input = await sharp(bytes).rotate().resize(width, height, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).toBuffer();
        return { input, left: Math.round(x * cell + GAP), top: Math.round(y * row + GAP) };
    }));
    return sharp({ create: { width: WIDE, height: HIGH, channels: 3, background: '#fdf2f7' } }).composite(pieces).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
};
/** Null: no such page, or not even two photos to put side by side; then the picture of DESCU stands there. */
export const coverOf = async (kind: PageKind, slug: string): Promise<Buffer | null> => {
    const page = await pageView(kind, slug);
    if (!page) return null;
    const found = (await Promise.all(picturesOf(page).map(read))).filter((b): b is Buffer => !!b);
    return found.length > 1 ? collage(found) : null;
};
