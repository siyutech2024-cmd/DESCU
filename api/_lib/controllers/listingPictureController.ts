import type { Request } from 'express';
import { supabase } from '../db/supabase.js';
import { asyncHandler, HttpError, notFound } from '../lib/http.js';
import { callerAddress, withinLimit } from '../lib/limits.js';
import { readPictureName } from '../domain/pictureNames.js';
import { isOurPhoto, listingPicture } from '../services/listingPicture.js';

/** GET /foto/{id}[-{version}][-tarjeta|-chica].jpg — see services/listingPicture.ts. */
export const getListingPicture = asyncHandler<Request>(async (req, res) => {
    const asked = readPictureName(String(req.params.file ?? req.query.file ?? ''));
    if (!asked) throw notFound('No such picture');
    const { data: p, error } = await supabase.from('products').select('id, title, title_es, price, currency, status, images, city, delivery_type, deleted_at').eq('id', asked.id).maybeSingle();
    if (error) throw error;
    const photo = p?.images?.[0];
    if (!p || p.deleted_at || !['active', 'sold'].includes(p.status) || !photo) throw notFound('No such picture');
    // A photo that is kept elsewhere is shown as it is.
    if (!isOurPhoto(photo)) { if (/^https:\/\//.test(photo) && asked.kind !== 'card') res.redirect(302, photo); else throw notFound('No such picture'); return; }
    if (!withinLimit(`foto:${callerAddress(req)}`, 240, 60_000)) throw new HttpError(429, 'Too many pictures');
    const picture = await listingPicture({
        id: p.id, title: p.title_es || p.title || '', price: Number(p.price) || 0, currency: p.currency, status: p.status, photo, city: p.city, delivery: p.delivery_type,
    }, asked.kind);
    // With a version in its name it never changes; without one it is looked up again after an hour.
    res.set('Cache-Control', asked.version ? 'public, max-age=604800, s-maxage=2592000' : 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400').type('jpeg').send(picture);
});
