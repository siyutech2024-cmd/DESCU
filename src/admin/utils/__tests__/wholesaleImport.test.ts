import { deflateRawSync } from 'node:zlib';
import { unzip } from '../unzip';
import { atPace, inParallel, joinFiles, readImport } from '../wholesaleImport';
import { WholesaleInputSchema } from '../../../../api/_lib/domain/wholesale';

const row = (id: string, form: object = {}) => ({ local_id: id, image_file: `图片/候选/${id}.jpg`, form: { title_es: `Bolsa ${id}`, tiers: [{ min: 12, price: 9 }], step: 12, category: 'papeleria', shops: ['regalos', 'x'], images: [], note_zh: `WH-11 | ${id} | 货号`, ...form } });

test('reads the prepared file into what the server accepts', () => {
    const { items, refused } = readImport(JSON.stringify({ products: [row('DS-1', { status: 'hidden', in_stock: false, box_units: 360 }), row('DS-2', { note_zh: '', images: ['https://x/a.jpg', 'javascript:1'] })] }));
    expect(refused).toEqual([]);
    expect(items.map(i => [i.ref, i.picture])).toEqual([['DS-1', 'DS-1.jpg'], ['DS-2', 'DS-2.jpg']]);
    expect(items[0].input).toMatchObject({ status: 'hidden', in_stock: false, box_units: 360, shops: ['regalos'], step: 12 });
    expect(items[1].input).toMatchObject({ status: 'active', in_stock: true, images: ['https://x/a.jpg'] });
    expect(items[1].input.note_zh).toContain('DS-2'); // or it could not be recognised next time
    for (const i of items) expect(WholesaleInputSchema.parse(i.input)).toMatchObject(i.input);
});
test('says which rows cannot be used and why', () => {
    const { items, refused } = readImport(JSON.stringify([row('A'), row('A'), row('B', { title_es: '' }), row('C', { tiers: [] }), row('D', { tiers: [{ min: 12, price: 9 }, { min: 24, price: 10 }] }), { form: {} }, 5]));
    expect(items.map(i => i.ref)).toEqual(['A']);
    expect(refused).toEqual([{ ref: 'A', why: '编号重复' }, { ref: 'B', why: '没有西语名称' }, { ref: 'C', why: '批发价不完整' }, { ref: 'D', why: '阶梯价不对' }, { ref: '第 6 条', why: '没有编号' }, { ref: '第 7 条', why: '格式不对' }]);
    for (const bad of ['{', '{}', '[]', '{"products":[]}']) expect(() => readImport(bad)).toThrow();
});
test('files each product under its group and warehouse', () => {
    const read = (form: object, raw: object = {}) => readImport(JSON.stringify([{ ...row('A', form), ...raw }])).items[0].input;
    expect(read({ title_es: 'Globo metálico', depot: 'WH-07' })).toMatchObject({ grp: 'globos', depot: '7', ref: 'A' });
    expect(read({ title_es: 'Sw071', supplier_category: '发饰' })).toMatchObject({ grp: 'para-el-cabello', depot: '11' }); // the warehouse is in the note
    expect(read({ title_es: 'Sw071', note_zh: '' })).toMatchObject({ grp: null, depot: null });
    expect(read({ title_es: 'Globo', grp: 'velas-de-pastel' })).toMatchObject({ grp: 'velas-de-pastel' });
});
test('leaves out what nobody may sell and hides what carries somebody else’s brand', () => {
    const { items, refused } = readImport(JSON.stringify([row('A', { title_es: 'Vapeador desechable' }), row('B', { title_es: 'Mochila de Stitch' }), row('C')]));
    expect(refused).toEqual([{ ref: 'A', why: expect.stringContaining('不能卖') }]);
    expect(items.map(i => [i.ref, i.input.status, !!i.doubt])).toEqual([['B', 'hidden', true], ['C', 'active', false]]);
});
test('several files make one, and a later one corrects an earlier one', () => {
    const file = (...rows: object[]) => readImport(JSON.stringify(rows));
    const both = joinFiles(joinFiles(null, file(row('A'), row('B', { title_es: '' }))), file(row('B'), row('A', { title_es: 'Bolsa nueva' })));
    expect(both.items.map(i => [i.ref, i.input.title_es])).toEqual([['A', 'Bolsa nueva'], ['B', 'Bolsa B']]);
    expect(both.refused).toEqual([]);
});
test('works on a few at a time and can be stopped', async () => {
    let busy = 0, most = 0;
    const seen: number[] = [];
    await inParallel([1, 2, 3, 4, 5, 6, 7], 3, async n => { busy++; most = Math.max(most, busy); await new Promise(r => setTimeout(r, 2)); seen.push(n); busy--; }, () => seen.length >= 4);
    expect(most).toBe(3);
    expect(seen.length).toBeLessThan(7);
});
test('opens a zip with stored and compressed files, and leaves out what is neither picture nor data', async () => {
    const files = [{ name: 'a/数据.json', data: Buffer.from('{"a":1}'), pack: true }, { name: 'fotos/x.jpg', data: Buffer.from([1, 2, 3]), pack: false }, { name: '__MACOSX/._x.jpg', data: Buffer.from([9]), pack: false }, { name: 'leeme.txt', data: Buffer.from('x'), pack: false }, { name: 'fotos/', data: Buffer.alloc(0), pack: false }];
    const parts: Buffer[] = [], index: Buffer[] = [];
    let at = 0;
    for (const f of files) {
        const name = Buffer.from(f.name), body = f.pack ? deflateRawSync(f.data) : f.data;
        const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(f.pack ? 8 : 0, 8); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(f.data.length, 22); head.writeUInt16LE(name.length, 26); head.writeUInt16LE(3, 28);
        const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(f.pack ? 8 : 0, 10); entry.writeUInt32LE(body.length, 20); entry.writeUInt32LE(f.data.length, 24); entry.writeUInt16LE(name.length, 28); entry.writeUInt32LE(at, 42);
        parts.push(head, name, Buffer.alloc(3), body); index.push(entry, name); at += 33 + name.length + body.length;
    }
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(at, 16);
    const out = await unzip(new Blob([Buffer.concat([...parts, ...index, end])]));
    expect(out.map(f => [f.name, f.type, f.size])).toEqual([['数据.json', 'application/json', 7], ['x.jpg', 'image/jpeg', 3]]);
    expect(await out[0].text()).toBe('{"a":1}');
    await expect(unzip(new Blob(['nada']))).rejects.toThrow('打不开');
});

describe('an import leaves room for customers', () => {
    /** Work that takes so long, and how much of it was going on at the same time. */
    const watch = (takes: (n: number) => number) => { const seen: number[] = []; let busy = 0; return { seen, most: () => Math.max(...seen), work: async (n: number) => { seen.push(++busy); await new Promise(r => setTimeout(r, takes(n))); busy--; } }; };
    const list = (n: number) => Array.from({ length: n }, (_, i) => i);
    test('quick: more and more at once, never more than allowed', async () => {
        const w = watch(() => 2);
        await atPace(list(60), 6, w.work, undefined, { quick: 1000, slow: 2000 });
        expect([w.seen.length, w.seen[0], w.most()]).toEqual([60, 1, 6]);
    });
    test('slow: one at a time in the end, and everything is done', async () => {
        const w = watch(() => 12);
        await atPace(list(14), 6, w.work, undefined, { quick: 1, slow: 5 });
        expect(w.seen).toHaveLength(14);
        expect(w.most()).toBe(3);
        expect(w.seen.slice(-6)).toEqual([1, 1, 1, 1, 1, 1]);
    });
    test('stops handing out work, ends with an empty list, and passes an error on', async () => {
        const w = watch(() => 2);
        await atPace(list(50), 4, w.work, () => w.seen.length >= 7, { quick: 1000, slow: 2000 });
        expect(w.seen).toHaveLength(7);
        await expect(atPace([], 4, w.work)).resolves.toBeUndefined();
        await expect(atPace([1], 4, async () => { throw new Error('no'); })).rejects.toThrow('no');
    });
});
