import type { Part } from '../../../../api/_lib/domain/pages';
import type { WholesaleProduct } from '../../../../api/_lib/domain/wholesaleOrder';
import { firstOrderPath, isWholesale, shopOf } from '../firstOrder';

const goods = { is: 'goods', goods: [], slug: 'peluches', q: null } satisfies Part;
const listings = { is: 'listings', listings: [], q: 'iphone 13' } satisfies Part;
const own = { is: 'stock', list: 'M-1.12_M-2.6', products: 2, total: 900, shipping: 300, pictures: [] } satisfies Part;
const text = (slug: string, category: string | null, parts: Part[] = []) => ({ kind: 'tema' as const, slug, category, parts, goods: [] as WholesaleProduct[] });

describe('the way on from a text about wholesale', () => {
    it('is there on every theme, and on guides that show wholesale goods', () => {
        expect(isWholesale({ kind: 'tema', parts: [], goods: [] })).toBe(true);
        expect(isWholesale({ kind: 'guia', parts: [null, goods], goods: [] })).toBe(true);
        expect(isWholesale({ kind: 'guia', parts: [own], goods: [] })).toBe(true);
        expect(isWholesale({ kind: 'guia', parts: [], goods: [{} as WholesaleProduct] })).toBe(true);
    });
    it('is not on texts about used things and what somebody looks for', () => {
        expect(isWholesale({ kind: 'guia', parts: [listings, null], goods: [] })).toBe(false);
        expect(isWholesale({ kind: 'busco', parts: [goods], goods: [] })).toBe(false);
    });
    it('knows the shop from the address, else from who sells the category', () => {
        expect(shopOf({ slug: 'proveedor-para-tienda-de-abarrotes', category: 'limpieza' })).toBe('abarrotes');
        expect(shopOf({ slug: 'proveedor-de-juguetes', category: 'juguetes' })).toBe('jugueteria');
        expect(shopOf({ slug: 'proveedor-de-maquillaje', category: 'maquillaje' })).toBe('belleza');
        expect(shopOf({ slug: 'productos-novedosos', category: null })).toBeUndefined();
        expect(shopOf({ slug: 'productos-novedosos', category: 'otros' })).toBeUndefined();
    });
    it('opens the order the text puts together, one for that shop, or the catalogue', () => {
        expect(firstOrderPath(text('proveedor-de-juguetes', 'juguetes', [goods, own]), 5000)).toBe('/mayoreo?lista=M-1.12_M-2.6');
        expect(firstOrderPath(text('proveedor-de-papeleria', 'papeleria', [{ ...own, shop: 'papeleria', budget: 2000 }]), 5000)).toBe('/mayoreo?tienda=papeleria&monto=2000');
        expect(firstOrderPath(text('proveedor-de-papeleria', 'papeleria', [goods]), 5000)).toBe('/mayoreo?tienda=papeleria&monto=5000');
        expect(firstOrderPath(text('productos-novedosos', null), 5000)).toBe('/mayoreo');
    });
});
