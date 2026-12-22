import { emptyDraft, parseDraft, validPrice } from '../draft';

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
