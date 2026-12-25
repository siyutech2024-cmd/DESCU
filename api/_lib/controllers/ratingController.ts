import type { Request } from 'express';
import { supabase } from '../db/supabase.js';
import { asyncHandler, badRequest, forbidden, parseBody, parseParams, unauthorized } from '../lib/http.js';
import type { AuthenticatedRequest } from '../middleware/userAuth.js';
import { RatingUserIdParamSchema, SubmitRatingSchema } from '../schemas/ratings.js';

const ratingBy = async (rater: string, target: string): Promise<{ id: string; score: number; comment: string | null } | null> => {
    const { data, error } = await supabase.from('ratings').select('id, score, comment').eq('rater_id', rater).eq('target_user_id', target).limit(1).maybeSingle();
    if (error) throw error;
    return data;
};

export const submitRating = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    // The rater is ALWAYS the authenticated user — never trust a rater_id from the body.
    const rater_id = req.user?.id;
    if (!rater_id) throw unauthorized();

    const { target_user_id, score, comment } = parseBody(SubmitRatingSchema, req.body);
    if (target_user_id === rater_id) throw badRequest('You cannot rate yourself');
    if (!(await haveCompletedOrder(rater_id, target_user_id))) {
        throw forbidden('You can rate someone only after completing an order with them');
    }

    // One rating for each person: a second one replaces what was said before.
    const said = { score, comment: comment || null };
    const before = await ratingBy(rater_id, target_user_id);
    const { data, error } = await (before
        ? supabase.from('ratings').update(said).eq('id', before.id)
        : supabase.from('ratings').insert({ rater_id, target_user_id, ...said })).select().single();
    if (error) throw error;

    res.json(data);
});

export const getUserRatingStats = asyncHandler<Request>(async (req, res) => {
    const { userId } = parseParams(RatingUserIdParamSchema, req.params);

    // Use the view we created
    const { data, error } = await supabase
        .from('user_rating_stats')
        .select('*')
        .eq('target_user_id', userId)
        .single();

    // PGRST116 is "no rows", which is fine — a user without ratings gets the empty stats.
    if (error && error.code !== 'PGRST116') throw error;

    res.json(data || { total_reviews: 0, average_rating: 0 });
});

/** Ratings count only between people who actually traded: a completed order in either direction. */
export const haveCompletedOrder = async (a: string, b: string): Promise<boolean> => {
    const { data, error } = await supabase.from('orders')
        .select('id')
        .in('status', ['completed', 'completed_pending_payout'])
        .or(`and(buyer_id.eq.${a},seller_id.eq.${b}),and(buyer_id.eq.${b},seller_id.eq.${a})`)
        .limit(1);
    if (error) throw error;
    return !!data && data.length > 0;
};

/** GET /api/ratings/:userId/can-rate — whether the caller may rate this user (drives the button), and what they said before. */
export const canRateUser = asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { userId } = parseParams(RatingUserIdParamSchema, req.params);
    const me = req.user!.id;
    const canRate = me !== userId && await haveCompletedOrder(me, userId);
    const mine = canRate ? await ratingBy(me, userId) : null;
    res.json({ canRate, mine: mine && { score: mine.score, comment: mine.comment } });
});
