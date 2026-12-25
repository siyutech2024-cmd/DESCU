import { ALL_CATEGORIES, GROUP_IDS, OTHER, categoryById, classify, file, filedAs, groupById, groupOf } from '../domain/wholesaleGroups';
import { branded, forbidden, presentable } from '../domain/wholesaleChecks';

describe('categories and groups', () => {
    it('every address is used once: ids are never shared, except by what is in no category', () => {
        const ids = ALL_CATEGORIES.flatMap(c => [c.id, ...c.groups.map(g => g.id)]);
        expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([OTHER]);
        for (const id of ids) expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
        expect(GROUP_IDS).toHaveLength(new Set(GROUP_IDS).size);
        for (const id of GROUP_IDS) expect(categoryById(groupById(id)!.category)!.groups.map(g => g.id)).toContain(id);
    });
    it.each([
        ['Bolsa de regalo chica · Globos y autos · 18 × 23 × 10 cm', 'bolsas-de-regalo'], ['Globo metálico número 5', 'globos'], ['Libreta pasta dura A5', 'cuadernos'], ['Estuche para lápices', 'utiles'],
        ['Lápiz con borrador', 'plumas-y-colores'], ['Cable USB tipo C de 1 m', 'cables-y-cargadores'], ['Audífonos inalámbricos', 'audifonos-y-bocinas'], ['Peluche de oso 30 cm', 'peluches'], ['Rompecabezas de 100 piezas', 'didacticos'],
        ['Coleta de liga para el cabello', 'para-el-cabello'], ['Aretes de perla', 'aretes'], ['Esmalte de uñas', 'unas'], ['Termo de acero de 1 L', 'vasos-y-termos'], ['Correa para perro', 'correas-y-collares'], ['Pelota para gato', 'juguetes-para-mascotas'],
        ['Juego de desarmadores', 'herramientas'], ['Calcetines de algodón', 'calcetines'], ['Encendedor recargable', 'encendedores'], ['Galletas de avena', 'dulces-y-botanas'], ['Toalla de microfibra', 'toallas'],
        ['Mancuernas de 2 kg', 'ejercicio'], ['Mamila con popote 240 ml', 'bebes'], ['Piso de vinilo autoadhesivo', 'pisos-y-paneles'], ['Piercing de acero inoxidable', 'aretes'], ['Botella para viaje 50 ml', 'viaje'], ['Peluche Mamá osa', 'peluches'],
    ])('%s → %s', (name, group) => { expect(classify(name)).toBe(group); });
    it.each([['礼品袋', 'bolsas-de-regalo'], ['生日气球', 'globos'], ['毛绒玩具', 'peluches'], ['蓝牙耳机', 'audifonos-y-bocinas'], ['狗玩具球', 'juguetes-para-mascotas'], ['手机支架', 'soportes-y-fundas']])('%s → %s', (name, group) => { expect(classify(['', name])).toBe(group); });
    it('what the supplier filed it under counts only when the names say nothing', () => {
        expect(classify('Sw071')).toBeNull();
        expect(classify('Sw071', '发饰 › 抓夹')).toBe('para-el-cabello');
        expect(classify('Peluche de oso', '发饰')).toBe('peluches');
    });
    it('a list that says the group itself is believed, unless there is no such group', () => {
        const filed = file('globos', '气球 › 数字');
        expect([filed, filedAs(filed), filedAs('气球 › 数字')]).toEqual(['=globos 气球 › 数字', '气球 › 数字', '气球 › 数字']);
        expect(classify('Peluche de oso', filed)).toBe('globos');
        expect(classify('Sw071', file('pisos-y-paneles', ''))).toBe('pisos-y-paneles');
        expect(file('no-existe', '发饰 › 抓夹')).toBe('发饰 › 抓夹');
        expect(classify('Sw071', '=no-existe 发饰 › 抓夹')).toBe('para-el-cabello');
        expect(groupOf({ grp: 'velas-de-pastel', title_es: 'Peluche', filed }).id).toBe('velas-de-pastel');
        expect(groupOf({ title_es: 'Peluche', filed }).id).toBe('globos');
    });
    it('by hand, by name, by the old category, or among the rest', () => {
        expect(groupOf({ grp: 'velas-de-pastel', title_es: 'Peluche' }).id).toBe('velas-de-pastel');
        expect(groupOf({ grp: 'no-existe', title_es: 'Peluche' }).id).toBe('peluches');
        expect(groupOf({ title_es: 'Sw071', category: 'hogar' }).id).toBe('hogar-otros');
        expect(groupOf({ title_es: 'Sw071' }).id).toBe(OTHER);
    });
});

describe('what a supplier file may hold and a shop front may not', () => {
    it.each(['Vibrador recargable', 'Vapeador desechable', '电子烟', 'Cerveza artesanal', 'Navaja plegable', 'Fuegos artificiales', '感冒药'])('never: %s', name => { expect(forbidden(name)).not.toBeNull(); });
    it.each(['Vaso para cerveza', 'Encendedor tipo cigarro', 'Pistola de agua de juguete', 'Navaja para afeitar', 'Vela en forma de copa de vino', '红酒杯', 'Pastillero semanal', 'Guantes de box'])('fine: %s', name => { expect(forbidden(name)).toBeNull(); });
    it('others’ brands and characters are left for a person to decide', () => {
        for (const name of ['Mochila de Stitch', 'Peluche Pikachu', '史迪仔公仔', 'Tenis Nike', '仿牌包', 'Termo Stanley']) expect(branded(name)?.id).toBe('marca');
        for (const name of ['Funda para iPhone 15', 'Soporte para carro', 'Bolsa de regalo · Osito', '非仿牌']) expect(branded(name)).toBeNull();
        // Behind these the photo shows a brand: they may be on sale, but no text puts them in front.
        for (const title_zh of ['1:64 风火轮单只滑行合金车', '可开盖易拉罐惯性车', '豪車陶瓷杯']) { expect(presentable({ title_es: 'Carrito', title_zh })).toBe(false); expect(branded(title_zh)).toBeNull(); }
        expect(presentable({ title_es: 'Peluche de oso', title_zh: '小熊毛绒公仔' })).toBe(true);
    });
});
