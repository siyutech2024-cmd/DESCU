import { csvCell, toCsv } from '../export';

describe('admin CSV export', () => {
    it('quotes commas, quotes and newlines', () => {
        expect(csvCell('a,b')).toBe('"a,b"');
        expect(csvCell('say "hi"')).toBe('"say ""hi"""');
        expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
        expect(csvCell(null)).toBe('');
        expect(csvCell(12.5)).toBe('12.5');
    });

    it('neutralises spreadsheet formulas', () => {
        expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
        expect(csvCell('+52 55 1234')).toBe("'+52 55 1234");
    });

    it('writes a header row then one row per record', () => {
        expect(toCsv([{ id: 1, name: 'Ana' }, { id: 2, name: 'Luis' }])).toBe('id,name\r\n1,Ana\r\n2,Luis');
    });
});
