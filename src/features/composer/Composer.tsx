import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { ArrowUp, Camera, Images, Loader2, Mic, X } from 'lucide-react';
import type { Language } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useAuth } from '@/features/auth';
import { useDictationProblem } from '@/components/Dictate';
import { speechLanguage } from '@/lib/speechLanguage';
import { useCamera } from '@/lib/useCamera';
import { useDictation } from '@/lib/useDictation';
import { Sheet } from '@/components/ui/Sheet';
import { AgentLine, Button } from '@/components/ui/primitives';
import { sellOffer, wishOf, type Criteria } from '@/features/discovery/intent';
import { useSearchIntent } from '@/features/discovery/useSearchIntent';

export interface SellSeed { title?: string; price?: number; photos?: File[]; pace?: 'fast' | 'fair' | 'patient' }

interface ComposerProps {
    placeholder: string;
    onSearch: (found: Criteria) => void;
    onSell: (seed: SellSeed) => void;
    onWholesale: (text: string) => void;
}

const tool = 'grid h-11 w-11 flex-shrink-0 place-items-center rounded-full text-gray-900 transition-colors hover:bg-gray-200/70 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:opacity-40';
const SPOKEN: { value: Language; label: string }[] = [{ value: 'es', label: 'Español' }, { value: 'en', label: 'English' }, { value: 'zh', label: '中文' }];

/** One field for everything: words, voice or a photo. It works out whether to search, sell or stock a shop. */
export const Composer: React.FC<ComposerProps> = ({ placeholder, onSearch, onSell, onWholesale }) => {
    const c = useCopy();
    const { language } = useLanguage();
    const { requireUser } = useAuth();
    const { status, prepare, understand, look, cancel } = useSearchIntent();
    const explain = useDictationProblem();
    const [text, setText] = useState('');
    const [said, setSaid] = useState('');
    const [problem, setProblem] = useState('');
    const [photo, setPhoto] = useState<File | null>(null);
    const [asking, setAsking] = useState(false);
    const file = useRef<HTMLInputElement>(null);
    const camera = useRef<HTMLInputElement>(null);
    const openCamera = useCamera();
    const [choosing, setChoosing] = useState(false);
    const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : ''), [photo]);
    useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
    const busy = status === 'thinking' || status === 'reading';

    /** `heard`: other readings of the same speech, so a misheard word can still be put right. */
    const send = async (words: string, heard: string[] = []) => {
        const what = words.trim();
        if (!what || busy) return;
        setProblem('');
        setSaid(what);
        // "Vendo mi bici" needs no thinking; "tengo una bici que ya no uso" does.
        const plain = wishOf(what);
        const meaning = plain === 'buy' ? await understand(what, heard) : { kind: plain, q: '' };
        if (!meaning) return;
        setText('');
        // Put the keyboard away so the results can be seen.
        (document.activeElement as HTMLElement | null)?.blur?.();
        const { kind, ...found } = meaning;
        if (kind === 'sell') { const { title, price } = sellOffer(what); onSell({ title: found.q || title || undefined, price }); return; }
        if (kind === 'wholesale') { onWholesale(what); return; }
        onSearch(found);
    };

    const voice = useDictation({
        onDone: (heardText, others) => { setText(heardText); void send(heardText, others); },
        onProblem: p => setProblem(explain(p)),
    });
    // A pause while typing or talking is enough to start working out what it means.
    const saying = voice.listening ? voice.heard : text;
    useEffect(() => {
        const timer = setTimeout(() => prepare(saying), 550);
        return () => clearTimeout(timer);
    }, [saying, prepare]);
    const { listening, cancel: stopListening } = voice;
    useEffect(() => {
        if (!listening) return;
        const escape = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); stopListening(); } };
        document.addEventListener('keydown', escape);
        return () => document.removeEventListener('keydown', escape);
    }, [listening, stopListening]);
    const talk = (lang: Language) => { cancel(); setProblem(''); setText(''); voice.listen(lang); };

    const searchByPhoto = async () => {
        if (!photo) return;
        setAsking(false);
        const found = await look(photo);
        if (found) { setPhoto(null); onSearch(found); }
    };
    // A browser offers the camera next to the gallery by itself; inside the app only the gallery opens.
    const pickPhoto = () => { cancel(); setProblem(''); if (Capacitor.isNativePlatform()) setChoosing(true); else file.current?.click(); };
    const photoField = (ref: React.RefObject<HTMLInputElement>, capture?: 'environment') => (
        <input
            ref={ref}
            type="file"
            accept="image/*"
            capture={capture}
            className="hidden"
            aria-hidden="true"
            tabIndex={-1}
            onChange={e => {
                const chosen = e.target.files?.[0];
                e.target.value = '';
                if (chosen) { setPhoto(chosen); setAsking(true); }
            }}
        />
    );

    const photoNote = status === 'reading' ? c('Viendo qué hay en tu foto…', 'Looking at your photo…', '正在看你的照片…')
        : status === 'unclear' ? c('No distingo el artículo. Prueba con otra foto.', "I can't make out the item. Try another photo.", '没看清是什么，换一张试试。')
        : status === 'failed' ? c('No pude leer la foto. Inténtalo otra vez.', "I couldn't read the photo. Try again.", '照片没读出来，再试一次。')
        : '';
    const note = photoNote || problem || (status === 'thinking' ? c('Entendiendo lo que buscas…', 'Working out what you mean…', '正在理解你的意思…') : '');
    const noteAction = status === 'reading' || status === 'thinking' ? { label: c('Cancelar', 'Cancel', '取消'), act: cancel }
        : photoNote ? { label: c('Otra foto', 'Another photo', '换一张'), act: pickPhoto }
        : { label: c('Hablar', 'Talk', '再说一次'), act: () => talk(speechLanguage(language)) };

    return (
        <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-gray-200 bg-white pl-safe pr-safe md:border-0 md:bg-transparent md:bg-gradient-to-t md:from-white md:from-60% md:to-transparent md:pt-10">
            <div className="mx-auto max-w-[760px] px-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-2.5">
                {voice.listening ? (
                    <section aria-label={c('Te escucho', 'Listening', '正在听')} className="rounded-[28px] bg-blush p-4 pb-3 md:p-5 md:pb-4 md:shadow-[0_8px_30px_-12px_rgba(22,19,26,0.25)]">
                        <div className="flex items-center justify-between gap-3">
                            <AgentLine>{c('Te escucho…', "I'm listening…", '我在听…')}</AgentLine>
                            <button type="button" onClick={voice.cancel} aria-label={c('Cancelar', 'Cancel', '取消')} className="-mr-1.5 grid h-11 w-11 place-items-center rounded-full text-gray-900 hover:bg-white/70 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><X size={20} /></button>
                        </div>
                        <p aria-live="polite" className={`mt-1 min-h-[60px] text-[22px] font-semibold leading-[30px] tracking-[-0.01em] ${voice.heard ? 'text-gray-900' : 'text-gray-500'}`}>
                            {voice.heard || (voice.language === 'zh' ? '说说你想要什么，比如“便宜又好看的自行车”。' : voice.language === 'en' ? 'Say what you want, like “a nice cheap bike”.' : 'Di qué quieres, por ejemplo “una bici bonita y barata”.')}
                        </p>
                        <div className="mt-3 flex items-center justify-between gap-2">
                            <div role="radiogroup" aria-label={c('Idioma en que hablas', 'Language you speak', '你说的语言')} className="flex gap-1">
                                {SPOKEN.map(l => (
                                    <button key={l.value} type="button" role="radio" aria-checked={voice.language === l.value} onClick={() => { if (voice.language !== l.value) talk(l.value); }} className={`h-11 rounded-full px-3 text-sm font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${voice.language === l.value ? 'bg-white text-gray-900' : 'text-gray-600 hover:text-gray-900'}`}>{l.label}</button>
                                ))}
                            </div>
                            <Button size="sm" onClick={voice.finish}>{c('Listo', 'Done', '说完了')}</Button>
                        </div>
                    </section>
                ) : (
                    <>
                        {note && (
                            <div role="status" className="mb-2 flex min-h-11 items-center justify-between gap-3 rounded-2xl bg-blush pl-4 pr-1.5">
                                <span className="min-w-0 py-1.5">
                                    <AgentLine>{note}</AgentLine>
                                    {status === 'thinking' && said && <span className="block truncate text-[15px] font-medium text-gray-900">{said}</span>}
                                </span>
                                <button type="button" className="min-h-11 flex-shrink-0 rounded-full px-3 text-[13px] font-bold text-gray-900" onClick={noteAction.act}>{noteAction.label}</button>
                            </div>
                        )}
                        <form
                            role="search"
                            onSubmit={e => { e.preventDefault(); void send(text); }}
                            className="flex h-14 items-center rounded-full bg-gray-100 px-1.5 transition focus-within:ring-2 focus-within:ring-brand-300 md:border md:border-gray-300 md:bg-white md:shadow-[0_8px_30px_-12px_rgba(22,19,26,0.25)]"
                        >
                            <button type="button" className={tool} disabled={busy} onClick={pickPhoto} aria-label={c('Usar una foto', 'Use a photo', '用照片')}>
                                <Camera size={22} />
                            </button>
                            {photoField(file)}
                            {photoField(camera, 'environment')}
                            <input
                                type="text"
                                enterKeyHint="send"
                                maxLength={200}
                                value={text}
                                onChange={e => { if (status !== 'idle') cancel(); setProblem(''); setText(e.target.value); }}
                                placeholder={placeholder}
                                aria-label={placeholder}
                                className="h-11 min-w-0 flex-1 bg-transparent px-1.5 text-base text-gray-900 placeholder-gray-600 outline-none"
                            />
                            {voice.supported && (
                                <button type="button" className={tool} disabled={busy} onClick={() => talk(speechLanguage(language))} aria-label={c('Hablar', 'Talk', '语音输入')}>
                                    <Mic size={21} />
                                </button>
                            )}
                            <button
                                type="submit"
                                disabled={!text.trim() || busy}
                                aria-label={c('Enviar', 'Send', '发送')}
                                className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-full bg-gray-900 text-white transition-colors hover:bg-gray-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:bg-gray-300"
                            >
                                {busy ? <Loader2 size={20} className="animate-spin" /> : <ArrowUp size={20} strokeWidth={2.5} />}
                            </button>
                        </form>
                    </>
                )}
            </div>

            <Sheet open={choosing} onClose={() => setChoosing(false)} variant="bottom" size="sm" title={c('¿Una foto nueva o una que ya tienes?', 'A new photo or one you have?', '拍一张，还是从相册选？')} closeLabel={c('Cerrar', 'Close', '关闭')}>
                <div className="space-y-2.5 pt-1">
                    <Button block size="lg" icon={<Camera size={20} />} onClick={() => { setChoosing(false); openCamera(camera.current); }}>{c('Tomar foto', 'Take a photo', '拍照')}</Button>
                    <Button block size="lg" variant="secondary" icon={<Images size={20} />} onClick={() => { setChoosing(false); file.current?.click(); }}>{c('Elegir de mis fotos', 'Choose from my photos', '从相册选')}</Button>
                </div>
            </Sheet>
            <Sheet
                open={asking && !!photo}
                onClose={() => { setAsking(false); setPhoto(null); }}
                variant="bottom"
                size="sm"
                title={c('¿Qué hago con esta foto?', 'What should I do with this photo?', '这张照片要做什么？')}
                closeLabel={c('Cerrar', 'Close', '关闭')}
            >
                {preview && <img src={preview} alt="" className="mx-auto max-h-[38dvh] w-full rounded-3xl bg-gray-100 object-contain" />}
                <div className="mt-4 space-y-2.5">
                    <Button block size="lg" onClick={() => { const photos = photo ? [photo] : []; setAsking(false); setPhoto(null); onSell({ photos }); }}>
                        {c('Venderlo', 'Sell it', '把它卖掉')}
                    </Button>
                    <Button block size="lg" variant="secondary" onClick={() => requireUser(() => void searchByPhoto())}>
                        {c('Buscar uno parecido', 'Find one like it', '找一个类似的')}
                    </Button>
                </div>
            </Sheet>
        </div>
    );
};
