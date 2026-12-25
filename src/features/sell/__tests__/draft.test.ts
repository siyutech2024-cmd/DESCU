import { byHand, emptyDraft, forOtherThing, isMine, isOtherThing, parseDraft, photosKey, readFromThese, readingKey, renamed, sameThing, splitSaid, validPrice, withoutPhoto, wroteAboutThese, type Draft } from '../draft';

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

const pad = 'data:image/jpeg;base64,' + 'P'.repeat(60), quilt = 'data:image/jpeg;base64,' + 'Q'.repeat(80);
/** A listing the assistant wrote from a photo of a game controller. */
const read = (over: Partial<Draft> = {}): Draft => ({
    ...emptyDraft, photos: [pad], readFrom: photosKey([pad]), title: 'Control AC EZUK', said: 'Es un control AC EZUK', description: 'Negro, con cuatro botones.', price: '180', grade: 'good',
    ask: '¿Trae receptor?', photoTips: [{ what: 'Etiqueta', why: 'Modelo' }], pricing: { low: 140, mid: 180, high: 220, basis: 'estimate', sample: 0, points: [] } as unknown as Draft['pricing'], pricedFor: 'control ac ezuk|good',
    assistant: { ...emptyDraft.assistant, enabled: true, floor: 150 }, ...over,
});

describe('what was read from a photo goes with it', () => {
    test('the last photo takes name, text and price along, a second one stays the reason to read again', () => {
        const empty = withoutPhoto(read(), 0);
        expect(empty).toMatchObject({ photos: [], title: '', said: '', description: '', price: '', grade: '', ask: '', readFrom: '', pricing: null, photoTips: [], pace: 'fair' });
        // The lowest price for the assistant belonged to the other thing.
        expect(empty.assistant).toMatchObject({ enabled: true, floor: null });
        const two = read({ photos: [pad, quilt], readFrom: photosKey([pad, quilt]) }), one = withoutPhoto(two, 0);
        expect(one.photos).toEqual([quilt]);
        expect(one.readFrom).not.toBe(photosKey(one.photos));
        // Another cover is no other photo.
        expect(photosKey([quilt, pad])).toBe(two.readFrom);
    });
    test('what the person wrote stays, as long as something is written there', () => {
        const d = withoutPhoto(byHand(byHand(read(), { description: 'Casi no lo usé' }), { price: '200', pace: null }), 0);
        expect(d).toMatchObject({ description: 'Casi no lo usé', price: '200', pace: null, title: '', grade: '' });
        expect(d.assistant.floor).toBe(150);
        expect(isMine(byHand(read(), { title: ' ' }), 'title')).toBe(false);
    });
});

describe('a corrected name', () => {
    const blanket = read({ photos: [quilt], readFrom: photosKey([quilt]), title: 'Cobija de retazos', said: 'Es una cobija de retazos', maybe: ['Pantalón con cordón'] });
    test('is a reason to read again, a corrected condition is not', () => {
        expect(blanket.readFrom).toBe(readingKey(blanket));
        expect(readingKey(byHand(blanket, { grade: 'fair', price: '90', pace: null }))).toBe(blanket.readFrom);
        const trousers = renamed(blanket, 'Pantalón con cordón');
        expect(readingKey(trousers)).not.toBe(trousers.readFrom);
        // The photos are the same: only the name changed.
        expect(readFromThese(trousers)).toBe(true);
        expect(readFromThese({ ...trousers, photos: [quilt, pad] })).toBe(false);
        // Read for this name now: nothing left to do, however it is written.
        expect(readingKey({ ...trousers, title: ' pantalón con Cordón' })).toBe(readingKey(trousers));
        // The person had these photos in front of them.
        expect(wroteAboutThese(trousers)).toBe(true);
        expect(wroteAboutThese({ ...trousers, photos: [pad] })).toBe(false);
        expect(wroteAboutThese(blanket)).toBe(false);
    });
    test('takes along what was written about the wrong thing, not about the same one', () => {
        const trousers = renamed(blanket, 'Pantalón con cordón');
        expect(trousers).toMatchObject({ description: '', price: '', pricing: null, photoTips: [], ask: '', grade: 'good', photos: [quilt] });
        expect(trousers.assistant.floor).toBeNull();
        // The brand was missing, that is all.
        expect(renamed(blanket, 'Cobija Zara')).toMatchObject({ description: blanket.description, price: '180', photoTips: blanket.photoTips });
        // What the person wrote is theirs.
        expect(renamed(byHand(byHand(blanket, { description: 'Casi no lo usé' }), { price: '90', pace: null }), 'Pantalón')).toMatchObject({ description: 'Casi no lo usé', price: '90' });
        // There was no name to begin with.
        expect(renamed({ ...emptyDraft, photos: [quilt], description: 'Suave' }, 'Pantalón').description).toBe('Suave');
    });
    test('keeps the other names at hand', () => {
        const trousers = renamed(blanket, 'Pantalón con cordón');
        expect(trousers).toMatchObject({ title: 'Pantalón con cordón', maybe: ['Cobija de retazos'], mine: ['title'] });
        expect(renamed(trousers, 'cobija de retazos').maybe).toEqual(['Pantalón con cordón']);
        expect(renamed(renamed(trousers, 'Pants Zara'), 'Pants Zara talla M').maybe).toEqual(['Pants Zara', 'Pantalón con cordón', 'Cobija de retazos']);
        expect(withoutPhoto(blanket, 0).maybe).toEqual([]);
        // Picked from the assistant's names: it said what is in this photo, so it goes with it. A typed one stays.
        const picked = renamed(blanket, 'Pantalón con cordón', true);
        expect(withoutPhoto(picked, 0)).toMatchObject({ title: '', mine: [], picked: false, photos: [] });
        expect(withoutPhoto(renamed(blanket, 'Pantalón con cordón'), 0).title).toBe('Pantalón con cordón');
        // Another photo is there already: the name is the assistant's to write again.
        const two = withoutPhoto({ ...picked, photos: [quilt, pad] }, 0);
        expect([two.photos, isMine(two, 'title'), readingKey(two) === two.readFrom]).toEqual([[pad], false, false]);
        // One of the photos it was picked for is left.
        expect(isMine(withoutPhoto({ ...picked, photos: [quilt, pad] }, 1), 'title')).toBe(true);
        expect(byHand(picked, { price: '90' }).picked).toBe(true);
        expect(renamed(picked, 'Pants Zara').picked).toBe(false);
        expect([byHand(picked, { title: 'Pants' }).picked, forOtherThing(picked).picked]).toEqual([false, false]);
        expect(parseDraft(JSON.stringify({ ...blanket, maybe: undefined }))!.maybe).toEqual([]);
    });
});

describe('another thing in the photos', () => {
    test('is noticed when nothing is left of what the person wrote about', () => {
        const typed = byHand(read(), { title: 'Control para PC' });
        expect(typed.about).toEqual({ photos: photosKey([pad]), title: 'Control para PC' });
        // The old photo is still there, or the new one shows the same kind of thing.
        expect(isOtherThing({ ...typed, photos: [pad, quilt] }, 'Edredón de retazos')).toBe(false);
        expect(isOtherThing({ ...typed, photos: [quilt] }, 'Control inalámbrico negro')).toBe(false);
        expect(isOtherThing({ ...typed, photos: [quilt] }, 'Edredón de retazos')).toBe(true);
        // Only the price was typed: that one is about the old thing too.
        expect(isOtherThing({ ...byHand(read(), { price: '200' }), title: 'Edredón de retazos', photos: [quilt] }, 'Edredón de retazos')).toBe(true);
        // Nothing written by hand: nothing to ask about.
        expect(isOtherThing({ ...read(), photos: [quilt] }, 'Edredón de retazos')).toBe(false);
        // Named before there was a photo. Only a price: no word about what it is.
        const said = { ...byHand(emptyDraft, { title: 'Control de Xbox' }), photos: [quilt] };
        expect([isOtherThing(said, 'Edredón de retazos'), isOtherThing(said, 'Control de Xbox')]).toEqual([true, false]);
        expect(isOtherThing({ ...byHand(emptyDraft, { price: '200' }), photos: [quilt] }, 'Edredón de retazos')).toBe(false);
    });
    test('starting on it keeps the photos and the place, nothing else', () => {
        const place = { lat: 19.4, lng: -99.1, label: 'Centro' } as unknown as Draft['place'];
        const d = forOtherThing(byHand(byHand(byHand(read({ photos: [quilt] }), { title: 'Control para PC', note: 'con caja' }), { price: '200', pace: null }), { place }));
        expect(d).toMatchObject({ photos: [quilt], place, title: '', note: '', price: '', pace: 'fair', about: null, looksLike: '', readFrom: '', mine: ['place'] });
        expect(d.assistant.floor).toBeNull();
    });
    test('by the words of both names', () => {
        expect(sameThing('Bici roja', 'Bicicleta Trek Marlin')).toBe(true);
        expect(sameThing('Sillón de piel', 'Sillones negros')).toBe(true);
        expect(sameThing('Control negro', 'Edredón negro grande')).toBe(false);
        expect(sameThing('AC EZUK 游戏手柄', '拼色毛边棉被')).toBe(false);
        expect(sameThing('红色棉被', '拼色毛边棉被')).toBe(true);
        expect(sameThing('黑色手柄', '黑色耳机')).toBe(false);
        // Nothing to go by.
        expect(sameThing('', 'Edredón')).toBe(true);
    });
});

test('a draft the assistant read at first glance is read again', () => {
    const now = read({ maybe: [] }), { maybe: _m, picked: _p, ...before } = now;
    expect(parseDraft(JSON.stringify(now))!.readFrom).toBe(readingKey(now));
    expect(parseDraft(JSON.stringify(before))).toMatchObject({ readFrom: '', title: now.title, maybe: [], picked: false });
});

test('a draft from before this was kept says who wrote what as well as it can', () => {
    const { mine: _m, readFrom: _r, about: _a, looksLike: _l, ask: _k, ...old } = read({ photos: [quilt] });
    // Word for word the assistant's title: everything is read again.
    expect(parseDraft(JSON.stringify(old))).toMatchObject({ mine: [], readFrom: '', about: null });
    expect(parseDraft(JSON.stringify({ ...old, pace: null, note: 'con caja' }))!.mine).toEqual(['price', 'note']);
    // Corrected by hand: it stays, and it is known which photo it was about.
    const typed = parseDraft(JSON.stringify({ ...old, title: 'Mi control' }))!;
    expect(typed.mine).toEqual(expect.arrayContaining(['title', 'description', 'price', 'grade', 'category', 'delivery']));
    expect(typed.about).toEqual({ photos: photosKey([quilt]), title: 'Mi control' });
});
