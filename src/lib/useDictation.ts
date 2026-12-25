import { useCallback, useEffect, useRef, useState } from 'react';
import type { Language } from '@/types';
import { localeFor, useLanguage } from '@/i18n';
import { hasNativeSpeech, NativeRecognition } from './nativeSpeech';
import { readResults, type Recognition, type RecognitionClass } from './recognition';
import { rememberSpeech } from './speechLanguage';
import { tell } from './events';

const recognition = (): RecognitionClass | undefined => {
    if (typeof window === 'undefined') return undefined;
    if (hasNativeSpeech()) return NativeRecognition;
    const w = window as Window & { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
    return w.SpeechRecognition || w.webkitSpeechRecognition;
};

export type DictationProblem = 'blocked' | 'silence' | 'microphone' | 'failed';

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
            tell('voice', { extra: { spoken: lang, heard: !!latest.text, ...(latest.text ? {} : { problem: problem ?? 'silence' }) } });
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
