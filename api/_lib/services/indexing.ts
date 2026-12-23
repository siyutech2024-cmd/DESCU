import { waitUntil } from '@vercel/functions';
import { supabase } from '../db/supabase.js';
import { normalizeCategory } from '../domain/categories.js';
import { ALL_MEXICO_SLUG } from '../seo/cities.js';
import { BASE_URL, WHOLESALE_PATH, landingPath, wholesaleCategoryPath, wholesalePath } from '../seo/site.js';
import { allRows, readAll } from './wholesaleCatalogue.js';
import { itemOf } from '../domain/wholesaleStock.js';

/**
 * New goods are announced by themselves. IndexNow tells Bing (which ChatGPT search and Copilot build on), Yandex and
 * others at once which pages are new, changed or gone. Google has no such door for shops: it reads /sitemap.xml, where
 * every page carries the day it last changed.
 */
const KEY = 'e8f4a2b1c3d5e6f7a8b9c0d1e2f3a4b5';
/** The service takes ten thousand addresses at a time. */
const MOST = 10_000;

const live = () => process.env.VERCEL_ENV === 'production';

/** Addresses without the domain. Returns how many were taken; a failure is only logged, the next hourly round repeats it. */
export const announce = async (paths: string[]): Promise<number> => {
    const urlList = [...new Set(paths)].slice(0, MOST).map(p => `${BASE_URL}${p}`);
    if (urlList.length === 0 || !live()) return 0;
    try {
        const res = await fetch('https://api.indexnow.org/indexnow', {
            method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, signal: AbortSignal.timeout(10_000),
            body: JSON.stringify({ host: 'descu.ai', key: KEY, keyLocation: `${BASE_URL}/${KEY}.txt`, urlList }),
        });
        console.log(`[IndexNow] ${urlList.length} pages: ${res.status}`);
        return res.ok ? urlList.length : 0;
    } catch (err) {
        console.error('[IndexNow]', (err as Error).message);
        return 0;
    }
};

/** The same after the answer was sent, so nobody waits for it. */
export const announceSoon = (paths: string[]): void => {
    const work = announce(paths).then(() => undefined);
    try { waitUntil(work); } catch { /* outside Vercel the promise simply runs */ }
};

/** Everything a change to these products shows on: their own pages, their group, their category and the front page. */
export const wholesalePages = (products: { code: string; group: string; category: string }[]): string[] =>
    products.length === 0 ? [] : [...new Set([...products.map(p => wholesalePath(p.code)), ...products.flatMap(p => [wholesaleCategoryPath(p.group), wholesaleCategoryPath(p.category)]), WHOLESALE_PATH])];

export const listingPages = (listing: { id: string; category?: string | null }): string[] =>
    [`/product/${listing.id}`, landingPath(normalizeCategory(listing.category), ALL_MEXICO_SLUG), '/'];

/**
 * Every page that changed in the last minutes, however it was changed: the safety net behind the immediate notices.
 * Listings count when they went live or stopped being on sale, not every time somebody looks at them.
 */
export const announceChanged = async (minutes: number): Promise<number> => {
    const since = new Date(Date.now() - minutes * 60_000).toISOString();
    const listing = 'id, category';
    const [live, gone, { rows }] = await Promise.all([
        allRows<{ id: string; category: string }>((a, b) => supabase.from('products').select(listing).eq('status', 'active').is('deleted_at', null).gt('listed_at', since).order('id').range(a, b)),
        allRows<{ id: string; category: string }>((a, b) => supabase.from('products').select(listing).in('status', ['sold', 'inactive', 'deleted']).gt('updated_at', since).order('id').range(a, b)),
        readAll({ now: true }),
    ]);
    if (live.error || gone.error) console.error('[IndexNow] listings:', (live.error ?? gone.error)!.message);
    const goods = rows.filter(r => (r.updated_at ?? r.created_at) > since).map(itemOf);
    return announce([...live.rows, ...gone.rows].flatMap(listingPages).concat(wholesalePages(goods.map(g => ({ code: g.code, group: g.group, category: g.category })))));
};
