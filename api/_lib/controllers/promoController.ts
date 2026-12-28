import type { Request } from 'express';
import { z } from 'zod';
import { dayInMexico, inOrder } from '../domain/promo.js';
import { asyncHandler, notFound, parseBody, parseParams } from '../lib/http.js';
import type { AdminRequest } from '../middleware/adminAuth.js';
import { PromosInput } from '../schemas/promo.js';
import { PROMO_PATH } from '../seo/site.js';
import { announceSoon } from '../services/indexing.js';
import { dropPromo, promoView, readPromos, savePromos } from '../services/promoService.js';

/** GET /api/promo — promotions of other shops, and our own goods of the kind. */
export const readPromo = asyncHandler<Request>(async (_req, res) => {
    // New ones are written down every day and should be there soon.
    res.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=600');
    res.json(await promoView());
});

// ---------- the desk ----------

const listed = (promos: Awaited<ReturnType<typeof readPromos>>) => { const today = dayInMexico(), { live, over } = inOrder(promos, today); return { today, live, over }; };
/** GET /api/admin/promo */
export const adminListPromos = asyncHandler<AdminRequest>(async (_req, res) => { res.json(listed(await readPromos())); });
/** POST /api/admin/promo — one or several; what is there already (same id or same link) is changed. */
export const adminSavePromos = asyncHandler<AdminRequest>(async (req, res) => {
    const { added, changed, promos } = await savePromos(parseBody(PromosInput, req.body).promos), list = listed(promos);
    if (list.live.length > 0) announceSoon([PROMO_PATH]);
    res.json({ added, changed, ...list });
});
/** DELETE /api/admin/promo/:id */
export const adminDropPromo = asyncHandler<AdminRequest>(async (req, res) => {
    if (!await dropPromo(parseParams(z.object({ id: z.string().max(60) }), req.params).id)) throw notFound('Promotion not found');
    res.json({ success: true });
});
