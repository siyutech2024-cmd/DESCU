import { createClient } from '@supabase/supabase-js';
import { CANONICAL_CATEGORIES, normalizeCategory, type CanonicalCategory } from './_lib/domain/categories.js';
import { directory } from './_lib/domain/wholesaleShelf.js';
import { itemOf } from './_lib/domain/wholesaleStock.js';
import { ALL_MEXICO_SLUG, SEO_CITIES, productInCity } from './_lib/seo/cities.js';
import { escapeXml } from './_lib/seo/html.js';
import { BASE_URL, HOW_IT_WORKS_PATH, WHOLESALE_PATH, categorySlug, wholesaleCategoryPath, wholesalePath } from './_lib/seo/site.js';
import { allRows, readAll } from './_lib/services/wholesaleCatalogue.js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

/**
 * /sitemap.xml names the parts, each small enough for one answer however many products there are:
 *
 *   /sitemap-paginas.xml       fixed pages, category × city pages that have listings, wholesale categories with goods
 *   /sitemap-articulos-1.xml   second-hand listings, oldest first, so that new ones only change the last part
 *   /sitemap-mayoreo-1.xml     wholesale products, the same way
 *
 * Every page carries the day it really changed, never "today": that is what makes search engines trust the dates and
 * come back for the new ones. Nothing has to be done for new goods; they are in here within the hour.
 */

/** Last time the fixed text of these pages changed: raise it when editing them. */
const STATIC_LASTMOD = '2026-12-23';
/** Pages in one part: about 2 MB, below the 4.5 MB one answer may have. */
const PART = 2000;

interface Listing { id: string; created_at: string; listed_at: string | null; images: string[] | null; category: string | null; city: string | null; town: string | null; location_display_name: string | null }
interface Url { path: string; lastmod: string; image?: string; /** Only in one language. */ alone?: boolean }

const day = (iso: string) => iso.slice(0, 10);
const newest = (days: string[]) => days.reduce((a, b) => (a > b ? a : b), '');
/** When it went on sale: `updated_at` also moves when somebody only looks at a listing. */
const since = (l: Listing) => day(l.listed_at ?? l.created_at);
/** The day the pages of all listings changed what they say (listingText.ts), so that crawlers read them again. */
const LISTING_PAGES = '2026-12-23';
const pageOf = (l: Listing) => newest([since(l), LISTING_PAGES]);

const urlset = (urls: Url[]) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.map(({ path, lastmod, image, alone }) => {
        const at = `${BASE_URL}${path}`;
        const languages = alone ? '' : [['es-MX', at], ['en', `${at}?lang=en`], ['zh', `${at}?lang=zh`], ['x-default', at]].map(([lang, href]) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${href}"/>`).join('');
        return `<url><loc>${at}</loc><lastmod>${lastmod}</lastmod>${languages}${image ? `<image:image><image:loc>${escapeXml(image)}</image:loc></image:image>` : ''}</url>`;
    }).join('\n')}
</urlset>`;
const index = (parts: { name: string; lastmod: string }[]) => `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${parts.map(p => `<sitemap><loc>${BASE_URL}/sitemap-${p.name}.xml</loc><lastmod>${p.lastmod}</lastmod></sitemap>`).join('\n')}
</sitemapindex>`;

const listings = async (): Promise<Listing[]> => {
    if (!supabaseUrl || !supabaseKey) throw new Error('Supabase not configured');
    const supabase = createClient(supabaseUrl, supabaseKey);
    const { rows, error } = await allRows<Listing>((from, to) => supabase.from('products')
        .select('id, created_at, listed_at, images, category, city, town, location_display_name').eq('status', 'active').is('deleted_at', null)
        .order('created_at', { ascending: true }).order('id').range(from, to));
    if (error) throw error;
    return rows;
};
/** Wholesale products on sale, oldest first. A catalogue that cannot be read leaves the rest of the map alone. */
const wholesale = async () => {
    const { products, rows } = await readAll().catch((err: Error) => { console.error('[Sitemap] wholesale:', err.message); return { products: [], rows: [] }; });
    const active = rows.filter(r => r.status === 'active').sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.code < b.code ? -1 : 1));
    return { products, active, changed: (r: (typeof active)[number]) => day(r.updated_at ?? r.created_at) };
};

const pages = (all: Listing[], { products, active, changed }: Awaited<ReturnType<typeof wholesale>>): Url[] => {
    const urls: Url[] = [
        { path: '/', lastmod: newest([...all.map(since), STATIC_LASTMOD]) },
        { path: HOW_IT_WORKS_PATH, lastmod: STATIC_LASTMOD },
        { path: WHOLESALE_PATH, lastmod: newest([...active.map(changed), STATIC_LASTMOD]) },
        { path: '/privacy-policy', lastmod: STATIC_LASTMOD, alone: true },
    ];
    // Wholesale: every category and group with something on sale.
    const last = new Map<string, string>();
    for (const r of active) {
        const { group, category } = itemOf(r);
        for (const slug of [group, category]) last.set(slug, newest([last.get(slug) ?? '', changed(r)]));
    }
    for (const c of directory(products)) for (const slug of new Set([c.id, ...c.groups.map(g => g.id)])) urls.push({ path: wholesaleCategoryPath(slug), lastmod: last.get(slug) ?? STATIC_LASTMOD });
    // Second-hand: category × place, only where there is something (the others are `noindex`).
    const landing = (path: string, found: Listing[]) => { if (found.length > 0) urls.push({ path, lastmod: newest(found.map(since)) }); };
    const byCategory = new Map<CanonicalCategory, Listing[]>(CANONICAL_CATEGORIES.map(c => [c, []]));
    for (const l of all) byCategory.get(normalizeCategory(l.category))!.push(l);
    for (const [category, found] of byCategory) {
        landing(`/buy/${categorySlug(category)}/in/${ALL_MEXICO_SLUG}`, found);
        for (const city of SEO_CITIES) landing(`/buy/${categorySlug(category)}/in/${city.slug}`, found.filter(l => productInCity(city, l)));
    }
    for (const city of SEO_CITIES) landing(`/buy/all/in/${city.slug}`, all.filter(l => productInCity(city, l)));
    return urls;
};

export default async function handler(req: any, res: any) {
    try {
        const part = req.query?.part, asked = typeof part === 'string' ? /^(paginas|articulos|mayoreo)(?:-(\d{1,4}))?$/.exec(part) : null;
        if (part !== undefined && !asked) return res.status(404).send('Not found');
        let xml: string;
        if (!asked) {
            const [all, goods] = await Promise.all([listings(), wholesale()]);
            const parts = <T>(name: string, rows: T[], changed: (r: T) => string) => Array.from({ length: Math.ceil(rows.length / PART) }, (_, i) =>
                ({ name: `${name}-${i + 1}`, lastmod: newest(rows.slice(i * PART, (i + 1) * PART).map(changed)) }));
            xml = index([
                { name: 'paginas', lastmod: newest([...all.map(since), ...goods.active.map(goods.changed), STATIC_LASTMOD]) },
                ...parts('articulos', all, pageOf), ...parts('mayoreo', goods.active, goods.changed),
            ]);
        } else {
            const [, name, nth] = asked, from = (Number(nth ?? 1) - 1) * PART, cut = <T>(rows: T[]) => rows.slice(Math.max(0, from), Math.max(0, from + PART));
            const urls = name === 'paginas' ? pages(...await Promise.all([listings(), wholesale()]))
                : name === 'articulos' ? cut(await listings()).map(l => ({ path: `/product/${l.id}`, lastmod: pageOf(l), image: l.images?.[0] }))
                    : await wholesale().then(g => cut(g.active).map(r => ({ path: wholesalePath(r.code), lastmod: g.changed(r), image: r.images?.[0] })));
            if (urls.length === 0) return res.status(404).send('Not found');
            xml = urlset(urls);
        }
        res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400');
        res.status(200).send(xml);
    } catch (err) {
        console.error('[Sitemap]', err);
        res.setHeader('Cache-Control', 'no-store');
        res.status(500).send('Error generating sitemap');
    }
}
