import { categoryById, groupById } from '../domain/wholesaleGroups';
import { TYPES, WANTED_MOST, typeBySlug, typesIn, typesNear, typesOf } from '../domain/wholesaleTypes';
import { isGeneric } from '../seo/wholesaleSchema';
import { typeFacts, typeText } from '../seo/wholesaleText';
import { wholesaleGoods } from './helpers/wholesaleGoods';

describe('what shops ask for by its name', () => {
    it('has an address, a name in three languages and a place in the catalogue', () => {
        expect(new Set(TYPES.map(t => t.slug)).size).toBe(TYPES.length);
        expect(new Set(TYPES.map(t => t.name.es)).size).toBe(TYPES.length);
        for (const t of TYPES) {
            expect(t.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
            expect([t.slug, ['el', 'la', 'los', 'las'].includes(t.article), !!t.name.en, /\p{Script=Han}/u.test(t.name.zh)]).toEqual([t.slug, true, true, true]);
            expect([t.slug, !!(groupById(t.home) ?? categoryById(t.home)), t.where === '' || t.where === t.home, t.ask.length > 2]).toEqual([t.slug, true, true, true]);
        }
        expect(WANTED_MOST.length).toBe(24);
    });
    it('is found by the place it belongs to and beside others like it', () => {
        expect(typesIn('vasos-y-termos').map(t => t.slug)).toContain('termos');
        expect(typesIn('hogar').map(t => t.slug)).toEqual(expect.arrayContaining(['termos', 'sartenes', 'humidificadores']));
        // A group of which nothing is asked for by name shows what its category has.
        expect(typesIn('toallas').map(t => t.slug)).toContain('cobijas');
        expect(typesNear(typeBySlug('termos')!).slice(0, 2).map(t => t.home)).toEqual(['vasos-y-termos', 'vasos-y-termos']);
    });
    it('knows a product by its name, within its group', () => {
        const of = (title_es: string, group: string) => typesOf({ title_es, group }).map(t => t.slug);
        expect(of('Termo de acero inoxidable 500 ml', 'vasos-y-termos')).toEqual(['termos']);
        expect(of('Pinza mariposa 8 cm', 'para-el-cabello')).toEqual(['pinzas-para-el-cabello']);
        expect(of('Collar de acero inoxidable corazón', 'collares-y-pulseras')).toEqual(['collares-de-acero-inoxidable', 'collares']);
        expect(of('Lápiz para cejas', 'maquillaje')).toEqual(['lapices-para-cejas']);
        // Boots for dogs are no boots.
        expect(of('Botas para perro 4 pzas', 'camas-y-ropa-para-mascotas')).toEqual([]);
    });
    it('is said without a gap, whatever there is of it', () => {
        for (const t of TYPES) for (const lang of ['es', 'en', 'zh'] as const) for (const f of [{ designs: 0, from: null, to: null, least: null, usual: null, most: null }, { designs: 248, from: 38, to: 420, least: 6, usual: 12, most: 95 }, { designs: 1, from: 9, to: 9, least: 1, usual: null, most: 9 }]) {
            const text = typeText(t, f, lang);
            expect(`${text.title} ${text.desc} ${text.intro} ${text.faq.map(x => x.q + x.a).join(' ')}`).not.toMatch(/undefined|null|NaN|\$\{/);
            expect([t.slug, text.title.length <= 85]).toEqual([t.slug, true]);
        }
        expect(typeText(typeBySlug('termos')!, { designs: 248, from: 38, to: 420, least: 6, usual: 12, most: 95 }, 'es')).toMatchObject({
            title: 'Termos al mayoreo: 248 modelos desde $38 MXN | DESCU', heading: 'Termos al mayoreo',
            intro: expect.stringContaining('desde $38 MXN por pieza; la mayoría cuesta $95 MXN o menos y se vende desde 12 piezas. Si los buscas como botellas térmicas o vasos térmicos, están aquí mismo.'),
        });
    });
    it('counts the thing itself, not what only comes close', () => {
        const cards = wholesaleGoods().slice(0, 6).map(p => [p]), shelf = { cards, designs: 90, near: false, from: 1, to: 999, least: 1 };
        expect(typeFacts({ ...shelf, exact: 2 }).designs).toBe(2);
        expect(typeFacts({ ...shelf, exact: 2 }).to).toBeLessThan(999);
        expect(typeFacts({ ...shelf, exact: 90 })).toMatchObject({ designs: 90, from: 1, to: 999 });
        expect(typeFacts({ ...shelf, near: true })).toEqual({ designs: 0, from: null, to: null, least: null, usual: null, most: null });
    });
});

describe('the brand of a product', () => {
    const p = (title_es: string, group: string) => ({ title_es, title_zh: null, group, category: groupById(group)!.category });
    it('is the shop itself for everyday goods, and nothing where a maker counts', () => {
        expect(isGeneric(p('Taza de cerámica 350 ml', 'vasos-y-termos'))).toBe(true);
        expect(isGeneric(p('Bolsa de regalo flores', 'bolsas-de-regalo'))).toBe(true);
        for (const [name, group] of [['Labial mate', 'maquillaje'], ['Perfume 100 ml', 'perfumes'], ['Cable tipo C', 'cables-y-cargadores'], ['Galletas 200 g', 'dulces-y-botanas'], ['Mochila Stitch', 'mochilas'], ['Vaso Snoopy 600 ml', 'vasos-y-termos']]) expect([name, isGeneric(p(name, group))]).toEqual([name, false]);
    });
});
