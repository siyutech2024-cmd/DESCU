import { createClient } from '@supabase/supabase-js';
import { normalizeCategory } from './_lib/domain/categories.js';
import { conditionOf } from './_lib/domain/condition.js';
import { categoryById, groupById } from './_lib/domain/wholesaleGroups.js';
import { measuresOf } from './_lib/domain/wholesaleKinds.js';
import { WHOLESALE_SHIPPING, minimum, unitPrice, type WholesaleProduct } from './_lib/domain/wholesaleOrder.js';
import { bySizes, directory } from './_lib/domain/wholesaleShelf.js';
import { sendText } from './_lib/lib/bigAnswer.js';
import { truncate } from './_lib/seo/html.js';
import { BASE_URL, WHOLESALE_PATH, categoryLabel, wholesaleCategoryPath, wholesalePath } from './_lib/seo/site.js';
import { factsOf, pesos, slugTitle } from './_lib/seo/wholesaleText.js';
import { allRows, readAll } from './_lib/services/wholesaleCatalogue.js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

/**
 * The catalogue in plain text for assistants (ChatGPT, Claude, Perplexity…), made from the database at every reading:
 *
 *   /llms-full.txt                  second-hand listings, the wholesale categories and how buying works
 *   /llms-mayoreo.txt               wholesale: how it works and every category and group with its prices
 *   /llms-mayoreo-{category}.txt    every wholesale product of one category or group, a line each
 *
 * /llms.txt, a fixed file, holds the facts about DESCU and leads here.
 */
/** Listings in the full text; the rest are in the sitemap, with a page each. */
const MOST = 1500;

const today = () => new Date().toISOString().slice(0, 10);
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const about = `> DESCU sells these itself, new, in quantity, to small shops in Mexico. Prices are per piece in Mexican pesos (MXN) at the smallest order; bigger quantities can be cheaper, as the page of each product says.
> To order: choose at ${BASE_URL}${WHOLESALE_PATH}, send the list on WhatsApp (+52 55 4585 4886). Stock, designs, shipping and total are confirmed there before anybody pays. No account needed.
> Shipping is extra: ${pesos(WHOLESALE_SHIPPING.parcelMxn)} per parcel of up to ${WHOLESALE_SHIPPING.parcelKg} kg and ${WHOLESALE_SHIPPING.parcelCm.replace(/\u00a0/g, ' ')} cm, at least one parcel per warehouse; the customer pays the real cost.`;

const line = (slug: string, goods: WholesaleProduct[], designs: number) => {
    const f = factsOf(goods, designs), en = slugTitle(slug, 'en'), zh = slugTitle(slug, 'zh');
    return `${slugTitle(slug, 'es')} (${en === zh ? en : `${en}, ${zh}`}): ${designs} styles${f.from === null ? '' : `, ${f.from === f.to ? pesos(f.from) : `${pesos(f.from)} to ${pesos(f.to!)}`} each, from ${f.least} pieces`} — ${BASE_URL}${wholesaleCategoryPath(slug)} · full list: ${BASE_URL}/llms-mayoreo-${slug}.txt`;
};
/** Every category and group with goods. */
const overview = (products: WholesaleProduct[]): string => directory(products).map(c => {
    const own = products.filter(p => p.category === c.id), groups = c.groups.length > 1 || c.groups[0]?.id !== c.id ? c.groups : [];
    return [`- ${line(c.id, own, c.designs)}`, ...groups.map(g => `  - ${line(g.id, own.filter(p => p.group === g.id), g.designs)}`)].join('\n');
}).join('\n');

const wholesaleText = (products: WholesaleProduct[]) => `# DESCU Mayoreo: wholesale catalogue
# Generated: ${today()} from the live catalogue: ${products.length} products

${about}

## Categories
${overview(products) || 'Nothing on sale right now.'}
`;

const productLine = (p: WholesaleProduct) => `${pesos(unitPrice(p, minimum(p)))} from ${minimum(p)}${p.tiers.slice(1).map(t => `, ${pesos(t.price)} from ${t.min}`).join('')}${p.in_stock ? '' : ' (out of stock)'} ${BASE_URL}${wholesalePath(p.code)}`;
const categoryList = (slug: string, products: WholesaleProduct[]): string | null => {
    const group = groupById(slug), category = categoryById(group?.category ?? slug);
    if (!category) return null;
    const only = group && group.id !== category.id ? [group] : category.groups;
    const here = products.filter(p => only.some(g => g.id === p.group));
    return `# DESCU Mayoreo: ${slugTitle(slug, 'es')} (${slugTitle(slug, 'en')}, ${slugTitle(slug, 'zh')})
# Generated: ${today()} from the live catalogue: ${here.length} products · page: ${BASE_URL}${wholesaleCategoryPath(slug)} · all categories: ${BASE_URL}/llms-mayoreo.txt

${about}
> Each line: price per piece and from how many pieces it counts, then the page of the product.
${only.map(g => {
        const designs = bySizes(here.filter(p => p.group === g.id));
        return designs.length === 0 ? '' : `\n## ${slugTitle(g.id, 'es')}\n${designs.map(sizes => {
            const [p] = sizes;
            return sizes.length === 1 ? `- ${oneLine(p.title_es)}: ${productLine(p)}` : `- ${oneLine(p.title_es.split(' · ').slice(0, -1).join(' · '))}, in ${sizes.length} sizes:\n${sizes.map(s => `  - ${measuresOf(s.title_es) ?? oneLine(s.title_es)}: ${productLine(s)}`).join('\n')}`;
        }).join('\n')}\n`;
    }).join('')}`;
};

const listings = async (): Promise<{ rows: any[]; total: number }> => {
    if (!supabaseUrl || !supabaseKey) throw new Error('Supabase not configured');
    const supabase = createClient(supabaseUrl, supabaseKey);
    const { rows, error } = await allRows<any>((from, to) => supabase.from('products')
        .select('id, title, title_es, title_en, title_zh, description, description_es, description_en, price, currency, category, subcategory, condition, city, town, district, delivery_type, images, created_at')
        .eq('status', 'active').is('deleted_at', null).order('created_at', { ascending: false }).order('id').range(from, to));
    if (error) throw error;
    return { rows: rows.slice(0, MOST), total: rows.length };
};
const listing = (p: any) => {
    const place = [p.city, p.town, p.district].filter(Boolean).join(', ');
    return [
        `## ${oneLine(p.title_es || p.title_en || p.title || 'Untitled')}`,
        ...(p.title_en ? [`Title (EN): ${oneLine(p.title_en)}`] : []), ...(p.title_zh ? [`Title (ZH): ${oneLine(p.title_zh)}`] : []),
        `- Price: $${Number(p.price || 0).toLocaleString('en-US')} ${p.currency || 'MXN'}`,
        `- Category: ${categoryLabel(p.category, 'en')} (${normalizeCategory(p.category)})${p.subcategory ? ` > ${p.subcategory}` : ''}`,
        `- Condition: ${conditionOf(p) ?? 'the seller did not say'}`,
        `- Location: ${place ? `${place}, México` : 'México'}`,
        `- Listed: ${String(p.created_at).slice(0, 10)}`,
        `- Delivery: ${p.delivery_type === 'meetup' ? 'in person only' : p.delivery_type === 'shipping' ? 'shipped within Mexico, flat MX$50' : p.delivery_type === 'both' ? 'in person, or shipped within Mexico for a flat MX$50' : 'to agree with the seller'}`,
        `- URL: ${BASE_URL}/product/${p.id}`,
        ...(p.images?.[0] ? [`- Image: ${p.images[0]}`] : []),
        ...(p.description_es || p.description || p.description_en ? [`Description: ${truncate(oneLine(p.description_es || p.description || p.description_en), 300)}`] : []),
    ].join('\n');
};

const fullText = async () => {
    const [{ rows, total }, { products }] = await Promise.all([listings(), readAll().catch(() => ({ products: [] as WholesaleProduct[] }))]);
    return `# DESCU: complete catalogue
# Generated: ${today()} from the live catalogue
# Active: ${total} second-hand listings${total > rows.length ? ` (the ${rows.length} newest are below, all of them in ${BASE_URL}/sitemap.xml)` : ''}${products.length > 0 ? `, ${products.length} wholesale products (categories at the end)` : ''}
# Website: ${BASE_URL} · Site facts: ${BASE_URL}/llms.txt · How it works: ${BASE_URL}/como-funciona
# Prices are in Mexican pesos (MXN) unless stated.

> DESCU is a secondhand marketplace in Mexico. Listing is free; the AI writes and prices the listing from a photo.
> Payments: card via Stripe, held in escrow until the buyer confirms receipt, or cash at an in-person handoff.
> Fees apply to online (card) payments only: buyers pay a 5% service fee on top of the price and sellers pay 5% of the price + MX$5 per order, deducted from the payout. Cash sales carry no fee. Home shipping is a flat MX$50.
> Available in Spanish, English and Chinese.
${products.length > 0 ? `> DESCU also sells new goods wholesale to small shops: ${BASE_URL}${WHOLESALE_PATH}, plain-text catalogue ${BASE_URL}/llms-mayoreo.txt.\n` : ''}
## Categories
Electronics, Vehicles, Real Estate, Home & Furniture, Clothing & Fashion, Sports, Books, Services, Other
Landing pages: ${BASE_URL}/buy/{electronics|vehicles|realestate|furniture|clothing|sports|books|services|other|all}/in/{mexico|ciudad-de-mexico|guadalajara|monterrey|...}

# Second-hand listings

${rows.map(listing).join('\n\n')}
${products.length > 0 ? `\n# Wholesale (Mayoreo): new goods for small shops in Mexico\n${about}\n\n${overview(products)}\n` : ''}
# How to buy on DESCU
1. Browse items at ${BASE_URL} (sorted by distance) or the landing pages above
2. Chat with the seller in the app; offers can be accepted, rejected or countered
3. Choose meetup or shipping (flat MX$50) and pay by card (escrow) or cash at handoff
4. Confirm receipt: the money is released to the seller; disputes are handled by the DESCU team

# Contact
- Website: ${BASE_URL}
- Instagram: https://www.instagram.com/descumarketplace
- Facebook: https://www.facebook.com/profile.php?id=61572770731498
- X/Twitter: https://x.com/descumarketplace
- Google Play: https://play.google.com/store/apps/details?id=com.venya.marketplace
`;
};

export default async function handler(req: any, res: any) {
    try {
        const asked = typeof req.query?.de === 'string' ? /^mayoreo(?:-([a-z0-9-]{1,60}))?$/.exec(req.query.de) : null;
        const text = req.query?.de === undefined ? await fullText()
            : !asked ? null
                : asked[1] ? categoryList(asked[1], (await readAll()).products) : wholesaleText((await readAll()).products);
        if (!text) return res.status(404).send('Not found');
        res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400');
        return sendText(res, 'text/plain; charset=utf-8', text);
    } catch (err) {
        console.error('[llms]', err);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(500).send('Error generating product catalog');
    }
}
