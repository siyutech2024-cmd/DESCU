import { ruleCheckListing } from '../domain/ruleModeration';
import { toOpenAiContent } from '../lib/gemini';

describe('rule moderation (AI fallback)', () => {
    it('passes ordinary listings', () => {
        expect(ruleCheckListing('Bicicleta de montaña Trek', 'Rodada 29, poco uso').ok).toBe(true);
        expect(ruleCheckListing('iPhone 12 128GB', 'Funciona perfecto').ok).toBe(true);
        expect(ruleCheckListing('二手沙发', '三人座，灰色').ok).toBe(true);
        // whole words only: "armario" (wardrobe) must not match "arma"
        expect(ruleCheckListing('Armario de madera', 'Grande').ok).toBe(true);
    });

    it('holds listings that mention prohibited items, accents and case ignored', () => {
        expect(ruleCheckListing('Pistola de colección', '').ok).toBe(false);
        expect(ruleCheckListing('Venta', 'Tengo MARIHUANA buena').term).toBe('marihuana');
        expect(ruleCheckListing('Cocaína', '').ok).toBe(false);
        expect(ruleCheckListing('出售', '高仿名牌包').ok).toBe(false);
    });
});

describe('OpenAI content conversion', () => {
    it('maps text and inline images', () => {
        expect(toOpenAiContent('hola')).toEqual([{ type: 'text', text: 'hola' }]);
        expect(toOpenAiContent({ parts: [{ inlineData: { mimeType: 'image/jpeg', data: 'AAA' } }, { text: 'x' }] })).toEqual([
            { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAA' } },
            { type: 'text', text: 'x' },
        ]);
    });
});
