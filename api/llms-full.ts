import { createClient } from '@supabase/supabase-js';
import { normalizeCategory } from './_lib/domain/categories.js';
import { conditionOf } from './_lib/domain/condition.js';
import { WAITS } from './_lib/domain/deadlines.js';
import { GOOGLE_PLAY, SOCIAL } from './_lib/domain/social.js';
import { categoryById, groupById } from './_lib/domain/wholesaleGroups.js';
import { measuresOf } from './_lib/domain/wholesaleKinds.js';
import { WHOLESALE_SHIPPING } from './_lib/domain/wholesaleOrder.js';
import { byDesign, optionsOf } from './_lib/domain/wholesaleShelf.js';
import { typePath, typesIn } from './_lib/domain/wholesaleTypes.js';
import { sendText, streamText } from './_lib/lib/bigAnswer.js';
import { truncate } from './_lib/seo/html.js';
import { llmsText } from './_lib/seo/llms.js';
import { livePages } from './_lib/services/pageService.js';
import { BASE_URL, WHOLESALE_PATH, categoryLabel, shippingText, wholesaleCategoryPath, wholesalePath } from './_lib/seo/site.js';
import { IVA, SHIPS_IN_DAYS, pesos, slugTitle, unitOf } from './_lib/seo/wholesaleText.js';
import { loadShippingPrices } from './_lib/services/shippingPriceService.js';
import { allRows, directory, everything, type Held, type HeldCategory, type Piece } from './_lib/services/wholesaleCatalogue.js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

/**
 * The catalogue in plain text for assistants (ChatGPT, Claude, Perplexity…), made from the database at every reading:
 *
 *   /llms-full.txt                  second-hand listings, the wholesale categories and how buying works
 *   /llms-mayoreo.txt               wholesale: how it works and every category and group with its prices
 *   /llms-mayoreo-{category}.txt    every wholesale product of one category or group, a line each
 *
 *   /llms.txt                       the facts about DESCU with the numbers of today; leads to the others (_lib/seo/llms.ts)
 */
/** Listings in the full text; the rest are in the sitemap, with a page each. */
const MOST = 1500;

const today = () => new Date().toISOString().slice(0, 10);
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const about = `> DESCU sells these itself, new, in quantity, to small shops in Mexico. Prices are per piece in Mexican pesos (MXN) at the smallest order; bigger quantities can be cheaper, as the page of each product says.
> To order: choose at ${BASE_URL}${WHOLESALE_PATH}, send the list on WhatsApp (+52 55 4585 4886). Stock, designs, shipping and total are confirmed there before anybody pays. No account needed.
> Shipping is extra: ${pesos(WHOLESALE_SHIPPING.parcelMxn)} per parcel of up to ${WHOLESALE_SHIPPING.parcelKg} kg and ${WHOLESALE_SHIPPING.parcelCm.replace(/\u00a0/g, ' ')} cm, at least one parcel per warehouse; the customer pays the real cost.
> Orders leave within ${SHIPS_IN_DAYS} days of payment. Anything missing or lost on the way is sent again or refunded; damage is settled with the customer on WhatsApp. Invoices (factura) on request, plus ${IVA * 100}% IVA.`;

const line = (h: Held) => {
    const en = slugTitle(h.id, 'en'), zh = slugTitle(h.id, 'zh');
    return `${slugTitle(h.id, 'es')} (${en === zh ? en : `${en}, ${zh}`}): ${h.designs} styles${h.from === null ? '' : `, ${h.from === h.to ? pesos(h.from) : `${pesos(h.from)} to ${pesos(h.to!)}`} each, from ${h.least} pieces`} — ${BASE_URL}${wholesaleCategoryPath(h.id)} · full list: ${BASE_URL}/llms-mayoreo-${h.id}.txt`;
};
/** Every category and group with goods. */
const overview = (categories: HeldCategory[]): string => categories.map(c =>
    [`- ${line(c)}`, ...(c.groups.length > 1 || c.groups[0]?.id !== c.id ? c.groups : []).map(g => `  - ${line(g)}`)].join('\n')).join('\n');
const inAll = (categories: HeldCategory[]) => categories.reduce((n, c) => n + c.products, 0);

const wholesaleText = (categories: HeldCategory[]) => `# DESCU Mayoreo: wholesale catalogue
# Generated: ${today()} from the live catalogue: ${inAll(categories)} products

${about}

## Categories
${overview(categories) || 'Nothing on sale right now.'}

## What shops ask for by its name
A page each, in Spanish, with the goods, prices and smallest orders of today.
${categories.map(c => ({ c, types: typesIn(c.id) })).filter(x => x.types.length > 0).map(({ c, types }) => `- ${slugTitle(c.id, 'es')}: ${types.map(t => `[${t.name.es}](${BASE_URL}${typePath(t)})`).join(', ')}`).join('\n')}
`;

const productLine = (p: Piece) => `${pesos(p.tiers[0].price)}${p.pack && p.pack > 1 ? ` per ${unitOf(p, 'en').one}` : ''} from ${p.tiers[0].min}${p.tiers.slice(1).map(t => `, ${pesos(t.price)} from ${t.min}`).join('')}${p.in_stock ? '' : ' (out of stock)'} ${BASE_URL}${wholesalePath(p.code)}`;
/** Everything of a category or group, written while it is read. Null: there is no such category. */
const categoryList = async (slug: string): Promise<AsyncGenerator<string> | null> => {
    const group = groupById(slug), category = categoryById(group?.category ?? slug);
    if (!category) return null;
    const held = (await directory()).find(c => c.id === category.id)?.groups ?? [], only = group && group.id !== category.id ? held.filter(g => g.id === group.id) : held;
    return (async function* () {
        yield `# DESCU Mayoreo: ${slugTitle(slug, 'es')} (${slugTitle(slug, 'en')}, ${slugTitle(slug, 'zh')})
# Generated: ${today()} from the live catalogue: ${only.reduce((n, g) => n + g.products, 0)} products · page: ${BASE_URL}${wholesaleCategoryPath(slug)} · all categories: ${BASE_URL}/llms-mayoreo.txt

${about}
> Each line: price and from how many it counts, then the page of the product.
`;
        for (const g of only) {
            yield `\n## ${slugTitle(g.id, 'es')}\n`;
            for await (const some of everything({ slug: g.id })) yield byDesign(some).map(sizes => {
                const [p] = sizes;
                if (sizes.length === 1) return `- ${oneLine(p.title_es)}: ${productLine(p)}\n`;
                const options = optionsOf(sizes), whole = p.title_es.includes(' · ') ? p.title_es.split(' · ').slice(0, -1).join(' · ') : p.title_es;
                return `- ${oneLine(whole)}, ${sizes.length} options:\n${sizes.map((s, i) => `  - ${measuresOf(s.title_es) ?? options[i]}: ${productLine(s)}\n`).join('')}`;
            }).join('');
        }
    })();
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
        `- Delivery: ${p.delivery_type === 'meetup' ? 'in person only' : p.delivery_type === 'shipping' ? `shipped within Mexico, ${shippingText('en')}` : p.delivery_type === 'both' ? `in person, or shipped within Mexico for ${shippingText('en')}` : 'to agree with the seller'}`,
        `- URL: ${BASE_URL}/product/${p.id}`,
        ...(p.images?.[0] ? [`- Image: ${p.images[0]}`] : []),
        ...(p.description_es || p.description || p.description_en ? [`Description: ${truncate(oneLine(p.description_es || p.description || p.description_en), 300)}`] : []),
    ].join('\n');
};

const fullText = async () => {
    const [{ rows, total }, wholesale] = await Promise.all([listings(), directory().catch(() => [])]), goods = inAll(wholesale);
    return `# DESCU: complete catalogue
# Generated: ${today()} from the live catalogue
# Active: ${total} second-hand listings${total > rows.length ? ` (the ${rows.length} newest are below, all of them in ${BASE_URL}/sitemap.xml)` : ''}${goods > 0 ? `, ${goods} wholesale products (categories at the end)` : ''}
# Website: ${BASE_URL} · Site facts: ${BASE_URL}/llms.txt · How it works: ${BASE_URL}/como-funciona
# Prices are in Mexican pesos (MXN) unless stated.

> DESCU is a secondhand marketplace in Mexico. Listing is free; the AI writes and prices the listing from a photo.
> Payments: card via Stripe, held in escrow until the buyer confirms receipt, or cash at an in-person handoff.
> Fees apply to online (card) payments only: buyers pay a 5% service fee on top of the price and sellers pay 5% of the price + MX$5 per order, deducted from the payout. Cash sales carry no fee. Home shipping is ${shippingText('en')}, only for listings that offer it and only with online payment.
> Available in Spanish, English and Chinese.
${goods > 0 ? `> DESCU also sells new goods wholesale to small shops: ${BASE_URL}${WHOLESALE_PATH}, plain-text catalogue ${BASE_URL}/llms-mayoreo.txt.\n` : ''}
## Categories
Electronics, Vehicles, Real Estate, Home & Furniture, Clothing & Fashion, Sports, Books, Services, Other
Landing pages: ${BASE_URL}/buy/{electronics|vehicles|realestate|furniture|clothing|sports|books|services|other|all}/in/{mexico|ciudad-de-mexico|guadalajara|monterrey|...}

# Second-hand listings

${rows.map(listing).join('\n\n')}
${goods > 0 ? `\n# Wholesale (Mayoreo): new goods for small shops in Mexico\n${about}\n\n${overview(wholesale)}\n` : ''}
# How to buy on DESCU
1. Browse items at ${BASE_URL} (sorted by distance) or the landing pages above
2. Chat with the seller in the app; offers can be accepted, rejected or countered
3. Choose meetup or shipping (${shippingText('en')}) and pay by card (escrow) or cash at handoff; for a listing that is handed over in person only you can ask the seller to ship it
4. Confirm receipt: the money is released to the seller; disputes are handled by the DESCU team. Until it is sent you can cancel and get everything back; what is not sent within ${Math.round(WAITS.ship / 86_400_000)} days is refunded by itself

# Contact
- Website: ${BASE_URL}
- Facebook: ${SOCIAL.facebook}
- Instagram: ${SOCIAL.instagram}
- X/Twitter: ${SOCIAL.x}
- Threads: ${SOCIAL.threads}
- YouTube: ${SOCIAL.youtube}
- Google Play: ${GOOGLE_PLAY}
`;
};

/** /llms.txt never fails: without the database it says what does not change. */
const facts = async (): Promise<string> => {
    const [listings, wholesale, pages] = await Promise.all([
        supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey).from('products').select('id', { count: 'exact', head: true }).eq('status', 'active').is('deleted_at', null).then(r => (r.error ? null : r.count), () => null) : null,
        directory().catch(() => [] as HeldCategory[]),
        livePages().catch(() => []),
    ]);
    const from = wholesale.map(c => c.from).filter((n): n is number => n !== null);
    return llmsText({ day: today(), listings, pages, goods: inAll(wholesale), from: from.length > 0 ? Math.min(...from) : null, categories: wholesale.map(c => ({ name: `${slugTitle(c.id, 'es')} (${slugTitle(c.id, 'en')})`, products: c.products })) });
};

export default async function handler(req: any, res: any) {
    try {
        await loadShippingPrices();
        if (req.query?.de === 'llms') { res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400'); return sendText(res, 'text/plain; charset=utf-8', await facts()); }
        const asked = typeof req.query?.de === 'string' ? /^mayoreo(?:-([a-z0-9-]{1,60}))?$/.exec(req.query.de) : null;
        if (req.query?.de !== undefined && !asked) return res.status(404).send('Not found');
        res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400');
        if (asked?.[1]) {
            const list = await categoryList(asked[1]);
            if (!list) { res.setHeader('Cache-Control', 'no-store'); return res.status(404).send('Not found'); }
            return await streamText(res, 'text/plain; charset=utf-8', list);
        }
        return sendText(res, 'text/plain; charset=utf-8', asked ? wholesaleText(await directory()) : await fullText());
    } catch (err) {
        console.error('[llms]', err);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(500).send('Error generating product catalog');
    }
}
