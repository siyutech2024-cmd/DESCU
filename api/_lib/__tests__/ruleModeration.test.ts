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
            { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAA', detail: 'high' } },
            { type: 'text', text: 'x' },
        ]);
        expect(toOpenAiContent({ parts: [{ fileData: { fileUri: 'https://x/y.jpg' } }] }, true)).toEqual([{ type: 'image_url', image_url: { url: 'https://x/y.jpg', detail: 'low' } }]);
    });
});

import { openAiBaseUrl, openAiModels } from '../lib/gemini';

describe('OpenAI-compatible endpoint config', () => {
    it('defaults to OpenAI and accepts a gateway base URL', () => {
        expect(openAiBaseUrl({} as NodeJS.ProcessEnv)).toBe('https://api.openai.com/v1');
        expect(openAiBaseUrl({ OPENAI_BASE_URL: ' https://pulseaify.com/v1/ ' } as NodeJS.ProcessEnv)).toBe('https://pulseaify.com/v1');
    });
    it('reads a comma-separated model list', () => {
        expect(openAiModels({} as NodeJS.ProcessEnv)).toEqual(['gpt-4o-mini']);
        expect(openAiModels({ OPENAI_MODEL: 'gpt-4o-mini, gpt-4.1-mini' } as NodeJS.ProcessEnv)).toEqual(['gpt-4o-mini', 'gpt-4.1-mini']);
    });
});

import { pickModel } from '../lib/gemini';

describe('pickModel', () => {
    it('prefers an exact cheap vision model, else a close match, never audio/embedding variants', () => {
        expect(pickModel(['gpt-5', 'gpt-4.1-mini', 'claude-sonnet'])).toBe('gpt-4.1-mini');
        expect(pickModel(['openai/gpt-4o-mini-2024-07-18', 'text-embedding-3-small'])).toBe('openai/gpt-4o-mini-2024-07-18');
        expect(pickModel(['gpt-4o-mini-audio-preview', 'gpt-4o'])).toBe('gpt-4o');
        expect(pickModel(['text-embedding-3-small'])).toBeNull();
    });
});
