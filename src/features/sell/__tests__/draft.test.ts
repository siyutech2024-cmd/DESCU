import { emptyDraft, parseDraft, splitSaid, validPrice } from '../draft';

const photo = 'data:image/jpeg;base64,AAAA';
test('a draft from the previous version still opens', () => {
    const d = parseDraft(JSON.stringify({ note: '', title: 'Bici', price: '900', description: 'x', category: 'Sports', delivery: 'both', condition: 'used', photos: [photo], place: null }))!;
    expect(d).toMatchObject({ title: 'Bici', price: '900', grade: 'good', photos: [photo], pace: 'fair' });
    expect(d.assistant).toEqual(emptyDraft.assistant);
});
test('anything that is not a draft is ignored', () => {
    expect(parseDraft('{')).toBeNull();
    expect(parseDraft(null)).toBeNull();
    expect(parseDraft(JSON.stringify({ photos: ['https://evil/x.jpg'] }))).toBeNull();
});
test('prices', () => {
    expect(['80', '99.50', '0', '-1', '1e5', ''].map(validPrice)).toEqual([true, true, false, false, false, false]);
});
test('the title inside the sentence of the assistant', () => {
    expect(splitSaid('Es un sillón de terciopelo.', 'Sillón de terciopelo')).toEqual(['Es un ', 'sillón de terciopelo']);
    expect(splitSaid('Son unos audífonos Sony WH-1000XM4', 'Audífonos Sony WH-1000XM4')).toEqual(['Son unos ', 'audífonos Sony WH-1000XM4']);
    expect(splitSaid("It's a pair of wireless earbuds", 'Wireless earbuds')).toEqual(['It’s a pair of ', 'wireless earbuds']);
    expect(splitSaid('这是一张丝绒单人沙发。', '丝绒单人沙发')).toEqual(['这是一张', '丝绒单人沙发']);
    // Corrected by the seller, missing, or something else altogether.
    expect(splitSaid('Es un sillón de terciopelo', 'Sillón de piel')).toBeNull();
    expect(splitSaid('', 'Sillón')).toBeNull();
    expect(splitSaid('Es un sillón', '')).toBeNull();
    expect(splitSaid('Compra ya este sillón', 'Sillón')).toBeNull();
    expect(splitSaid('Sillón', 'Sillón')).toBeNull();
});
