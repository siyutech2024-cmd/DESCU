import type { WholesaleProduct } from '../../domain/wholesaleOrder';

/** Twelve invented products: tests, the local server and the JSON examples in docs/chatgpt use the same ones. */
const w = (n: number, title: string, category: string, shops: string[], tiers: [number, number][], step: number, box: number, kg: number, more: object = {}) => ({
    id: `bbbbbbbb-0000-4000-8000-${String(n).padStart(12, '0')}`, code: `M-${String(n).padStart(4, '0')}`,
    title_es: title, title_zh: '', description_es: 'Empaque individual, listo para colgar.', note_zh: 'proveedor interno', category, shops,
    images: [], tiers: tiers.map(([min, price]) => ({ min, price })), step, box_units: box, box_weight_kg: kg, floor_price: 5,
    in_stock: true, status: 'active', created_at: new Date(Date.UTC(2026, 11, 1) - n * 86_400_000).toISOString(), ...more,
});

export const wholesaleGoods = () => [
    w(1, 'Libreta pasta dura A5', 'papeleria', ['papeleria', 'regalos'], [[24, 18], [96, 15]], 12, 96, 21),
    w(2, 'Audífonos inalámbricos con estuche', 'celulares', ['celulares', 'papeleria'], [[10, 62], [50, 52]], 10, 100, 9),
    w(3, 'Cable USB tipo C de 1 m', 'celulares', ['celulares', 'papeleria', 'abarrotes'], [[20, 14], [100, 11]], 20, 200, 6),
    w(4, 'Cable USB tipo C de 2 m', 'celulares', ['celulares', 'papeleria'], [[20, 19], [100, 15.5]], 20, 150, 8),
    w(5, 'Termo de acero de 1 L', 'hogar', ['regalos', 'papeleria', 'ferreteria'], [[6, 95], [24, 82]], 6, 24, 14),
    w(6, 'Luces LED de estrellas', 'hogar', ['regalos', 'papeleria'], [[12, 38]], 12, 48, 7, { in_stock: false }),
    w(7, 'Estuche para lápices', 'papeleria', ['papeleria'], [[12, 24], [60, 20]], 12, 120, 10),
    w(8, 'Marcadores de colores, 12 piezas', 'papeleria', ['papeleria', 'regalos'], [[12, 29], [72, 25]], 12, 72, 9),
    w(9, 'Rompecabezas de 100 piezas', 'juguetes', ['regalos', 'papeleria'], [[12, 33]], 12, 48, 12),
    w(10, 'Juego de desarmadores', 'herramientas', ['ferreteria'], [[6, 58], [30, 49]], 6, 30, 13),
    w(11, 'Linterna recargable', 'herramientas', ['ferreteria', 'abarrotes'], [[10, 44], [50, 37]], 10, 50, 8),
    w(12, 'Bolsa de regalo mediana', 'otros', [], [[50, 6], [200, 4.5]], 50, 500, 11),
];
export type WholesaleRow = ReturnType<typeof wholesaleGoods>[number] & WholesaleProduct;
