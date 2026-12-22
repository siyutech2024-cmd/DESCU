import { useCallback, useEffect, useRef, useState } from 'react';
import type { Language } from '@/types';
import { localeFor, useLanguage } from '@/i18n';
import { rememberSpeech } from './speechLanguage';

/** The browser's own speech recognition (Chrome, Safari, Android Chrome). */
interface Alternative { transcript: string }
interface RecognitionResult { isFinal: boolean; length: number; [i: number]: Alternative }
interface Recognition {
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
type RecognitionClass = new () => Recognition;

const recognition = (): RecognitionClass | undefined => {
    if (typeof window === 'undefined') return undefined;
    const w = window as Window & { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
    return w.SpeechRecognition || w.webkitSpeechRecognition;
};

export type DictationProblem = 'blocked' | 'silence' | 'microphone' | 'failed';

/** What was heard so far, and other readings of it (best first). */
export const readResults = (results: ArrayLike<RecognitionResult>): { text: string; others: string[] } => {
    const parts = Array.from({ length: results.length }, (_, i) => results[i]).filter(r => r?.[0]);
    const text = parts.map(r => r[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
    // Alternatives only make sense for one single utterance.
    const only = parts.length === 1 ? parts[0] : null;
    const others = only ? Array.from({ length: only.length }, (_, i) => only[i]?.transcript.trim() ?? '').filter(t => t && t !== text) : [];
    return { text, others: [...new Set(others)].slice(0, 3) };
};

interface Options {
    /** Everything that was said, once the person stops talking or taps to finish. */
    onDone: (text: string, others: string[]) => void;
    onProblem: (problem: DictationProblem) => void;
}

/** Listen once: words appear while they are spoken; silence or `finish` ends it. */
export const useDictation = ({ onDone, onProblem }: Options) => {
    const [listening, setListening] = useState(false);
    const [heard, setHeard] = useState('');
    const [language, setLanguage] = useState<Language>('es');
    const { language: pageLanguage } = useLanguage();
    const page = useRef(pageLanguage);
    page.current = pageLanguage;
    const active = useRef<Recognition | null>(null);
    const handlers = useRef({ onDone, onProblem });
    handlers.current = { onDone, onProblem };

    const drop = useCallback(() => {
        const old = active.current;
        active.current = null;
        if (old) { old.onresult = null; old.onerror = null; old.onend = null; old.abort(); }
        setListening(false);
        setHeard('');
    }, []);
    useEffect(() => drop, [drop]);

    const listen = useCallback((lang: Language) => {
        const Speech = recognition();
        if (!Speech) return;
        drop();
        const r = new Speech();
        active.current = r;
        r.lang = localeFor(lang);
        r.interimResults = true;
        r.continuous = false;
        r.maxAlternatives = 4;
        let latest = { text: '', others: [] as string[] };
        let problem: DictationProblem | null = null;
        r.onresult = e => { latest = readResults(e.results); setHeard(latest.text); };
        r.onerror = e => {
            problem = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'blocked'
                : e.error === 'audio-capture' ? 'microphone' : e.error === 'no-speech' ? 'silence' : e.error === 'aborted' ? null : 'failed';
        };
        r.onend = () => {
            if (active.current !== r) return;
            active.current = null;
            setListening(false);
            setHeard('');
            if (latest.text) { rememberSpeech(page.current, lang); handlers.current.onDone(latest.text, latest.others); }
            else handlers.current.onProblem(problem ?? 'silence');
        };
        setLanguage(lang);
        setHeard('');
        try {
            r.start();
            setListening(true);
        } catch {
            active.current = null;
            handlers.current.onProblem('failed');
        }
    }, [drop]);

    const finish = useCallback(() => active.current?.stop(), []);
    return { supported: !!recognition(), listening, heard, language, listen, finish, cancel: drop };
};
