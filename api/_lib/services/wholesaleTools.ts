import { z } from 'zod';
import { BASE_URL, WHOLESALE_PATH, wholesalePath } from '../seo/site.js';
import { failure, readOnlyTool, success, type ReadOnlyTool, type ToolResult } from '../domain/mcpTool.js';
import { hasContact, isBarred } from '../domain/pluginGoods.js';
import { SHOP_TYPES } from '../domain/shops.js';
import { categoryById, groupById } from '../domain/wholesaleGroups.js';
import { measuresOf } from '../domain/wholesaleKinds.js';
import {
    MAX_ITEMS, MAX_LINES, WHOLESALE_SHIPPING, buildOrder, leastParcels, leastShipping, lineTotal, linesOf, listOf, minimum, nextTier, orderFromList, orderTotal, orderable, stepOf, unitPrice, type Order, type WholesaleProduct,
} from '../domain/wholesaleOrder.js';
import { CARDS, directory, isSlug, shelf } from '../domain/wholesaleShelf.js';
import { readCatalogue } from './wholesaleCatalogue.js';

/**
 * Wholesale (Mayoreo) for ChatGPT: search, compare, propose an order and turn a choice into a list. The whole
 * catalogue is within reach: by words, by category and group, page after page. Reads the public catalogue and calculates; it cannot reserve, order, message anybody or take money, and it
 * never returns the sales phone, the internal note or the lowest price DESCU accepts.
 *
 * A list is a link to descu.ai/mayoreo that holds the products and quantities itself, so nothing is stored.
 * There the shop checks it, changes it and asks for the order.
 *
 * The tools are announced as soon as the catalogue has something in it, and not before. MCP_WHOLESALE=off
 * takes them away without touching the catalogue or the web page.
 */
const switchedOff = () => process.env.MCP_WHOLESALE === 'off';
const money = z.number().nonnegative();
const pieces = z.number().int().min(1).max(100_000);
const code = z.string().trim().regex(/^[A-Za-z]{1,3}-\d{1,8}$/);

const searchInput = z.strictObject({
    q: z.string().trim().min(2).max(80).optional().describe('Product words, best in Spanish ("bolsa regalo flores", "cuaderno"), or a product code such as M-0001. No personal data.'),
    category: z.string().trim().regex(/^[a-z0-9-]{2,60}$/).optional().describe('Id of a category or of a group in it, taken from `narrow` of an earlier result, such as "regalos" or "bolsas-de-regalo"'),
    shop_type: z.enum(SHOP_TYPES).optional().describe('Kind of shop that will resell the goods'),
    quantity: pieces.optional().describe('Pieces wanted of each product. Prices are quoted for this quantity, raised to the minimum and step of the product. Without it, for the minimum order.'),
    max_unit_price: z.number().positive().max(1_000_000).optional().describe('Highest price per piece in MXN at that quantity'),
    sort: z.enum(['best_match', 'cheapest']).default('best_match'),
    page: z.number().int().min(1).max(1000).default(1).describe('Next pages show more of the same search'),
    limit: z.number().int().min(1).max(10).default(5),
});
const compareInput = z.strictObject({
    codes: z.array(code).min(2).max(5).describe('Product codes from search_wholesale, such as ["M-0001", "M-0002"]'),
    quantity: pieces.optional().describe('Pieces wanted of each product; without it, the minimum order of each'),
});
const assortmentInput = z.strictObject({
    shop_type: z.enum(SHOP_TYPES).describe('Kind of shop: abarrotes = corner shop, papeleria = stationery, regalos = gifts, fiestas = party goods, jugueteria = toys, belleza = beauty, ropa = clothes, hogar = home goods, celulares = phone shop, mascotas = pets, ferreteria = hardware, mercado = market stall'),
    budget_mxn: z.number().min(100).max(10_000_000).describe('Most to spend on goods, in MXN, shipping not included'),
});
const listInput = z.strictObject({
    items: z.array(z.strictObject({ code, quantity: pieces })).min(1).max(MAX_ITEMS).describe('The complete list as it should be now, not only what changed'),
    shop_type: z.enum(SHOP_TYPES).optional().describe('Kind of shop, when known'),
});

const tier = z.strictObject({ min_quantity: z.number().int(), unit_price: money });
const quoteOutput = z.strictObject({
    quantity: z.number().int().describe('Quantity that can be ordered'),
    unit_price: money,
    total: money,
    next_tier: tier.nullable().describe('The next cheaper price per piece and the quantity it needs'),
});
const productOutput = z.strictObject({
    code: z.string(),
    title: z.string(),
    description: z.string().nullable(),
    category: z.string().describe('Id of its group, to search for more like it'),
    category_name: z.string(),
    shop_types: z.array(z.string()).describe('Shops it suits; empty means any'),
    url: z.string(),
    in_stock: z.boolean(),
    min_quantity: z.number().int(),
    quantity_step: z.number().int(),
    price_tiers: z.array(tier),
    box_units: z.number().int().nullable(),
    box_weight_kg: z.number().nullable(),
    quote: quoteOutput,
});
const sizeOutput = z.strictObject({ code: z.string(), size: z.string(), min_quantity: z.number().int(), unit_price: money.describe('At its minimum order') });
const narrowOutput = z.strictObject({ id: z.string(), name: z.string(), styles: z.number().int() });
const currency = z.literal('MXN');
const lineOutput = z.strictObject({ code: z.string(), title: z.string(), url: z.string(), quantity: z.number().int(), unit_price: money, line_total: money });

export const searchOutput = z.strictObject({
    currency, requested_quantity: z.number().int().nullable(),
    total_matches: z.number().int().describe('Styles that match; the same design in several sizes is one style'),
    exact: z.boolean().describe('false: nothing has all the words, these have most of them'),
    page: z.number().int(), pages: z.number().int(),
    results: z.array(productOutput.extend({ other_sizes: z.array(sizeOutput).describe('The same design in other sizes') })),
    narrow: z.array(narrowOutput).describe('Categories, or the groups of the chosen category, that hold matches: pass an id as `category` to see only that part'),
});
export const compareOutput = z.strictObject({
    currency,
    requested_quantity: z.number().int().nullable(),
    products: z.array(productOutput),
    lowest_unit_price: z.string().nullable().describe('Code of the product that is cheapest per piece'),
    lowest_total: z.string().nullable().describe('Code of the product that needs least money'),
    not_found: z.array(z.string()),
});
export const assortmentOutput = z.strictObject({
    currency,
    shop_type: z.string(),
    matched_shop: z.boolean().describe('false: nothing in stock is marked for this shop, so the proposal uses the whole catalog'),
    budget: money,
    lines: z.array(lineOutput),
    total: money,
    remaining: money,
    shipping_included: z.literal(false),
    shipping_from: money.describe(`Least shipping for this list: ${WHOLESALE_SHIPPING.parcelMxn} MXN per parcel, at least one parcel per warehouse. The customer pays the real cost, confirmed before payment`),
    parcels_at_least: z.number().int(),
    smallest_order: lineOutput.nullable().describe('When the budget reaches no minimum: the order that needs least money'),
    list_url: z.string().nullable().describe('Opens exactly these products and quantities on descu.ai, where the shop can change them and ask for the order'),
});
export const listOutput = z.strictObject({
    currency,
    lines: z.array(lineOutput),
    total: money,
    raised: z.array(z.strictObject({ code: z.string(), asked: z.number().int(), quantity: z.number().int() })).describe('Quantities raised to the minimum or step of the product'),
    not_available: z.array(z.string()).describe('Codes that are unknown or out of stock and were left out'),
    shipping_included: z.literal(false),
    shipping_from: money.describe(`Least shipping for this list: ${WHOLESALE_SHIPPING.parcelMxn} MXN per parcel, at least one parcel per warehouse. The customer pays the real cost, confirmed before payment`),
    parcels_at_least: z.number().int(),
    list_url: z.string().describe('Opens exactly this list on descu.ai, where the shop can change it and ask for the order'),
});

const LIMITS = `Shipping is extra: ${WHOLESALE_SHIPPING.parcelMxn} MXN per parcel of up to ${WHOLESALE_SHIPPING.parcelKg} kg and ${WHOLESALE_SHIPPING.parcelCm} cm, at least one parcel per warehouse; stock, designs and total are confirmed on WhatsApp before the shop pays. Read-only: it cannot reserve, order, pay or contact anybody.`;
const tools: ReadOnlyTool[] = [
    readOnlyTool({
        name: 'search_wholesale', title: 'Search DESCU wholesale',
        description: `Find goods that DESCU sells in quantity to small shops in Mexico, with price tiers in MXN, minimum order and quantity step. Covers the whole wholesale catalog: search by words, look around by category, page through everything. Use it for stocking a shop or reselling, not for one second-hand item. ${LIMITS}`,
        input: searchInput, output: searchOutput,
    }),
    readOnlyTool({
        name: 'compare_wholesale', title: 'Compare DESCU wholesale products',
        description: `Put 2 to 5 DESCU wholesale products side by side at the same quantity: price per piece, total, minimum, pack size. Needs product codes from search_wholesale. ${LIMITS}`,
        input: compareInput, output: compareOutput,
    }),
    readOnlyTool({
        name: 'suggest_assortment', title: 'Suggest a wholesale assortment',
        description: `Propose a mixed first order for one kind of shop within a budget in MXN: up to ${MAX_LINES} in-stock products at quantities that can be ordered, with line totals, sum, what is left and a link that opens this list on descu.ai. A calculation, not advice about what will sell. ${LIMITS}`,
        input: assortmentInput, output: assortmentOutput,
    }),
    readOnlyTool({
        name: 'price_wholesale_list', title: 'Price a wholesale list',
        description: `Price the DESCU wholesale products the shop has chosen and return a link that opens exactly this list on descu.ai. Use it whenever the shop picks, adds, removes or changes products, always with the complete list. Needs product codes. Nothing is stored. ${LIMITS}`,
        input: listInput, output: listOutput,
    }),
];
const NAMES = new Set(tools.map(t => t.name));

/** "Gift bags and wrapping > Gift bags" */
const nameOf = (slug: string): string => {
    const group = groupById(slug), category = categoryById(group?.category ?? slug);
    return [category?.name.en, group && group.id !== category?.id ? group.name.en : null].filter(Boolean).join(' > ');
};
const urlOf = (p: WholesaleProduct) => `${BASE_URL}${wholesalePath(p.code)}`;
const quote = (p: WholesaleProduct, wanted?: number) => {
    const quantity = orderable(p, wanted ?? 0);
    const next = nextTier(p, quantity);
    return { quantity, unit_price: unitPrice(p, quantity), total: lineTotal(p, quantity), next_tier: next ? { min_quantity: next.min, unit_price: next.price } : null };
};
const show = (p: WholesaleProduct, wanted?: number): z.infer<typeof productOutput> => ({
    code: p.code,
    title: p.title_es,
    description: p.description_es && !hasContact(p.description_es) ? p.description_es : null,
    category: p.group ?? p.category,
    category_name: nameOf(p.group ?? p.category),
    shop_types: p.shops,
    url: urlOf(p),
    in_stock: p.in_stock,
    min_quantity: minimum(p),
    quantity_step: stepOf(p),
    price_tiers: p.tiers.map(t => ({ min_quantity: t.min, unit_price: t.price })),
    box_units: p.box_units,
    box_weight_kg: p.box_weight_kg,
    quote: quote(p, wanted),
});
const line = (p: WholesaleProduct, quantity: number): z.infer<typeof lineOutput> =>
    ({ code: p.code, title: p.title_es, url: urlOf(p), quantity, unit_price: unitPrice(p, quantity), line_total: lineTotal(p, quantity) });

/** The page with these products and quantities; the shop is only there to word the request. */
const listUrl = (products: WholesaleProduct[], order: Order, shop?: string) =>
    `${BASE_URL}${WHOLESALE_PATH}?${shop ? `tienda=${shop}&` : ''}lista=${listOf(products, order)}`;

const seen = new WeakMap<WholesaleProduct, boolean>();
/** What OpenAI lets a plugin show. Worked out once for each product. */
const allowed = (p: WholesaleProduct): boolean => {
    let ok = seen.get(p);
    if (ok === undefined) seen.set(p, ok = p.tiers?.length > 0 && !hasContact(p.title_es) && !isBarred(`${p.title_es} ${p.description_es ?? ''}`));
    return ok;
};
const offered = async () => (await readCatalogue()).filter(allowed);

/** What tools/list adds: nothing while there is nothing on sale. A product that runs out does not take them away. */
export const listWholesaleTools = async (): Promise<ReadOnlyTool[]> => {
    if (switchedOff()) return [];
    try {
        return (await offered()).length > 0 ? tools : [];
    } catch (err) {
        console.error('[mcp] wholesale catalogue:', (err as Error).message);
        return [];
    }
};

const suits = (p: WholesaleProduct, shop: string) => p.shops.length === 0 || p.shops.includes(shop);

const search = (products: WholesaleProduct[], a: z.infer<typeof searchInput>): z.infer<typeof searchOutput> => {
    const possible = products.filter(p => p.in_stock && (!a.shop_type || suits(p, a.shop_type)) && (a.max_unit_price === undefined || unitPrice(p, orderable(p, a.quantity ?? 0)) <= a.max_unit_price));
    // The same search as on the page, cut into the pages asked for here.
    const ask = { slug: a.category, q: a.q, cheap: a.sort === 'cheapest' }, from = (a.page - 1) * a.limit;
    const first = shelf(possible, ask), cards: WholesaleProduct[][] = [];
    for (let page = Math.floor(from / CARDS) + 1; page <= Math.min(first.pages, Math.floor((from + a.limit - 1) / CARDS) + 1); page++) cards.push(...(page === 1 ? first : shelf(possible, { ...ask, page })).cards);
    const start = from - Math.floor(from / CARDS) * CARDS;
    // A catalogue with one category starts inside it.
    const ways = (first.category ? first.groups : first.categories) ?? [];
    return {
        currency: 'MXN', requested_quantity: a.quantity ?? null, total_matches: first.designs, exact: !first.near, page: a.page, pages: Math.ceil(first.designs / a.limit),
        results: cards.slice(start, start + a.limit).map(([p, ...others]) => ({
            ...show(p, a.quantity),
            other_sizes: others.map(o => ({ code: o.code, size: measuresOf(o.title_es) ?? o.title_es, min_quantity: minimum(o), unit_price: unitPrice(o, minimum(o)) })),
        })),
        narrow: ways.length > 1 ? ways.map(w => ({ id: w.id, name: nameOf(w.id), styles: w.designs })) : [],
    };
};

const compare = (products: WholesaleProduct[], codes: string[], quantity?: number) => {
    const found = codes.map(code => products.find(p => p.code.toUpperCase() === code)).filter((p): p is WholesaleProduct => !!p);
    const shown = found.map(p => show(p, quantity));
    const least = (of: (p: typeof shown[number]) => number) => (shown.length > 1 ? [...shown].sort((a, b) => of(a) - of(b))[0].code : null);
    return {
        currency: 'MXN' as const, requested_quantity: quantity ?? null, products: shown,
        lowest_unit_price: least(p => p.quote.unit_price), lowest_total: least(p => p.quote.total),
        not_found: codes.filter(code => !found.some(p => p.code.toUpperCase() === code)),
    };
};

const assortment = (products: WholesaleProduct[], shop: string, budget: number) => {
    const order = buildOrder(products, shop, budget);
    const chosen = linesOf(products, order);
    const total = orderTotal(products, order);
    const stock = products.filter(p => p.in_stock);
    const suited = stock.filter(p => suits(p, shop));
    const first = [...(suited.length > 0 ? suited : stock)].sort((a, b) => lineTotal(a, minimum(a)) - lineTotal(b, minimum(b)))[0];
    return {
        currency: 'MXN' as const, shop_type: shop, matched_shop: suited.length > 0, budget,
        lines: chosen.map(p => line(p, order[p.id])), total, remaining: Math.round((budget - total) * 100) / 100,
        shipping_included: false as const, shipping_from: leastShipping(products, order), parcels_at_least: leastParcels(products, order),
        smallest_order: chosen.length === 0 && first ? line(first, minimum(first)) : null,
        list_url: chosen.length > 0 ? listUrl(products, order, shop) : null,
    };
};

const price = (products: WholesaleProduct[], asked: Map<string, number>, shop?: string) => {
    const { order, missing } = orderFromList(products, [...asked].map(([c, n]) => ({ code: c, pieces: n })));
    const chosen = linesOf(products, order);
    return {
        currency: 'MXN' as const,
        lines: chosen.map(p => line(p, order[p.id])), total: orderTotal(products, order),
        raised: chosen.map(p => ({ code: p.code, asked: asked.get(p.code.toUpperCase())!, quantity: order[p.id] })).filter(r => r.quantity !== r.asked),
        not_available: missing,
        shipping_included: false as const, shipping_from: leastShipping(products, order), parcels_at_least: leastParcels(products, order),
        list_url: listUrl(products, order, shop),
    };
};

/** null = not a wholesale tool, or switched off: the caller hears "unknown tool". */
export const callWholesaleTool = async (name: string, args: unknown): Promise<ToolResult | null> => {
    if (!NAMES.has(name) || switchedOff()) return null;
    if (name === 'search_wholesale') {
        const parsed = searchInput.safeParse(args);
        if (!parsed.success || (parsed.data.q && hasContact(parsed.data.q))) return failure('Use product words or a product code, and the listed filters.');
        const products = await offered();
        if (parsed.data.category && !isSlug(parsed.data.category)) return failure(`There is no such category. Categories with goods: ${directory(products).map(c => `${c.id} (${nameOf(c.id)})`).join(', ')}.`);
        return success(search(products, parsed.data));
    }
    if (name === 'compare_wholesale') {
        const parsed = compareInput.safeParse(args);
        const codes = parsed.success ? [...new Set(parsed.data.codes.map(c => c.toUpperCase()))] : [];
        if (!parsed.success || codes.length < 2) return failure('Give 2 to 5 different product codes from search_wholesale, such as M-0001.');
        const result = compare(await offered(), codes, parsed.data.quantity);
        return result.products.length > 0 ? success(result) : failure('None of these codes is on sale now. Search again.');
    }
    if (name === 'price_wholesale_list') {
        const parsed = listInput.safeParse(args);
        if (!parsed.success) return failure(`Give 1 to ${MAX_ITEMS} items, each with a product code such as M-0001 and a quantity.`);
        // The same product twice is one line with both quantities.
        const asked = new Map<string, number>();
        for (const i of parsed.data.items) asked.set(i.code.toUpperCase(), Math.min(100_000, (asked.get(i.code.toUpperCase()) ?? 0) + i.quantity));
        const result = price(await offered(), asked, parsed.data.shop_type);
        return result.lines.length > 0 ? success(result) : failure('None of these products can be ordered now. Search again.');
    }
    const parsed = assortmentInput.safeParse(args);
    if (!parsed.success) return failure('Give one of the listed shop types and a budget between 100 and 10,000,000 MXN.');
    const products = await offered();
    if (!products.some(p => p.in_stock)) return failure('The wholesale catalog has nothing in stock right now.');
    return success(assortment(products, parsed.data.shop_type, parsed.data.budget_mxn));
};
