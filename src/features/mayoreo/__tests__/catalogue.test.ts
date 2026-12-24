import { designName, inSizes, nameOf, optionLabels, sizeLabel } from '../catalogue';
import type { WholesaleProduct } from '../order';

const product = (title_es: string, title_zh = ''): WholesaleProduct => ({
    id: '1', code: 'M-0001', title_es, title_zh, description_es: '', category: 'regalos', shops: [], images: [], tiers: [{ min: 12, price: 9 }], step: 12, box_units: null, box_weight_kg: null, in_stock: true,
});
const bag = product('Bolsa de regalo chica · Unicornios · 18 × 23 × 10 cm', '小号礼品袋 · 独角兽 · 18 × 23 × 10 cm');

test('a card with several sizes says the design, a button the size, and measures stay on one line', () => {
    expect(designName(bag, 'es')).toBe('Unicornios');
    expect(designName(bag, 'zh')).toBe('独角兽');
    expect(sizeLabel(bag)).toBe('18\u00a0×\u00a023\u00a0×\u00a010\u00a0cm');
    expect(nameOf(bag, 'es')).toBe('Bolsa de regalo chica · Unicornios · 18\u00a0×\u00a023\u00a0×\u00a010\u00a0cm');
    const cable = product('Cable USB tipo C de 1 m');
    expect([designName(cable, 'zh'), sizeLabel(cable)]).toEqual(['Cable USB tipo C de 1 m', '1 m']);
    expect(sizeLabel(product('Peluche de oso'))).toBe('');
});
test('sizes and colours: what they have in common is the name, what differs is on the buttons', () => {
    const colours = [product('Vaso color azul marino 500 ml', '水杯 藏青色 500ml'), product('Vaso color rojo 500 ml', '水杯 红色 500ml')];
    expect(designName(colours[0], 'es', colours)).toBe('Vaso 500 ml');
    expect(optionLabels(colours, 'es')).toEqual(['azul marino', 'rojo']);
    expect(inSizes(colours)).toBe(false);
    const sizes = [product('Caja de regalo 10 × 20 cm'), product('Caja de regalo 10 × 30 cm')];
    expect([inSizes(sizes), ...optionLabels(sizes, 'es')]).toEqual([true, '10\u00a0×\u00a020\u00a0cm', '10\u00a0×\u00a030\u00a0cm']);
    // The same name twice: only the code tells them apart.
    expect(optionLabels([product('Caja'), { ...product('Caja'), code: 'M-0002' }], 'es')).toEqual(['M-0001', 'M-0002']);
});
