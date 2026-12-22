import { HttpError, asyncHandler, forbidden } from '../lib/http.js';
import { resolveViewer, type AuthenticatedRequest } from '../middleware/userAuth.js';
import { deleteAccount, openOrdersOf } from '../services/accountDeletionService.js';

/** GET /api/users/me/deletion — how many purchases and sales have to be finished first. */
export const getDeletion = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    res.json({ openOrders: await openOrdersOf(req.user!.id) });
});

/** DELETE /api/users/me — the signed-in person deletes their account. It cannot be undone. */
export const deleteOwnAccount = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    // Whoever runs the site would lock themselves out of it.
    if ((await resolveViewer(req))?.isAdmin) throw forbidden('Administrator accounts cannot be deleted here');
    const openOrders = await openOrdersOf(userId);
    if (openOrders > 0) throw new HttpError(409, 'There are purchases or sales in progress', { openOrders });
    await deleteAccount(userId);
    console.log('[Account] deleted at the owner’s request:', userId);
    res.json({ success: true });
});
