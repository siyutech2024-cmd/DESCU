/** The browser's own speech recognition (Chrome, Safari, Android Chrome); the phone's in the app. */
export interface Alternative { transcript: string }
export interface RecognitionResult { isFinal: boolean; length: number; [i: number]: Alternative }
export interface Recognition {
    lang: string;
    interimResults: boolean;
    continuous: boolean;
    maxAlternatives: number;
    start(): void;
    stop(): void;
    abort(): void;
    onresult: ((e: { results: ArrayLike<RecognitionResult> }) => void) | null;
    onerror: ((e: { error?: string }) => void) | null;
    onend: (() => void) | null;
}
export type RecognitionClass = new () => Recognition;

/** What was heard so far, and other readings of it (best first). */
export const readResults = (results: ArrayLike<RecognitionResult>): { text: string; others: string[] } => {
    const parts = Array.from({ length: results.length }, (_, i) => results[i]).filter(r => r?.[0]);
    const text = parts.map(r => r[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
    // Alternatives only make sense for one single utterance.
    const only = parts.length === 1 ? parts[0] : null;
    const others = only ? Array.from({ length: only.length }, (_, i) => only[i]?.transcript.trim() ?? '').filter(t => t && t !== text) : [];
    return { text, others: [...new Set(others)].slice(0, 3) };
};
