import { EMPTY_FORM, checkForm, formOf, inputOf } from '../wholesaleForm';
import { WholesaleInputSchema } from '../../../../api/_lib/domain/wholesale';

const filled = { ...EMPTY_FORM, title_es: 'Audífonos F9', tiers: [{ min: '50', price: '52' }, { min: '10', price: '62.5' }, { min: '', price: '' }] };

test('says what is missing before saving', () => {
    expect(checkForm(EMPTY_FORM)).toBe('还没有西语名称');
    expect(checkForm({ ...EMPTY_FORM, title_es: 'Cable' })).toBe('至少填一档批发价');
    expect(checkForm({ ...filled, tiers: [{ min: '10', price: '' }] })).toBe('每一档都要有件数和价格');
    expect(checkForm({ ...filled, tiers: [{ min: '10', price: '5' }, { min: '10', price: '4' }] })).toBe('两档的件数不能一样');
    expect(checkForm({ ...filled, tiers: [{ min: '10', price: '5' }, { min: '50', price: '6' }] })).toBe('买得多的那一档不能更贵');
    expect(checkForm(filled)).toBe('');
});
test('what the form sends is what the server accepts, and it reads back the same', () => {
    const input = inputOf({ ...filled, floor: '40', box_weight: '12.5' });
    expect(input.tiers).toEqual([{ min: 10, price: 62.5 }, { min: 50, price: 52 }]);
    // What the form does not know (`family`, `filed`) the server leaves as it is.
    expect(WholesaleInputSchema.parse(input)).toEqual({ ...input, family: null, filed: '' });
    expect(inputOf(formOf({ ...input, id: 'x', code: 'M-1', created_at: '', category: 'electronica', group: 'audifonos-y-bocinas' }))).toEqual(input);
});
test('packing, cost and supplier come back as they were; showing a product settles its doubt', () => {
    const input = inputOf({ ...filled, pack: '4', cost: '7.92', supplier: 'Lao Wang', sku: 'KK-77', doubt: 'Encendedores', shown: false }, 'WH-07-1');
    expect(input).toMatchObject({ ref: 'WH-07-1', pack: 4, cost: 7.92, supplier: 'Lao Wang', supplier_sku: 'KK-77', doubt: 'Encendedores', status: 'hidden' });
    // What the form does not know (`family`, `filed`) the server leaves as it is.
    expect(WholesaleInputSchema.parse(input)).toEqual({ ...input, family: null, filed: '' });
    const form = formOf({ ...input, id: 'x', code: 'M-1', created_at: '', category: 'otros', group: 'otros' });
    expect(inputOf(form, 'WH-07-1')).toEqual(input);
    expect(inputOf({ ...form, shown: true }, 'WH-07-1')).toMatchObject({ doubt: '', status: 'active' });
    expect(inputOf({ ...form, pack: '1' }).pack).toBeNull();
});
