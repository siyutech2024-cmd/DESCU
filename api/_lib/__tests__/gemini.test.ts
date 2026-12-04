import { geminiModelChain, isModelUnavailable, stripCodeFence } from '../lib/gemini';

describe('gemini helper', () => {
    it('builds the model chain from env, de-duplicated', () => {
        expect(geminiModelChain({} as NodeJS.ProcessEnv)[0]).toBe('gemini-2.5-flash');
        expect(geminiModelChain({ GEMINI_MODEL: 'a', GEMINI_FALLBACK_MODELS: 'b, a ,c' } as NodeJS.ProcessEnv)).toEqual(['a', 'b', 'c']);
        expect(geminiModelChain({ GEMINI_MODEL: 'a', GEMINI_FALLBACK_MODELS: '' } as NodeJS.ProcessEnv)).toEqual(['a']);
    });

    it('treats retired / unknown models as unavailable, other errors not', () => {
        expect(isModelUnavailable({ status: 404, message: 'x' })).toBe(true);
        expect(isModelUnavailable({ message: 'models/gemini-2.0-flash is not found for API version v1beta' })).toBe(true);
        expect(isModelUnavailable({ status: 429, message: 'quota exceeded' })).toBe(false);
        expect(isModelUnavailable({ status: 400, message: 'invalid argument' })).toBe(false);
    });

    it('strips markdown code fences', () => {
        expect(stripCodeFence('```json\n{"a":1}\n```')).toBe('{"a":1}');
        expect(stripCodeFence('{"a":1}')).toBe('{"a":1}');
    });
});
