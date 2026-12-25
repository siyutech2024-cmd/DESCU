import { PARTNER_MESSAGES, messagePath } from '../domain/partnerMessages';
import { isSlug } from '../domain/wholesaleShelf';
import { SHOP_TYPES } from '../domain/shops';
import { wholesalePartnersPage } from '../seo/wholesalePages';

test('every message opens a page there is, and says no more than the page', () => {
    expect(new Set(PARTNER_MESSAGES.map(m => m.id)).size).toBe(PARTNER_MESSAGES.length);
    for (const m of PARTNER_MESSAGES) {
        const at = new URL(m.path, 'https://descu.ai'), slug = /^\/mayoreo\/c\/([a-z-]+)$/.exec(at.pathname)?.[1];
        if (slug) expect(isSlug(slug)).toBe(true); else expect(at.pathname).toBe('/mayoreo');
        if (at.searchParams.has('tienda')) expect(SHOP_TYPES).toContain(at.searchParams.get('tienda'));
        // Short enough to be read, and without a price that may change.
        expect(m.text.length).toBeLessThan(260);
        expect(m.text).not.toMatch(/\$|\d+ (piezas|productos)|gratis/);
        for (const name of Object.values(m.to)) expect(name).not.toBe('');
    }
});
test('a written page is only used while it can be read', () => {
    const m = PARTNER_MESSAGES.find(x => x.id === 'empezar')!;
    expect(messagePath(m, [])).toBe(m.path);
    expect(messagePath(m, ['/guias/otra', '/guias/que-vender-con-2000-pesos'])).toBe('/guias/que-vender-con-2000-pesos');
});
test('search engines read what there is to send, and what comes of it in pesos', () => {
    const page = wholesalePartnersPage('es');
    expect(page).toContain('Qué mandar, según a quién');
    expect(page).toContain('https://descu.ai/mayoreo/c/papeleria');
    expect(page).toContain('$60 MXN de un pedido de $3,000 MXN');
});
