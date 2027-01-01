import { createClient } from '@supabase/supabase-js';
import { sendText, streamGzip, streamText } from './_lib/lib/bigAnswer.js';
import { CHATGPT_EACH, CHATGPT_GROUPS, RSS_FOOT, canBeSent, fitForChatGPT, listingItems, rssHead, rssItems, toJsonLines, toRss, wholesaleItems, type ListingRow } from './_lib/seo/feeds.js';
import { isSlug } from './_lib/domain/wholesaleShelf.js';
import { allRows, everything, everythingAtOnce, someOf } from './_lib/services/wholesaleCatalogue.js';
import { loadShippingPrices } from './_lib/services/shippingPriceService.js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

/**
 * Product feeds. A platform is given the address once and comes back by itself, so new goods, prices and stock reach it
 * without anybody uploading anything:
 *
 *   /feeds/google-mayoreo.xml    wholesale, for Google Merchant Center
 *   /feeds/meta-mayoreo.xml      wholesale, for a Meta catalogue (Facebook, Instagram, WhatsApp)
 *   /feeds/openai-mayoreo.jsonl  wholesale, for ChatGPT shopping; openai-mayoreo.jsonl.gz is the same as the compressed file its Business Hub asks for
 *   /feeds/openai-mayoreo-seleccion.jsonl.gz   some six thousand of them, to begin with
 *   /feeds/google-mayoreo-{category}.xml, /feeds/meta-mayoreo-{category}.xml   one category or group, for campaigns of their own
 *   /feeds/google-usado.xml, /feeds/meta-usado.xml   second-hand; for Google only what can be paid online and sent
 */
const FILES = new Map<unknown, { goods: 'mayoreo' | 'usado'; source: 'google' | 'facebook' | 'openai'; gz?: boolean; some?: boolean }>([
    ['google-mayoreo.xml', { goods: 'mayoreo', source: 'google' }], ['meta-mayoreo.xml', { goods: 'mayoreo', source: 'facebook' }], ['openai-mayoreo.jsonl', { goods: 'mayoreo', source: 'openai' }],
    ['openai-mayoreo.jsonl.gz', { goods: 'mayoreo', source: 'openai', gz: true }], ['openai-mayoreo-seleccion.jsonl.gz', { goods: 'mayoreo', source: 'openai', gz: true, some: true }],
    ['google-usado.xml', { goods: 'usado', source: 'google' }], ['meta-usado.xml', { goods: 'usado', source: 'facebook' }],
]);

const secondHand = async () => {
    if (!supabaseUrl || !supabaseKey) throw new Error('Supabase not configured');
    const supabase = createClient(supabaseUrl, supabaseKey);
    const { rows, error } = await allRows<ListingRow>((from, to) => supabase.from('products')
        .select('id, title, title_es, description, description_es, price, currency, images, category, country, condition, delivery_type, parcel').eq('status', 'active').is('deleted_at', null)
        .order('created_at', { ascending: false }).order('id').range(from, to));
    if (error) throw error;
    return listingItems(rows);
};

/** The wholesale catalogue, a thousand products at a time. */
async function* wholesale(source: 'google' | 'facebook' | 'openai', slug?: string): AsyncGenerator<string> {
    if (source !== 'openai') yield rssHead('DESCU Mayoreo');
    for await (const pieces of slug ? everything({ slug }) : everythingAtOnce()) yield source === 'openai' ? toJsonLines(wholesaleItems(pieces)) : rssItems(wholesaleItems(pieces), source);
    if (source !== 'openai') yield RSS_FOOT;
}

async function* selection(): AsyncGenerator<string> { for await (const pieces of someOf(CHATGPT_GROUPS, CHATGPT_EACH)) yield toJsonLines(wholesaleItems(pieces.filter(fitForChatGPT))); }

export default async function handler(req: any, res: any) {
    const part = /^(google|meta)-mayoreo-([a-z-]{2,40})\.xml$/.exec(String(req.query?.file ?? '')), slug = part && isSlug(part[2]) ? part[2] : undefined;
    const file = FILES.get(slug ? `${part![1]}-mayoreo.xml` : req.query?.file);
    if (!file) return res.status(404).send('Not found');
    try {
        // A list for machines; the pages are what search results should show.
        res.setHeader('X-Robots-Tag', 'noindex');
        if (file.goods === 'mayoreo') {
            // Every platform comes about once a day; the whole catalogue is not read again for each of them.
            res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400');
            if (file.gz) return await streamGzip(res, file.some ? selection() : wholesale(file.source));
            return await streamText(res, file.source === 'openai' ? 'application/x-ndjson; charset=utf-8' : 'application/xml; charset=utf-8', wholesale(file.source, slug));
        }
        await loadShippingPrices();
        const all = await secondHand(), items = file.source === 'google' ? all.filter(canBeSent) : all;
        res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400');
        return sendText(res, 'application/xml; charset=utf-8', toRss(items, { title: 'DESCU, segunda mano', source: file.source }));
    } catch (err) {
        console.error('[Feed]', err);
        // Without this a platform would take an empty answer for an empty shop.
        res.setHeader('Cache-Control', 'no-store');
        return res.status(500).send('Error generating feed');
    }
}
