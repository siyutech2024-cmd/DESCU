import { supabase } from '../db/supabase.js';
import { DELETED_LISTING, DELETED_NAME } from '../domain/account.js';
import { isForgotten } from '../domain/deadlines.js';
import type { OrderStatus } from '../domain/orderStatus.js';
import { closeOrder } from './orderTransitionService.js';
import { IDENTITY_BUCKET } from './verificationService.js';

/**
 * Deleting an account for good, when its owner asks for it.
 *
 *   goes    name, photo, e-mail and place; listings nobody ordered, with their photos; addresses,
 *           bank details, favourites, saved searches, notices and the devices they go to, what was hidden,
 *           the assistant's settings, ID photos; orders that wait for a card are closed
 *   stays   orders with their payments and delivery address (tax records, claims), what the buyer
 *           bought, and the messages already sent, all under the name "Cuenta eliminada"
 *
 * The sign-in record is scrambled instead of removed (a "soft delete"): orders and messages still
 * point to it, and the same Google account can register again as somebody new. Every step can be
 * repeated and the sign-in goes last, so a deletion that stopped halfway is finished by asking again.
 */

const OPEN_STATUSES: OrderStatus[] = ['paid', 'escrow_held', 'meetup_arranged', 'shipped', 'delivered', 'disputed', 'completed_pending_payout'];

/**
 * Purchases and sales that still need this person: goods or money on the way. A deal in cash that nobody has moved for a month
 * does not count, and neither does an order that nobody has paid: that one is closed along with the account.
 */
export const openOrdersOf = async (userId: string): Promise<number> => {
    const { data, error } = await supabase.from('orders').select('id, status, payment_method, closes_at, created_at, updated_at, meetup_time')
        .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`).in('status', OPEN_STATUSES).limit(500);
    if (error) throw error;
    return (data ?? []).filter(o => o.payment_method === 'online' || !isForgotten(o)).length;
};

const closeUnpaid = async (userId: string): Promise<void> => {
    const { data, error } = await supabase.from('orders').select('id, status, seller_id, stripe_payment_intent_id')
        .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`).eq('status', 'pending_payment').limit(500);
    if (error) throw error;
    for (const order of data ?? []) await closeOrder(order, order.seller_id === userId ? 'seller' : 'buyer', { description: 'Closed: the account was deleted' });
};

/** Runs a query; a table this environment does not have holds nothing to delete. */
const run = async (query: PromiseLike<{ error: { code?: string } | null }>): Promise<void> => {
    const { error } = await query;
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') throw error;
};

const chunks = <T>(list: T[], size = 100): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

const removeFiles = async (bucket: string, paths: string[]): Promise<void> => {
    for (const some of chunks(paths)) {
        const { error } = await supabase.storage.from(bucket).remove(some);
        if (error) throw error;
    }
};
/** Every file below a folder, sub-folders included. */
const removeFolder = async (bucket: string, folder: string): Promise<void> => {
    const { data, error } = await supabase.storage.from(bucket).list(folder, { limit: 1000 });
    if (error) {
        if (/not found/i.test(error.message)) return;
        throw error;
    }
    for (const sub of (data ?? []).filter(f => !f.id)) await removeFolder(bucket, `${folder}/${sub.name}`);
    await removeFiles(bucket, (data ?? []).filter(f => f.id).map(f => `${folder}/${f.name}`));
};

const PHOTO = /\/storage\/v1\/object\/public\/products\/([^?#]+)/;
const photosOf = (listings: { images: string[] | null }[]): string[] =>
    listings.flatMap(l => l.images ?? []).map(url => PHOTO.exec(String(url))?.[1]).filter((p): p is string => !!p).map(decodeURIComponent);

/** All rows of a query, 500 at a time. */
const everyRow = async <T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => {
    const rows: T[] = [];
    for (let from = 0; ; from += 500) {
        const { data, error } = await page(from, from + 499);
        if (error) throw error;
        rows.push(...((data ?? []) as T[]));
        if (((data ?? []) as T[]).length < 500) return rows;
    }
};

const removeListings = async (userId: string): Promise<void> => {
    const now = new Date().toISOString();
    const listings = await everyRow<{ id: string; images: string[] | null }>((from, to) => supabase.from('products').select('id, images').eq('seller_id', userId).order('id').range(from, to));
    const orders = await everyRow<{ product_id: string }>((from, to) => supabase.from('orders').select('product_id').eq('seller_id', userId).order('id').range(from, to));
    const ordered = new Set(orders.map(o => o.product_id));
    const unsold = listings.filter(l => !ordered.has(l.id));

    // Off the site first, then the photos, then the words: a photo is never lost track of.
    await run(supabase.from('products').update({ status: 'inactive' }).eq('seller_id', userId).in('status', ['active', 'pending_review']));
    await run(supabase.from('products').update({ deleted_at: now }).eq('seller_id', userId).is('deleted_at', null));
    await run(supabase.from('products').update({ seller_name: DELETED_NAME, seller_email: null, seller_avatar: null, seller_verified: false, is_promoted: false }).eq('seller_id', userId));
    // A photo that also belongs to something a buyer bought stays with that purchase.
    const kept = new Set(photosOf(listings.filter(l => ordered.has(l.id))));
    await removeFiles('products', [...new Set(photosOf(unsold))].filter(p => !kept.has(p)));
    for (const some of chunks(unsold.map(l => l.id))) {
        await run(supabase.from('products').update({
            title: DELETED_LISTING, title_es: null, title_en: null, title_zh: null, description: null, description_es: null, description_en: null, description_zh: null, images: [],
            latitude: null, longitude: null, location_name: null, city: null, town: null, district: null, location_display_name: null, review_note: null,
        }).in('id', some));
        await run(supabase.from('listing_insights').delete().in('product_id', some));
    }
};

/** Rows that say something about this person and that nobody else needs. */
const PERSONAL: [table: string, column: string][] = [
    ['favorites', 'user_id'], ['user_addresses', 'user_id'], ['saved_searches', 'user_id'], ['notifications', 'user_id'],
    ['listing_assistants', 'seller_id'], ['blocks', 'blocker_id'], ['identity_verifications', 'user_id'], ['credit_scores', 'user_id'], ['user_profiles', 'user_id'],
    ['wholesale_partners', 'user_id'], ['wholesale_watchers', 'user_id'], ['buy_requests', 'user_id'], ['chat_marks', 'user_id'], ['notice_settings', 'user_id'], ['push_devices', 'user_id'], ['notice_log', 'user_id'],
];

export const deleteAccount = async (userId: string): Promise<void> => {
    await removeFolder(IDENTITY_BUCKET, userId);
    await closeUnpaid(userId);
    await removeListings(userId);
    await removeFolder('products', `avatars/${userId}`);
    for (const [table, column] of PERSONAL) await run(supabase.from(table).delete().eq(column, userId));
    await run(supabase.from('sellers').update({ bank_name: null, account_number: null, account_holder_name: null, bank_clabe: null, bank_holder_name: null, bank_info_updated_at: null, onboarding_complete: false }).eq('user_id', userId));
    await run(supabase.from('users').update({
        name: DELETED_NAME, email: null, avatar_url: null, verified_at: null,
        location_country: null, location_city: null, location_lat: null, location_lng: null, location_updated_at: null, updated_at: new Date().toISOString(),
    }).eq('id', userId));
    const { error } = await supabase.auth.admin.deleteUser(userId, true);
    if (error) throw error;
};
