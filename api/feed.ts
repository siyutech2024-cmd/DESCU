import { createClient } from '@supabase/supabase-js';
import { sendText } from './_lib/lib/bigAnswer.js';
import { listingItems, toJsonLines, toRss, wholesaleItems, type ListingRow } from './_lib/seo/feeds.js';
import { allRows, readAll } from './_lib/services/wholesaleCatalogue.js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

/**
 * Product feeds. A platform is given the address once and comes back by itself, so new goods, prices and stock reach it
 * without anybody uploading anything:
 *
 *   /feeds/google-mayoreo.xml    wholesale, for Google Merchant Center
 *   /feeds/meta-mayoreo.xml      wholesale, for a Meta catalogue (Facebook, Instagram, WhatsApp)
 *   /feeds/openai-mayoreo.jsonl  wholesale, for ChatGPT shopping
 *   /feeds/google-usado.xml, /feeds/meta-usado.xml   second-hand
 */
const FILES = new Map<unknown, { goods: 'mayoreo' | 'usado'; source: 'google' | 'facebook' | 'openai' }>([
    ['google-mayoreo.xml', { goods: 'mayoreo', source: 'google' }], ['meta-mayoreo.xml', { goods: 'mayoreo', source: 'facebook' }], ['openai-mayoreo.jsonl', { goods: 'mayoreo', source: 'openai' }],
    ['google-usado.xml', { goods: 'usado', source: 'google' }], ['meta-usado.xml', { goods: 'usado', source: 'facebook' }],
]);

const secondHand = async () => {
    if (!supabaseUrl || !supabaseKey) throw new Error('Supabase not configured');
    const supabase = createClient(supabaseUrl, supabaseKey);
    const { rows, error } = await allRows<ListingRow>((from, to) => supabase.from('products')
        .select('id, title, title_es, description, description_es, price, currency, images, category, country, condition').eq('status', 'active').is('deleted_at', null)
        .order('created_at', { ascending: false }).order('id').range(from, to));
    if (error) throw error;
    return listingItems(rows);
};

export default async function handler(req: any, res: any) {
    const file = FILES.get(req.query?.file);
    if (!file) return res.status(404).send('Not found');
    try {
        const items = file.goods === 'mayoreo' ? wholesaleItems((await readAll()).products) : await secondHand();
        res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400');
        // A list for machines; the pages are what search results should show.
        res.setHeader('X-Robots-Tag', 'noindex');
        if (file.source === 'openai') return sendText(res, 'application/x-ndjson; charset=utf-8', toJsonLines(items));
        return sendText(res, 'application/xml; charset=utf-8', toRss(items, { title: file.goods === 'mayoreo' ? 'DESCU Mayoreo' : 'DESCU, segunda mano', source: file.source }));
    } catch (err) {
        console.error('[Feed]', err);
        // Without this a platform would take an empty answer for an empty shop.
        res.setHeader('Cache-Control', 'no-store');
        return res.status(500).send('Error generating feed');
    }
}
