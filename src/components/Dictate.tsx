import { useRef, useState, useEffect } from 'react';
import { Mic, Square } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLocale } from '@/i18n';
import { notify } from '@/lib/toast';

interface Recognition {
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: (e: { results: { transcript: string }[][] }) => void;
  onerror: () => void;
  onend: () => void;
}
export function Dictate({ onText }: { onText: (text: string) => void }) {
  const c = useCopy(),
    locale = useLocale();
  const [active, setActive] = useState(false);
  const ref = useRef<Recognition | null>(null);
  useEffect(
    () => () => {
      const old = ref.current;
      ref.current = null;
      old?.abort();
    },
    [],
  );
  const w = window as Window & {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  const Speech = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Speech) return null;
  function speak() {
    if (active) {
      ref.current?.stop();
      return;
    }
    if (!Speech) return;
    const r = (ref.current = new Speech());
    r.lang = locale;
    r.onresult = (e) => {
      if (ref.current === r && e.results[0]?.[0]) onText(e.results[0][0].transcript);
    };
    r.onerror = () => {
      if (ref.current === r) {
        notify.error(c('Escribe o prueba otra vez', 'Type or try again', '请打字或重试'));
        setActive(false);
      }
    };
    r.onend = () => setActive(false);
    try {
      r.start();
      setActive(true);
    } catch {
      r.onerror();
    }
  }
  return (
    <button
      type="button"
      className={
        'grid place-items-center min-w-11 h-11 rounded-full ' +
        (active ? 'bg-brand-600 text-white' : 'text-gray-700 hover:bg-gray-100')
      }
      onClick={speak}
      aria-pressed={active}
      aria-label={c('Dictar', 'Dictate', '语音输入')}
    >
      {active ? <Square size={18} /> : <Mic size={20} />}
    </button>
  );
}
