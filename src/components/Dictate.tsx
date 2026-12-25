import { Capacitor } from '@capacitor/core';
import { Mic, Square } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { notify } from '@/lib/toast';
import { speechLanguage } from '@/lib/speechLanguage';
import { useDictation, type DictationProblem } from '@/lib/useDictation';

/** Why nothing was written down, and what to do about it. */
export const useDictationProblem = () => {
    const c = useCopy();
    return (problem: DictationProblem): string => problem === 'blocked' && Capacitor.isNativePlatform()
        ? c('Permite el micrófono a DESCU en los ajustes de tu teléfono.', "Allow DESCU to use the microphone in your phone's settings.", '请在手机设置里允许 DESCU 使用麦克风。')
        : problem === 'blocked' ? c('Permite el micrófono en tu navegador para hablarme.', 'Allow the microphone in your browser to talk to me.', '请在浏览器里允许使用麦克风。')
        : problem === 'microphone' ? c('No encuentro tu micrófono.', "I can't find your microphone.", '没找到麦克风。')
        : problem === 'silence' ? c('No te escuché. Prueba otra vez.', "I didn't hear you. Try again.", '没听到声音，再说一次。')
        : c('No pude escucharte. Prueba otra vez o escríbelo.', "I couldn't listen. Try again or type it.", '没听清，再试一次，或者直接打字。');
};

/** A microphone that writes into the field next to it. */
export function Dictate({ onText }: { onText: (text: string) => void }) {
    const c = useCopy();
    const { language } = useLanguage();
    const explain = useDictationProblem();
    const voice = useDictation({ onDone: onText, onProblem: p => notify.error(explain(p)) });
    if (!voice.supported) return null;
    const next = voice.language === 'es' ? 'en' : voice.language === 'en' ? 'zh' : 'es';
    return (
        <>
        {voice.listening && (
            <button type="button" onClick={() => voice.listen(next)} aria-label={c('Cambiar el idioma en que hablas', 'Change the language you speak', '切换说话的语言')} className="grid h-11 min-w-11 place-items-center rounded-full text-[13px] font-bold text-gray-700 hover:bg-gray-100">
                {{ es: 'ES', en: 'EN', zh: '中' }[voice.language]}
            </button>
        )}
        <button
            type="button"
            className={'grid h-11 min-w-11 place-items-center rounded-full ' + (voice.listening ? 'bg-brand-600 text-white' : 'text-gray-700 hover:bg-gray-100')}
            onClick={() => (voice.listening ? voice.finish() : voice.listen(speechLanguage(language)))}
            aria-pressed={voice.listening}
            aria-label={voice.listening ? c('Terminar', 'Finish', '说完了') : c('Dictar', 'Dictate', '语音输入')}
        >
            {voice.listening ? <Square size={18} /> : <Mic size={20} />}
        </button>
        </>
    );
}
