import { waitUntil } from '@vercel/functions';
import { supabase } from '../db/supabase.js';
import { normalizeCategory } from '../domain/categories.js';
import { ALL_CATEGORIES } from '../domain/wholesaleGroups.js';
import { TYPES, typePath } from '../domain/wholesaleTypes.js';
import { ALL_MEXICO_SLUG } from '../seo/cities.js';
import { BASE_URL, WHOLESALE_PATH, landingPath, wholesaleCategoryPath, wholesalePath } from '../seo/site.js';
import { livePages } from './pageService.js';
import { pagePath } from '../domain/pages.js';
import { allRows, changedSince, everythingAtOnce, countLater, orNothing, readNew } from './wholesaleCatalogue.js';

/**
 * New goods are announced by themselves. IndexNow tells Bing (which ChatGPT search and Copilot build on), Yandex and
 * others at once which pages are new, changed or gone. Google has no such door for shops: it reads /sitemap.xml, where
 * every page carries the day it last changed.
 */
const KEY = 'e8f4a2b1c3d5e6f7a8b9c0d1e2f3a4b5';
/** The service takes ten thousand addresses at a time. */
const MOST = 10_000;

/** The day the pages of all wholesale products changed what they say: raise it with their texts, and search engines hear of every one of them once. */
export const WHOLESALE_PAGES = '2026-12-25';
const TOLD = 'wholesale_pages_told';
/** The same for the pages of what shops ask for by its name (domain/wholesaleTypes.ts), with the categories they are linked from: raise it with their texts, or when there are new ones. */
export const TYPE_PAGES = '2026-12-27';
const TYPES_TOLD = 'type_pages_told';

const live = () => process.env.VERCEL_ENV === 'production';

const send = async (urlList: string[]): Promise<number> => {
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
/** Addresses without the domain, however many. Returns how many were taken; a failure is only logged, the next hourly round repeats it. */
export const announce = async (paths: string[]): Promise<number> => {
    const all = [...new Set(paths)].map(p => `${BASE_URL}${p}`);
    if (!live()) return 0;
    let taken = 0;
    for (let i = 0; i < all.length; i += MOST) taken += await send(all.slice(i, i + MOST));
    return taken;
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
    // Goods somebody added without the app are read first, so that they are found at all.
    await orNothing(readNew({ now: true }), 0);
    countLater();
    const [pages, live, gone, goods] = await Promise.all([
        // Written pages that changed, or whose day has come.
        livePages().catch(() => []),
        allRows<{ id: string; category: string }>((a, b) => supabase.from('products').select(listing).eq('status', 'active').is('deleted_at', null).gt('listed_at', since).order('id').range(a, b)),
        allRows<{ id: string; category: string }>((a, b) => supabase.from('products').select(listing).in('status', ['sold', 'inactive', 'deleted']).gt('updated_at', since).order('id').range(a, b)),
        orNothing(changedSince(since), []),
    ]);
    if (live.error || gone.error) console.error('[IndexNow] listings:', (live.error ?? gone.error)!.message);
    const fresh = pages.filter(p => p.changed > since);
    return announce([...live.rows, ...gone.rows].flatMap(listingPages).concat(wholesalePages(goods), fresh.map(pagePath), fresh.length > 0 ? ['/guias', '/busco'] : []));
};

/** Tells search engines about these pages once, and keeps under `key` that it was done for this day. Returns how many. */
const tellOnce = async (key: string, day: string, pathsOf: () => string[] | Promise<string[]>): Promise<number> => {
    const { data, error } = await supabase.from('system_settings').select('setting_value').eq('setting_key', key).maybeSingle();
    if (error || data?.setting_value === day) return 0;
    const told = await announce(await pathsOf());
    if (told > 0) await supabase.from('system_settings').upsert({ setting_key: key, setting_value: day }, { onConflict: 'setting_key' });
    return told;
};
/** After the texts of all wholesale pages changed, or new kinds of pages came: every one of them, once. Returns how many. */
export const announceNewTexts = async (): Promise<number> => {
    if (!live()) return 0;
    const types = await tellOnce(TYPES_TOLD, TYPE_PAGES, () => ['/', WHOLESALE_PATH, ...TYPES.map(typePath), ...ALL_CATEGORIES.flatMap(c => [c.id, ...c.groups.map(g => g.id)]).map(wholesaleCategoryPath)]);
    const goods = await tellOnce(TOLD, WHOLESALE_PAGES, async () => {
        const paths: string[] = [];
        for await (const some of everythingAtOnce()) paths.push(...some.map(p => wholesalePath(p.code)));
        return paths;
    });
    return types + goods;
};
