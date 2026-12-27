import { createClient } from '@supabase/supabase-js';
import { CANONICAL_CATEGORIES, normalizeCategory, type CanonicalCategory } from './_lib/domain/categories.js';
import { ALL_MEXICO_SLUG, SEO_CITIES, productInCity } from './_lib/seo/cities.js';
import { escapeXml } from './_lib/seo/html.js';
import { TYPE_PAGES, WHOLESALE_PAGES } from './_lib/services/indexing.js';
import { categoryById, groupById } from './_lib/domain/wholesaleGroups.js';
import { TYPES, typePath } from './_lib/domain/wholesaleTypes.js';
import { coverPath, pagePath, type PageCard } from './_lib/domain/pages.js';
import { livePages } from './_lib/services/pageService.js';
import { BASE_URL, CONTACT_PATH, GUIDES_PATH, HOW_IT_WORKS_PATH, PRIVACY_PATH, RETURNS_PATH, TERMS_PATH, WANTED_PATH, WHOLESALE_PARTNERS_PATH, WHOLESALE_PATH, categorySlug, wholesaleCategoryPath, wholesalePath } from './_lib/seo/site.js';
import { allRows, directory, everything, isNotInstalled, partsOf } from './_lib/services/wholesaleCatalogue.js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

/**
 * /sitemap.xml names the parts, each small enough for one answer however many products there are:
 *
 *   /sitemap-paginas.xml       fixed pages, guides, themes and wanted pages, category × city pages that have listings, wholesale categories with goods and what is asked for by its name
 *   /sitemap-articulos-1.xml   second-hand listings, oldest first, so that new ones only change the last part
 *   /sitemap-mayoreo-1.xml     wholesale products M-0001 to M-2000, and so on
 *
 * Every page carries the day it really changed, never "today": that is what makes search engines trust the dates and
 * come back for the new ones. Nothing has to be done for new goods; they are in here within the hour.
 */

/** Last time the fixed text of these pages changed: raise it when editing them. */
const STATIC_LASTMOD = '2026-12-27';
/** Pages in one part: about 2 MB, below the 4.5 MB one answer may have. */
const PART = 2000;

interface Listing { id: string; created_at: string; listed_at: string | null; images: string[] | null; category: string | null; city: string | null; town: string | null; location_display_name: string | null }
interface Url { path: string; lastmod: string; image?: string; /** Only in one language. */ alone?: boolean }

const day = (iso: string) => iso.slice(0, 10);
const newest = (days: string[]) => days.reduce((a, b) => (a > b ? a : b), '');
/** When it went on sale: `updated_at` also moves when somebody only looks at a listing. */
const since = (l: Listing) => day(l.listed_at ?? l.created_at);
/** When the pages of all listings changed what they say (listingText.ts), so that crawlers read them again. */
const LISTING_PAGES = '2026-12-25T16:00:00Z';
/** When only the structured data of all wholesale products changed (wholesaleSchema.ts): Google shall read them again, Bing need not be told (`WHOLESALE_PAGES`). */
const WHOLESALE_DATA = '2026-12-27T02:00:00Z';
const goodsPage = (changed: string) => newest([day(changed), WHOLESALE_PAGES, WHOLESALE_DATA]);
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
/** Before their migration has run there are none. Any other failure is an error: a map with pages missing would be kept for hours, and Google comes back for one it could not read. */
const orNone = <T>(work: Promise<T[]>): Promise<T[]> => work.catch(err => { if (isNotInstalled(err)) return []; throw err; });

const pages = (all: Listing[], categories: Awaited<ReturnType<typeof directory>>, written: PageCard[]): Url[] => {
    const urls: Url[] = [
        { path: '/', lastmod: newest([...all.map(since), STATIC_LASTMOD]) },
        { path: HOW_IT_WORKS_PATH, lastmod: STATIC_LASTMOD },
        { path: WHOLESALE_PATH, lastmod: newest([...categories.map(c => day(c.changed)), STATIC_LASTMOD]) },
        { path: WHOLESALE_PARTNERS_PATH, lastmod: STATIC_LASTMOD },
        ...[RETURNS_PATH, CONTACT_PATH, TERMS_PATH, PRIVACY_PATH].map(path => ({ path, lastmod: STATIC_LASTMOD, alone: true })),
    ];
    // Written in the back office, only in Spanish.
    const newestOf = (kinds: PageCard['kind'][]) => newest([STATIC_LASTMOD, ...written.filter(p => kinds.includes(p.kind)).map(p => day(p.changed))]);
    urls.push({ path: WANTED_PATH, lastmod: newestOf(['busco']), alone: true });
    if (written.some(p => p.kind !== 'busco')) urls.push({ path: GUIDES_PATH, lastmod: newestOf(['guia', 'tema']), alone: true });
    for (const p of written) urls.push({ path: pagePath(p), lastmod: day(p.changed), alone: true, image: `${BASE_URL}${coverPath(p)}` });
    // Wholesale: every category and group with something on sale.
    for (const c of categories) for (const at of [c, ...c.groups.filter(g => g.id !== c.id)]) urls.push({ path: wholesaleCategoryPath(at.id), lastmod: newest([day(at.changed), STATIC_LASTMOD]) });
    // What shops ask for by its name, only in Spanish: it changes with the goods of its category.
    for (const t of TYPES) {
        const category = categories.find(c => c.id === (groupById(t.home)?.category ?? categoryById(t.home)?.id)), at = category?.groups.find(g => g.id === t.home) ?? category;
        if (at) urls.push({ path: typePath(t), lastmod: newest([day(at.changed), TYPE_PAGES]), alone: true, image: at.picture ?? undefined });
    }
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
        const part = req.query?.part, asked = typeof part === 'string' ? /^(paginas|articulos|mayoreo)(?:-(\d{1,5}))?$/.exec(part) : null;
        if (part !== undefined && !asked) return res.status(404).send('Not found');
        let xml: string;
        if (!asked) {
            const [all, goods, written] = await Promise.all([listings(), orNone(partsOf(PART)), orNone(livePages())]);
            const changed = goods.map(g => ({ name: `mayoreo-${g.part}`, lastmod: goodsPage(g.changed) }));
            xml = index([
                { name: 'paginas', lastmod: newest([...all.map(since), ...changed.map(g => g.lastmod), ...written.map(p => day(p.changed)), STATIC_LASTMOD]) },
                ...Array.from({ length: Math.ceil(all.length / PART) }, (_, i) => ({ name: `articulos-${i + 1}`, lastmod: newest(all.slice(i * PART, (i + 1) * PART).map(pageOf)) })),
                ...changed,
            ]);
        } else {
            const [, name, nth] = asked, from = (Number(nth ?? 1) - 1) * PART;
            let urls: Url[] = [];
            if (name === 'paginas') urls = pages(...await Promise.all([listings(), orNone(directory()), orNone(livePages())]));
            else if (name === 'articulos') urls = (await listings()).slice(Math.max(0, from), Math.max(0, from + PART)).map(l => ({ path: `/product/${l.id}`, lastmod: pageOf(l), image: l.images?.[0] }));
            else if (from >= 0) for await (const some of everything({ after: from, to: from + PART })) urls.push(...some.map(p => ({ path: wholesalePath(p.code), lastmod: goodsPage(p.changed), image: p.images?.[0], alone: true })));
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
