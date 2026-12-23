import { designName, nameOf, sizeLabel } from '../catalogue';
import type { WholesaleProduct } from '../order';

const product = (title_es: string, title_zh = ''): WholesaleProduct => ({
    id: '1', code: 'M-0001', title_es, title_zh, description_es: '', category: 'regalos', shops: [], images: [], tiers: [{ min: 12, price: 9 }], step: 12, box_units: null, box_weight_kg: null, in_stock: true,
});
const bag = product('Bolsa de regalo chica · Unicornios · 18 × 23 × 10 cm', '小号礼品袋 · 独角兽 · 18 × 23 × 10 cm');

test('a card with several sizes says the design, a button the size, and measures stay on one line', () => {
    expect(designName(bag, 'es')).toBe('Unicornios');
    expect(designName(bag, 'zh')).toBe('独角兽');
    expect(sizeLabel(bag, 'es')).toBe('18 × 23 × 10 cm');
    expect(nameOf(bag, 'es')).toBe('Bolsa de regalo chica · Unicornios · 18\u00a0×\u00a023\u00a0×\u00a010\u00a0cm');
    const cable = product('Cable USB tipo C de 1 m');
    expect([designName(cable, 'zh'), sizeLabel(cable, 'es')]).toEqual(['Cable USB tipo C de 1 m', 'Cable USB tipo C de 1 m']);
});
