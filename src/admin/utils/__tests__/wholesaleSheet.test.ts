import { webcrypto } from 'node:crypto';
import { WholesaleInputSchema } from '../../../../api/_lib/domain/wholesale';
import { listedFolder } from '../folderSource';
import { isSheet, mixed, parseCsv, readSheet, storedName } from '../wholesaleSheet';

Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });

const HEAD = '仓库编号,供应商,货号,友购商品ID,中文名,西语名,分类,每u标价,最低包装数,每件卖价,装箱数,图片文件名,同款组号,上架前要先定,上架起订数,上架单价,上架每份几件,上架进价';
const line = (over: Record<string, string> = {}) => HEAD.split(',').map(c => ({ 仓库编号: 'WH-07', 供应商: 'Lao Wang', 货号: 'KK-77', 友购商品ID: '123', 中文名: '气球', 西语名: 'Globo rojo', 分类: '派对/气球', 每u标价: '8.8', 最低包装数: '12', 每件卖价: '10', 装箱数: '240', 图片文件名: 'WH-07/123.jpg', 同款组号: 'WH-07-T1', ...over })[c] ?? '').join(',');

test('a table as spreadsheets write it: commas, quotes and breaks inside quotes', () => {
    expect(parseCsv('\ufeffa,b\r\n"x, ""y""","1\n2"\r\n\r\nlast,')).toEqual([['a', 'b'], ['x, "y"', '1\n2'], ['last', '']]);
    expect([isSheet(HEAD), isSheet('仓库编号,数量'), isSheet('')]).toEqual([true, false, false]);
});
test('a line becomes a product the server accepts', () => {
    const { rows, refused } = readSheet(`\ufeff${HEAD}\n${line()}\n`);
    expect(refused).toEqual([]);
    expect(rows).toEqual([{ house: 'WH-07', picture: 'WH-07/123.jpg', product: expect.objectContaining({
        ref: 'WH-07-123', title_es: 'Globo rojo', title_zh: '气球', depot: '7', tiers: [{ min: 12, price: 10 }], step: 12, box_units: 240, pack: null, cost: 8.8, supplier: 'Lao Wang', supplier_sku: 'KK-77', family: 'WH-07-T1', filed: '派对/气球', doubt: '', status: 'active', in_stock: true,
    }) }]);
    expect(WholesaleInputSchema.parse(rows[0].product)).toMatchObject(rows[0].product);
});
test('columns made for the shop count before the supplier’s own; what they leave open the others say', () => {
    const { rows } = readSheet([HEAD, line({ 最低包装数: '2.5', 上架起订数: '1', 上架单价: '455', 上架进价: '400.4' }), line({ 友购商品ID: '124', 上架每份几件: '4' })].join('\n'));
    expect(rows.map(r => [r.product.tiers[0], r.product.cost, r.product.pack])).toEqual([[{ min: 1, price: 455 }, 400.4, null], [{ min: 12, price: 10 }, 8.8, 4]]);
});
test('the table may say the group itself', () => {
    const { rows } = readSheet([`${HEAD},上架小类`, `${line()},globos`, `${line({ 友购商品ID: '124' })},no-existe`, `${line({ 友购商品ID: '125' })},`].join('\n'));
    expect(rows.map(r => r.product.filed)).toEqual(['=globos 派对/气球', '派对/气球', '派对/气球']);
});
test('what has to be decided first comes in hidden, and unusable lines are named', () => {
    const { rows, refused } = readSheet([HEAD, line({ 上架前要先定: '打火机' }), line(), line({ 友购商品ID: '2', 西语名: '' }), line({ 友购商品ID: '3', 最低包装数: '2.5' }), line({ 友购商品ID: '4', 每件卖价: '0' }), line({ 友购商品ID: '' })].join('\n'));
    expect(rows.map(r => [r.product.ref, r.product.status, r.product.doubt])).toEqual([['WH-07-123', 'hidden', '打火机']]);
    expect(refused).toEqual([{ ref: 'WH-07-123', why: '编号重复' }, { ref: 'WH-07-2', why: '没有西语名称' }, { ref: 'WH-07-3', why: '起订数不是整数' }, { ref: 'WH-07-4', why: '没有卖价' }, { ref: '第 7 行', why: '没有编号' }]);
    expect(() => readSheet('仓库编号,数量\nWH-07,3')).toThrow('上架西语名');
});
test('a picture is a file next to the table or an address', () => {
    const without = HEAD.replace('图片文件名', '图片网址');
    expect(without).not.toBe(HEAD);
    expect([isSheet(without), isSheet(HEAD.replace('图片文件名', 'x'))]).toEqual([true, false]);
    expect(readSheet([without, line({ 图片文件名: 'https://x.mx/1.jpg' })].join('\n')).rows[0].product.images).toEqual(['https://x.mx/1.jpg']);
    expect(() => readSheet(HEAD.replace('图片文件名', 'x'))).toThrow('图片文件名');
});
test('all warehouses at the same pace', () => {
    const of = (house: string, n: number) => Array.from({ length: n }, (_, i) => ({ house, picture: '', product: { ref: `${house}-${i}` } as never }));
    const order = mixed([...of('A', 6), ...of('B', 3), ...of('C', 1)]).map(r => (r.product as { ref: string }).ref);
    expect(order).toEqual(['A-0', 'B-0', 'A-1', 'A-2', 'B-1', 'C-0', 'A-3', 'A-4', 'B-2', 'A-5']);
});
test('the same picture of the same product has the same name in the storage', async () => {
    const bytes = (...b: number[]) => new Uint8Array(b).buffer, size = { width: 800, height: 600 };
    const name = await storedName('WH-07-123', bytes(1, 2, 3), size);
    expect(name).toMatch(/^m-[0-9a-f]{20}_800x600\.jpg$/);
    expect(await storedName('WH-07-123', bytes(1, 2, 3), size)).toBe(name);
    for (const other of [storedName('WH-07-124', bytes(1, 2, 3), size), storedName('WH-07-123', bytes(1, 2, 4), size)]) expect(await other).not.toBe(name);
});
test('a folder the browser hands over as a list', async () => {
    const file = (path: string) => { const f = new File(['x'], path.split('/').pop()!); Object.defineProperty(f, 'webkitRelativePath', { value: path }); return f; };
    const folder = listedFolder([file('lista/10-可上传.csv'), file('lista/图片/WH-07/123.jpg'), file('lista/viejo/01.csv')]);
    expect(folder.name).toBe('lista');
    expect((await folder.tables()).map(t => t.name)).toEqual(['10-可上传.csv']);
    expect((await folder.file('图片/WH-07/123.jpg'))?.name).toBe('123.jpg');
    expect(await folder.file('图片/WH-07/124.jpg')).toBeNull();
});
