import { z } from 'zod';
import { BASE_URL, WHOLESALE_PATH } from '../seo/site.js';
import { failure, readOnlyTool, success, type ReadOnlyTool, type ToolResult } from '../domain/mcpTool.js';
import { fold, hasContact, isBarred } from '../domain/pluginGoods.js';
import { SHOP_TYPES, WHOLESALE_CATEGORIES } from '../domain/shops.js';
import { buildOrder, lineTotal, minimum, nextTier, orderTotal, orderable, stepOf, unitPrice, type WholesaleProduct } from '../domain/wholesaleOrder.js';
import { readCatalogue } from './wholesaleCatalogue.js';

/**
 * Wholesale (Mayoreo) for ChatGPT: search, compare and propose an order. Reads the public catalogue and
 * calculates; it cannot reserve, order, message anybody or take money, and it never returns the sales
 * phone, the internal note or the lowest price DESCU accepts.
 *
 * The tools are announced only when both hold: MCP_WHOLESALE=on, and enough products are in stock.
 * Switched off, they do not exist for the caller.
 */
export const MIN_PRODUCTS = 10;
const switchedOn = () => process.env.MCP_WHOLESALE === 'on';

const money = z.number().nonnegative();
const pieces = z.number().int().min(1).max(100_000);

const searchInput = z.strictObject({
    q: z.string().trim().min(2).max(80).optional().describe('Product words, best in Spanish ("cable usb c", "cuaderno"), or a product code such as M-0001. No personal data.'),
    category: z.enum(WHOLESALE_CATEGORIES).optional(),
    shop_type: z.enum(SHOP_TYPES).optional().describe('Kind of shop that will resell the goods'),
    quantity: pieces.optional().describe('Pieces wanted of each product. Prices are quoted for this quantity, raised to the minimum and step of the product. Without it, for the minimum order.'),
    max_unit_price: z.number().positive().max(1_000_000).optional().describe('Highest price per piece in MXN at that quantity'),
    limit: z.number().int().min(1).max(10).default(5),
});
const compareInput = z.strictObject({
    codes: z.array(z.string().trim().regex(/^[A-Za-z]{1,3}-\d{1,8}$/)).min(2).max(5).describe('Product codes from search_wholesale, such as ["M-0001", "M-0002"]'),
    quantity: pieces.optional().describe('Pieces wanted of each product; without it, the minimum order of each'),
});
const assortmentInput = z.strictObject({
    shop_type: z.enum(SHOP_TYPES).describe('Kind of shop: abarrotes = corner shop, papeleria = stationery, celulares = phone shop, belleza = beauty, regalos = gifts, ferreteria = hardware, ropa = clothes, mercado = market stall'),
    budget_mxn: z.number().min(100).max(10_000_000).describe('Most to spend on goods, in MXN, shipping not included'),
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
    category: z.string(),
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
const currency = z.literal('MXN');
const lineOutput = z.strictObject({ code: z.string(), title: z.string(), url: z.string(), quantity: z.number().int(), unit_price: money, line_total: money });

export const searchOutput = z.strictObject({ currency, requested_quantity: z.number().int().nullable(), total_matches: z.number().int(), results: z.array(productOutput) });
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
    smallest_order: lineOutput.nullable().describe('When the budget reaches no minimum: the order that needs least money'),
    order_url: z.string().describe('Page on descu.ai with this proposal, where the shop can change it and ask for the order'),
});

const LIMITS = 'Shipping is not included. Read-only: it cannot reserve, order, pay or contact anybody.';
const tools: ReadOnlyTool[] = [
    readOnlyTool({
        name: 'search_wholesale', title: 'Search DESCU wholesale',
        description: `Find goods that DESCU sells in quantity to small shops in Mexico, with price tiers in MXN, minimum order and quantity step. Use it for stocking a shop or reselling, not for one second-hand item. ${LIMITS}`,
        input: searchInput, output: searchOutput,
    }),
    readOnlyTool({
        name: 'compare_wholesale', title: 'Compare DESCU wholesale products',
        description: `Put 2 to 5 DESCU wholesale products side by side at the same quantity: price per piece, total, minimum, pack size. Needs product codes from search_wholesale. ${LIMITS}`,
        input: compareInput, output: compareOutput,
    }),
    readOnlyTool({
        name: 'suggest_assortment', title: 'Suggest a wholesale assortment',
        description: `Propose a mixed first order for one kind of shop within a budget in MXN: up to 8 in-stock products at quantities that can be ordered, with line totals, sum and what is left. A calculation, not advice about what will sell. ${LIMITS}`,
        input: assortmentInput, output: assortmentOutput,
    }),
];
const NAMES = new Set(tools.map(t => t.name));

const urlOf = (p: WholesaleProduct) => `${BASE_URL}${WHOLESALE_PATH}?producto=${encodeURIComponent(p.code)}`;
const quote = (p: WholesaleProduct, wanted?: number) => {
    const quantity = orderable(p, wanted ?? 0);
    const next = nextTier(p, quantity);
    return { quantity, unit_price: unitPrice(p, quantity), total: lineTotal(p, quantity), next_tier: next ? { min_quantity: next.min, unit_price: next.price } : null };
};
const show = (p: WholesaleProduct, wanted?: number): z.infer<typeof productOutput> => ({
    code: p.code,
    title: p.title_es,
    description: p.description_es && !hasContact(p.description_es) ? p.description_es : null,
    category: p.category,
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

const offered = async () => (await readCatalogue()).filter(p => p.tiers?.length > 0 && !hasContact(p.title_es) && !isBarred(`${p.title_es} ${p.description_es ?? ''}`));
const enough = (products: WholesaleProduct[]) => products.filter(p => p.in_stock).length >= MIN_PRODUCTS;

/** What tools/list adds: nothing while switched off or while there is too little to sell. */
export const listWholesaleTools = async (): Promise<ReadOnlyTool[]> => {
    if (!switchedOn()) return [];
    try {
        return enough(await offered()) ? tools : [];
    } catch (err) {
        console.error('[mcp] wholesale catalogue:', (err as Error).message);
        return [];
    }
};

/** "cuadernos" finds "cuaderno": Spanish plurals without their ending. */
const stem = (word: string) => (word.length > 4 ? word.replace(/es$|s$/, '') : word);
const rank = (p: WholesaleProduct, asked: string[]): number | null => {
    const title = ` ${fold(p.title_es)} `;
    const all = `${title} ${fold([p.title_zh, p.description_es, p.category, p.code].filter(Boolean).join(' '))}`;
    if (!asked.every(w => all.includes(w))) return null;
    return title.startsWith(` ${asked[0] ?? ''}`) ? 0 : asked.every(w => title.includes(w)) ? 1 : 2;
};

const suits = (p: WholesaleProduct, shop: string) => p.shops.length === 0 || p.shops.includes(shop);

const search = (products: WholesaleProduct[], a: z.infer<typeof searchInput>) => {
    const asked = a.q ? fold(a.q).split(/\s+/).map(stem) : [];
    const matches = products
        .filter(p => p.in_stock && (!a.category || p.category === a.category) && (!a.shop_type || suits(p, a.shop_type)))
        .map(p => ({ shown: show(p, a.quantity), place: rank(p, asked) }))
        .filter(m => m.place !== null && (a.max_unit_price === undefined || m.shown.quote.unit_price <= a.max_unit_price))
        .sort((x, y) => x.place! - y.place! || x.shown.quote.unit_price - y.shown.quote.unit_price);
    return { currency: 'MXN' as const, requested_quantity: a.quantity ?? null, total_matches: matches.length, results: matches.slice(0, a.limit).map(m => m.shown) };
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
    const chosen = products.filter(p => order[p.id]);
    const total = orderTotal(products, order);
    const stock = products.filter(p => p.in_stock);
    const suited = stock.filter(p => suits(p, shop));
    const first = [...(suited.length > 0 ? suited : stock)].sort((a, b) => lineTotal(a, minimum(a)) - lineTotal(b, minimum(b)))[0];
    return {
        currency: 'MXN' as const, shop_type: shop, matched_shop: suited.length > 0, budget,
        lines: chosen.map(p => line(p, order[p.id])), total, remaining: Math.round((budget - total) * 100) / 100,
        shipping_included: false as const,
        smallest_order: chosen.length === 0 && first ? line(first, minimum(first)) : null,
        order_url: `${BASE_URL}${WHOLESALE_PATH}?tienda=${shop}&monto=${budget}`,
    };
};

/** null = not a wholesale tool, or switched off: the caller hears "unknown tool". */
export const callWholesaleTool = async (name: string, args: unknown): Promise<ToolResult | null> => {
    if (!NAMES.has(name) || !switchedOn()) return null;
    if (name === 'search_wholesale') {
        const parsed = searchInput.safeParse(args);
        if (!parsed.success || (parsed.data.q && hasContact(parsed.data.q))) return failure('Use product words or a product code, and the listed filters.');
        return success(search(await offered(), parsed.data));
    }
    if (name === 'compare_wholesale') {
        const parsed = compareInput.safeParse(args);
        const codes = parsed.success ? [...new Set(parsed.data.codes.map(c => c.toUpperCase()))] : [];
        if (!parsed.success || codes.length < 2) return failure('Give 2 to 5 different product codes from search_wholesale, such as M-0001.');
        const result = compare(await offered(), codes, parsed.data.quantity);
        return result.products.length > 0 ? success(result) : failure('None of these codes is on sale now. Search again.');
    }
    const parsed = assortmentInput.safeParse(args);
    if (!parsed.success) return failure('Give one of the listed shop types and a budget between 100 and 10,000,000 MXN.');
    const products = await offered();
    if (!products.some(p => p.in_stock)) return failure('The wholesale catalog has nothing in stock right now.');
    return success(assortment(products, parsed.data.shop_type, parsed.data.budget_mxn));
};
