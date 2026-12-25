import { streamJson, finishedFields, type Effort } from '../lib/gemini.js';
import { withTimeout } from '../lib/limits.js';
import { ANALYSIS_PARTS, analysisPrompt, analysisSchema, cleanAnalysis, isWritten, knowsIt, type AnalysisPart, type ListingAnalysis } from '../domain/listingAnalysis.js';

const LANGUAGE_NAMES: Record<string, string> = { zh: 'Chinese', es: 'Spanish (Mexico)', en: 'English' };
/** The longest a seller is kept waiting for all of it. */
const PATIENCE_MS = 45_000;

export interface PhotoQuestion {
    /** Data URLs, the cover first. */
    photos: string[];
    language?: string;
    currency: string;
    note?: string;
    /** What the seller calls it, and whether they said so with these photos in front of them. */
    named?: string;
    sure?: boolean;
}

/**
 * Looks at the photos once. `onPart` gets each part as soon as it is written (name, price, text), with
 * everything known so far, and null for a part that never came. Never rejects: what went wrong is
 * returned, null when nothing did.
 */
export const readListingPhotos = async (
    { photos, language, currency, note = '', named = '', sure = false }: PhotoQuestion,
    onPart: (part: AnalysisPart, seen: ListingAnalysis | null) => void,
    { model, effort = 'quick' }: { model?: string; effort?: Effort } = {},
): Promise<Error | null> => {
    const given = new Set<AnalysisPart>();
    const give = (fields: Record<string, unknown>) => {
        for (const part of ANALYSIS_PARTS) {
            if (given.has(part) || !isWritten(part, fields)) continue;
            given.add(part);
            onPart(part, cleanAnalysis(fields, language));
        }
    };
    const images = photos.map(photo => ({
        inlineData: { mimeType: photo.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg', data: photo.split(',').pop()! },
    }));
    const question = analysisPrompt({ langName: LANGUAGE_NAMES[language || 'es'] ?? 'Spanish', currency, note, named, sure });
    let last = {}, problem: Error | null = null;
    try {
        last = await withTimeout(streamJson<Record<string, unknown>>({
            contents: { parts: [...images, { text: question }] },
            config: { responseSchema: analysisSchema as never },
        }, effort, soFar => give(finishedFields(soFar)), { only: model, verdict: knowsIt('title', 'certain'), secondOpinion: !sure }), PATIENCE_MS, 'Reading the photos');
    } catch (error) {
        console.error('AI Analysis failed:', error);
        problem = error as Error;
    }
    if (!problem && !cleanAnalysis(last, language)) problem = new Error(`No name in the answer: ${JSON.stringify(last).slice(0, 150)}`);
    // A field the model left out does not take the rest of its part along.
    for (const part of ANALYSIS_PARTS) {
        if (given.has(part)) continue;
        given.add(part);
        onPart(part, cleanAnalysis(last, language));
    }
    return problem;
};
