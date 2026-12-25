import qrcode from 'qrcode-generator';
import { money } from '../domain/orderEvents.js';
import type { PictureKind } from '../domain/pictureNames.js';
import { BLACK, BOLD, REGULAR, type Letters } from '../seo/letters.js';

/**
 * Pictures of a listing, made when somebody asks for them:
 *   link   1200 × 630, the whole photo with the price: what chats and social networks show under a shared link
 *   card   1080 × 1350, photo, price, name, place and a code that opens it: for groups and stories, where links do not work
 *   small  240 × 240, for e-mails
 * Always JPEG: many photos are WebP, which several chat apps do not show. The server has no fonts, so letters are drawn as shapes.
 */
export interface PictureFacts {
    id: string; price: number; currency: string | null; status: string; title: string; photo: string;
    city: string | null; delivery: string | null;
}

const INK = '#16131a', SOFT = '#5f5a66', PINK = '#db2777';
const SITE = 'https://descu.ai';

// ---------- Letters ----------

const known = (text: string, face: Letters) => [...text.normalize('NFC')].filter(c => face[c]).join('').replace(/\s+/g, ' ').trim();
const widthOf = (text: string, face: Letters, size: number, tracking = 0): number => [...text].reduce((w, c) => w + ((face[c]?.[0] ?? 0) / 1000 + tracking) * size, 0);
const write = (text: string, face: Letters, size: number, x: number, y: number, fill: string, tracking = 0): string => {
    let at = 0;
    const shapes = [...text].map(c => {
        const [w, d] = face[c] ?? [0, ''], from = at;
        at += w + tracking * 1000;
        return d && `<path transform="translate(${Math.round(from)})" d="${d}"/>`;
    }).join('');
    return `<g fill="${fill}" transform="translate(${x} ${y}) scale(${size / 1000})">${shapes}</g>`;
};
/** Words into lines that fit; what does not fit in the last one ends in "…". */
const wrap = (text: string, face: Letters, size: number, width: number, most: number): string[] => {
    const lines: string[] = [];
    const fits = (s: string) => widthOf(s, face, size) <= width;
    for (const word of text.split(' ')) {
        const last = lines[lines.length - 1];
        if (last !== undefined && fits(`${last} ${word}`)) lines[lines.length - 1] = `${last} ${word}`;
        else if (lines.length < most) lines.push(word);
        else { lines[most - 1] = `${last} ${word}`; break; }
    }
    return lines.map(line => {
        let s = line;
        // Whole words go first; a word that is too long by itself is cut.
        while (!fits(s) && s.length > 1) s = `${/ \S+$/.test(s) ? s.replace(/[\s,.;:-]*\s\S+$/, '') : s.replace(/…$/, '').slice(0, -1)}…`;
        return s;
    });
};

// ---------- Parts ----------

/** The brand mark and its name, as at the top of the site. */
const logo = (x: number, y: number, size: number): string =>
    `<g transform="translate(${x} ${y}) scale(${size / 40})"><rect width="40" height="40" rx="12" fill="${PINK}"/><path d="M15.2 12.8H20C24.8 12.8 28.4 16.4 28.4 20C28.4 23.6 24.8 27.2 20 27.2H15.2Z" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></g>`
    + write('DESCU', BLACK, size * 0.75, x + size * 1.24, y + size * 0.77, '#111827', -0.05);

const code = (text: string, x: number, y: number, size: number): string => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let row = 0; row < n; row++) for (let col = 0; col < n; col++) if (qr.isDark(row, col)) d += `M${col} ${row}h1v1h-1z`;
    return `<path transform="translate(${x} ${y}) scale(${size / n})" d="${d}" fill="${INK}" shape-rendering="crispEdges"/>`;
};

const drawing = (width: number, height: number, inside: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${inside}</svg>`);

/** Unknown, or a listing from before places were kept. */
const placeOf = (city: string | null) => (city && city !== 'Unknown' ? known(city, REGULAR) : '');
const handedOver = (delivery: string | null) => (delivery === 'meetup' ? 'En persona' : delivery === 'shipping' ? 'Con envío' : 'Envío o en persona');

// ---------- Pictures ----------

const HEAVY = 15 * 1024 * 1024;
/** Only photos in our own storage are opened. */
export const isOurPhoto = (url: string | null | undefined): url is string => {
    const base = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
    return !!base && !!url && url.startsWith(`${base}/storage/v1/object/public/`);
};
const photoOf = async (url: string): Promise<Buffer> => {
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(12_000) });
    if (!res.ok) throw new Error(`Photo: HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length === 0 || bytes.length > HEAVY) throw new Error('Photo empty or too large');
    return bytes;
};

/** The whole photo in a frame of another shape, on a soft, light copy of itself; one that nearly fits fills it. */
const framed = async (photo: Buffer, width: number, height: number): Promise<Buffer> => {
    const { default: sharp } = await import('sharp');
    // Turned upright and small first: everything after it is cheap.
    const { data, info } = await sharp(photo, { limitInputPixels: 80_000_000 }).rotate().flatten({ background: '#ffffff' }).toColourspace('srgb')
        .resize({ width: width * 1.5, height: height * 1.5, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 92 }).toBuffer({ resolveWithObject: true });
    const loss = 1 - Math.min(info.width / info.height / (width / height), width / height / (info.width / info.height));
    if (loss < 0.14) return sharp(data).resize(width, height, { fit: 'cover' }).toBuffer();
    const behind = await sharp(data).resize(Math.round(width / 12), Math.round(height / 12), { fit: 'cover' }).blur(5).modulate({ saturation: 0.85 }).toBuffer();
    const front = await sharp(data).resize(width, height, { fit: 'inside' }).toBuffer();
    return sharp(behind).resize(width, height, { kernel: 'cubic' })
        .composite([{ input: { create: { width, height, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0.42 } } } }, { input: front, gravity: 'centre' }]).jpeg({ quality: 92 }).toBuffer();
};

export const listingPicture = async (l: PictureFacts, kind: PictureKind): Promise<Buffer> => {
    const { default: sharp } = await import('sharp');
    const photo = await photoOf(l.photo);
    if (kind === 'small') return sharp(photo, { limitInputPixels: 80_000_000 }).rotate().flatten({ background: '#ffffff' }).toColourspace('srgb').resize(240, 240, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();

    const price = known(l.status === 'sold' ? 'Vendido' : money(l.price, l.currency), BOLD);
    if (kind === 'link') {
        const width = 1200, height = 630, size = 58, pill = Math.round(widthOf(price, BOLD, size, -0.01)) + 72;
        const over = `<rect x="36" y="${height - 36 - 92}" width="${pill}" height="92" rx="46" fill="#fff"/>${write(price, BOLD, size, 72, height - 36 - 26, INK, -0.01)}`;
        return sharp(await framed(photo, width, height)).composite([{ input: drawing(width, height, over) }]).jpeg({ quality: 84 }).toBuffer();
    }

    const width = 1080, height = 1350, top = 810, side = 60, qr = 252, room = width - 2 * side - qr - 44;
    const name = wrap(known(l.title, BOLD), BOLD, 46, room, 2), place = [placeOf(l.city), handedOver(l.delivery)].filter(Boolean).join('. ') + '.';
    let y = top + 52 + 80;
    let words = write(price, BOLD, Math.min(100, 100 * room / widthOf(price, BOLD, 100, -0.02)), side, y, INK, -0.02);
    y += 14;
    for (const line of name) { y += 60; words += write(line, BOLD, 46, side, y, INK); }
    y += 52;
    words += write(wrap(place, REGULAR, 36, room, 1)[0], REGULAR, 36, side, y, SOFT);
    const paper = `<rect width="${width}" height="${height - top}" y="${top}" fill="#fff"/>${words}${logo(side, height - 52 - 72, 72)}${code(`${SITE}/product/${l.id}`, width - side - qr, height - 52 - qr, qr)}`;
    return sharp({ create: { width, height, channels: 3, background: '#ffffff' } })
        .composite([{ input: await framed(photo, width, top), left: 0, top: 0 }, { input: drawing(width, height, paper), left: 0, top: 0 }]).jpeg({ quality: 88 }).toBuffer();
};
