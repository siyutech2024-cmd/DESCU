import { ALL_CATEGORIES } from '../../../../api/_lib/domain/wholesaleGroups';
import { buildOrder, linesOf, listOf, type WholesaleProduct } from '../../../../api/_lib/domain/wholesaleOrder';
import { sourceName } from '../../../features/mayoreo/platforms';
import { CHANNELS, labelOf, productPosts, promoLink, shopPath, shopPosts, slugPath, slugPosts } from '../promo';

const product = (n: number, over: Partial<WholesaleProduct> = {}): WholesaleProduct => ({
    id: `${n}`, code: `M-000${n}`, title_es: `Bolsa de regalo chica · Motivo ${n} · 18 × 23 × 10 cm`, title_zh: '', description_es: '', category: 'regalos', group: 'bolsas-de-regalo', shops: ['regalos', 'papeleria'], images: [],
    tiers: [{ min: 12, price: 9 }, { min: 120, price: 7.5 }], step: 12, box_units: null, box_weight_kg: null, in_stock: true, ...over,
});
const whole = /undefined|null|NaN|\$\{|\n\n/;

test('the link says where the post was, in words an address can hold', () => {
    expect(labelOf(' Papelerías CDMX / Norte! ')).toBe('papelerias-cdmx-norte');
    expect(promoLink('/mayoreo/c/globos', 'grupo', 'Papelerías CDMX')).toBe('https://descu.ai/mayoreo/c/globos?utm_source=facebook&utm_medium=grupo&utm_campaign=papelerias-cdmx');
    expect(promoLink(shopPath('papeleria', 5000), 'whatsapp')).toBe('https://descu.ai/mayoreo?tienda=papeleria&monto=5000&utm_source=whatsapp&utm_medium=mensaje&utm_campaign=mayoreo');
});
test('posts carry today’s prices and the link, each worded differently', () => {
    const posts = productPosts(product(1), 'LINK');
    expect(new Set(posts).size).toBe(3);
    for (const p of posts) { expect(p).toContain('$9 MXN'); expect(p).toContain('$7.50 MXN'); expect(p).toContain('LINK'); expect(p).not.toMatch(whole); }
    for (const c of ALL_CATEGORIES) for (const p of slugPosts(c.id, { designs: 30, from: 9, to: 15, least: 12 }, `https://descu.ai${slugPath(c.id)}`)) { expect(p).toContain('$9 MXN'); expect(p).not.toMatch(whole); }
});
test('a post for a kind of shop lists what the page will propose', () => {
    const goods = Array.from({ length: 9 }, (_, i) => product(i + 1)), order = buildOrder(goods, 'papeleria', 1000), products = linesOf(goods, order), list = listOf(goods, order);
    const [first, ...others] = shopPosts('papeleria', 1000, products, list, 'LINK');
    expect(first).toMatch(/^¿Tienes papelería\? Con \$1,000 MXN te alcanza para 9 productos:\n• 12 × Bolsa de regalo chica, Motivo \d, 18 × 23 × 10 cm: \$108 MXN\n/);
    expect(first).toContain('… y 4 más');
    expect(others).toHaveLength(2);
    for (const p of [first, ...others]) { expect(p).toContain('$972 MXN'); expect(p).not.toMatch(whole); }
    expect(shopPosts('papeleria', 1000, [], '', 'LINK')).toEqual([]);
});
test('an order says in words where the customer came from', () => {
    for (const c of CHANNELS) expect(sourceName(`${c.source} / ${c.medium} / x`, 'es')).not.toContain(' / ');
    expect(sourceName('facebook / grupo / papelerias-cdmx', 'zh')).toBe('Facebook 小组 · papelerias-cdmx');
    expect(sourceName('google.com', 'es')).toBe('google.com');
    expect(sourceName('chatgpt.com', 'zh')).toBe('ChatGPT');
    expect(sourceName('chatgpt.com / catalogo / peluches', 'zh')).toBe('ChatGPT 商品 · peluches');
    expect(sourceName('chatgpt.com / anuncio', 'zh')).toBe('ChatGPT 广告');
});
