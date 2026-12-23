import { createClient } from '@supabase/supabase-js';
import { categoryById, groupById } from './_lib/domain/wholesaleGroups.js';
import { minimum, unitPrice } from './_lib/domain/wholesaleOrder.js';
import { bySizes } from './_lib/domain/wholesaleShelf.js';
import { escapeXml, formatPrice, truncate } from './_lib/seo/html.js';
import { BASE_URL, WHOLESALE_PATH, categoryLabel, wholesaleCategoryPath, wholesalePath } from './_lib/seo/site.js';
import { productText, slugTitle } from './_lib/seo/wholesaleText.js';
import { readAll } from './_lib/services/wholesaleCatalogue.js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

/**
 * What is new, newest first, for readers and for tools that post by themselves (Pinterest makes a pin of every new entry):
 *
 *   /rss.xml                              second-hand listings
 *   /rss-mayoreo.xml                      wholesale products, one entry per design
 *   /rss-mayoreo-bolsas-de-regalo.xml     the same for one category or group
 */
interface Entry { title: string; path: string; text: string; category: string; at: string; image?: string }
const MOST = 100;

const date = (iso: string) => new Date(iso).toUTCString();
const typeOf = (url: string) => (/\.png(\?|$)/i.test(url) ? 'image/png' : /\.webp(\?|$)/i.test(url) ? 'image/webp' : 'image/jpeg');
const channel = ({ title, path, text, self }: { title: string; path: string; text: string; self: string }, entries: Entry[]) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
<title>${escapeXml(title)}</title>
<link>${BASE_URL}${path}</link>
<description>${escapeXml(text)}</description>
<language>es-mx</language>
<lastBuildDate>${date(entries[0]?.at ?? new Date().toISOString())}</lastBuildDate>
<atom:link href="${BASE_URL}${self}" rel="self" type="application/rss+xml" />
<image><url>${BASE_URL}/logo-512.png</url><title>${escapeXml(title)}</title><link>${BASE_URL}${path}</link></image>
${entries.map(e => `<item>
<title>${escapeXml(e.title)}</title>
<link>${BASE_URL}${e.path}</link>
<guid isPermaLink="true">${BASE_URL}${e.path}</guid>
<description>${escapeXml(e.text)}</description>
<category>${escapeXml(e.category)}</category>
<pubDate>${date(e.at)}</pubDate>${e.image ? `
<media:content url="${escapeXml(e.image)}" medium="image" />
<enclosure url="${escapeXml(e.image)}" type="${typeOf(e.image)}" length="0" />` : ''}
</item>`).join('\n')}
</channel>
</rss>`;

const secondHand = async (): Promise<string> => {
    if (!supabaseUrl || !supabaseKey) throw new Error('Supabase not configured');
    const { data, error } = await createClient(supabaseUrl, supabaseKey).from('products')
        .select('id, title, title_es, title_en, description, description_es, description_en, price, currency, category, city, town, images, created_at')
        .eq('status', 'active').is('deleted_at', null).order('created_at', { ascending: false }).limit(MOST);
    if (error) throw error;
    return channel({ title: 'DESCU: segunda mano en México', path: '/', text: 'Los artículos más recientes de DESCU, el marketplace de segunda mano con inteligencia artificial en México. Electrónicos, autos, muebles, ropa y más.', self: '/rss.xml' }, (data ?? []).map(p => {
        const price = formatPrice(Number(p.price) || 0, p.currency || 'MXN');
        return {
            title: `${p.title_es || p.title_en || p.title || 'Producto en DESCU'} | ${price}`, path: `/product/${p.id}`, category: categoryLabel(p.category, 'es'), at: p.created_at, image: p.images?.[0],
            text: `${price}. ${truncate((p.description_es || p.description || p.description_en || '').trim(), 300)} ${p.city || p.town || 'México'}, México`,
        };
    }));
};

const wholesale = async (slug: string): Promise<string | null> => {
    const at = groupById(slug) ?? categoryById(slug);
    if (slug && !at) return null;
    const { products, rows } = await readAll();
    const since = new Map(rows.map(r => [r.id, r.created_at]));
    const newest = bySizes(products.filter(p => p.in_stock && p.tiers.length > 0 && (!slug || p.group === slug || p.category === slug)))
        .map(sizes => ({ p: sizes[0], sizes: sizes.length, at: since.get(sizes[0].id)! })).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, MOST);
    const name = slug ? slugTitle(slug, 'es') : '';
    return channel({
        title: `DESCU Mayoreo${name ? `: ${name}` : ''}`, path: slug ? wholesaleCategoryPath(slug) : WHOLESALE_PATH, self: `/rss-mayoreo${slug ? `-${slug}` : ''}.xml`,
        text: `Lo más nuevo ${name ? `en ${name.charAt(0).toLowerCase()}${name.slice(1)} ` : ''}al mayoreo para tiendas en México. Se pide por WhatsApp, sin cuenta.`,
    }, newest.map(({ p, sizes, at: day }) => ({
        title: `${p.title_es.replace(/ · /g, ', ')}: ${formatPrice(unitPrice(p, minimum(p)))} c/u al mayoreo`, path: wholesalePath(p.code), category: slugTitle(p.group ?? p.category, 'es'), at: day, image: p.images[0],
        text: `${productText(p, 'es').desc}${sizes > 1 ? ` Hay ${sizes} tamaños.` : ''}`,
    })));
};

export default async function handler(req: any, res: any) {
    try {
        const asked = typeof req.query?.de === 'string' ? /^mayoreo(?:-([a-z0-9-]{1,60}))?$/.exec(req.query.de) : null;
        const xml = req.query?.de === undefined ? await secondHand() : asked ? await wholesale(asked[1] ?? '') : null;
        if (!xml) return res.status(404).send('Not found');
        res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=1800, s-maxage=1800, stale-while-revalidate=86400');
        return res.status(200).send(xml);
    } catch (err) {
        console.error('[RSS]', err);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(500).send('Error generating RSS feed');
    }
}
