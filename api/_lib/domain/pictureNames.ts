/** Addresses of the pictures made of a listing (services/listingPicture.ts), for the server and the app alike. */
export type PictureKind = 'link' | 'card' | 'small';

interface Shown {
    id: string; price?: number | string | null; currency?: string | null; status?: string | null; images?: string[] | null;
    title?: string | null; title_es?: string | null; city?: string | null; delivery_type?: string | null;
}
/** Changes whenever the picture would look different, so nobody is shown an old price. */
export const pictureVersion = (l: Omit<Shown, 'id'>): string => {
    let h = 0x811c9dc5;
    for (const c of [Number(l.price) || 0, l.currency || 'MXN', l.status === 'sold', l.title_es || l.title || '', l.images?.[0] ?? '', l.city ?? '', l.delivery_type ?? ''].join('|')) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193);
    return (h >>> 0).toString(36);
};

export const picturePath = (id: string, version?: string | null, kind: PictureKind = 'link'): string =>
    `/foto/${id}${version ? `-${version}` : ''}${kind === 'card' ? '-tarjeta' : kind === 'small' ? '-chica' : ''}.jpg`;
export const listingPicturePath = (l: Shown, kind: PictureKind = 'link'): string => picturePath(l.id, pictureVersion(l), kind);

const NAME = /^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})(?:-(?!tarjeta\.|chica\.)([0-9a-z]{1,12}))?(-tarjeta|-chica)?\.jpg$/i;
export const readPictureName = (file: string): { id: string; version: string | null; kind: PictureKind } | null => {
    const m = NAME.exec(file);
    return m && { id: m[1].toLowerCase(), version: m[2] ?? null, kind: m[3] === '-tarjeta' ? 'card' : m[3] === '-chica' ? 'small' : 'link' };
};
