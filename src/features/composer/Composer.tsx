import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Camera, Loader2 } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useAuth } from '@/features/auth';
import { Dictate } from '@/components/Dictate';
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

/** One field for everything: words, voice or a photo. It works out whether to search, sell or stock a shop. */
export const Composer: React.FC<ComposerProps> = ({ placeholder, onSearch, onSell, onWholesale }) => {
    const c = useCopy();
    const { user, requireUser } = useAuth();
    const { status, understand, cancel } = useSearchIntent(!!user);
    const [text, setText] = useState('');
    const [photo, setPhoto] = useState<File | null>(null);
    const [asking, setAsking] = useState(false);
    const file = useRef<HTMLInputElement>(null);
    const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : ''), [photo]);
    useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
    const busy = status === 'thinking' || status === 'reading';

    const send = async () => {
        const said = text.trim();
        if (!said || busy) return;
        const wish = wishOf(said);
        if (wish === 'sell') { setText(''); const { title, price } = sellOffer(said); onSell({ title: title || undefined, price }); return; }
        if (wish === 'wholesale') { setText(''); onWholesale(said); return; }
        const found = await understand(said);
        if (!found) return;
        setText('');
        // Put the keyboard away so the results can be seen.
        (document.activeElement as HTMLElement | null)?.blur?.();
        onSearch(found);
    };

    const searchByPhoto = async () => {
        if (!photo) return;
        setAsking(false);
        const found = await understand('', photo);
        if (found) { setPhoto(null); onSearch(found); }
    };

    const pickPhoto = () => { cancel(); file.current?.click(); };

    const note = status === 'reading' ? c('Viendo qué hay en tu foto…', 'Looking at your photo…', '正在看你的照片…')
        : status === 'unclear' ? c('No distingo el artículo. Prueba con otra foto.', "I can't make out the item. Try another photo.", '没看清是什么，换一张试试。')
        : status === 'failed' ? c('No pude leer la foto. Inténtalo otra vez.', "I couldn't read the photo. Try again.", '照片没读出来，再试一次。')
        : '';

    return (
        <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-gray-200 bg-white pl-safe pr-safe md:border-0 md:bg-transparent md:bg-gradient-to-t md:from-white md:from-60% md:to-transparent md:pt-10">
            <div className="mx-auto max-w-[760px] px-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-2.5">
                {note && (
                    <div role="status" className="mb-2 flex min-h-11 items-center justify-between gap-3 rounded-2xl bg-blush pl-4 pr-1.5">
                        <AgentLine>{note}</AgentLine>
                        <button type="button" className="min-h-11 flex-shrink-0 rounded-full px-3 text-[13px] font-bold text-gray-900" onClick={status === 'reading' ? cancel : pickPhoto}>
                            {status === 'reading' ? c('Cancelar', 'Cancel', '取消') : c('Otra foto', 'Another photo', '换一张')}
                        </button>
                    </div>
                )}
                <form
                    role="search"
                    onSubmit={e => { e.preventDefault(); void send(); }}
                    className="flex h-14 items-center rounded-full bg-gray-100 px-1.5 transition focus-within:ring-2 focus-within:ring-brand-300 md:border md:border-gray-300 md:bg-white md:shadow-[0_8px_30px_-12px_rgba(22,19,26,0.25)]"
                >
                    <button type="button" className={tool} disabled={busy} onClick={pickPhoto} aria-label={c('Usar una foto', 'Use a photo', '用照片')}>
                        <Camera size={22} />
                    </button>
                    <input
                        ref={file}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        aria-hidden="true"
                        tabIndex={-1}
                        onChange={e => {
                            const chosen = e.target.files?.[0];
                            e.target.value = '';
                            if (chosen) { setPhoto(chosen); setAsking(true); }
                        }}
                    />
                    <input
                        type="text"
                        enterKeyHint="send"
                        maxLength={160}
                        value={text}
                        onChange={e => { if (status !== 'idle') cancel(); setText(e.target.value); }}
                        placeholder={placeholder}
                        aria-label={placeholder}
                        className="h-11 min-w-0 flex-1 bg-transparent px-1.5 text-base text-gray-900 placeholder-gray-600 outline-none"
                    />
                    <Dictate onText={said => { cancel(); setText(said); }} />
                    <button
                        type="submit"
                        disabled={!text.trim() || busy}
                        aria-label={c('Enviar', 'Send', '发送')}
                        className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-full bg-gray-900 text-white transition-colors hover:bg-gray-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:bg-gray-300"
                    >
                        {busy ? <Loader2 size={20} className="animate-spin" /> : <ArrowUp size={20} strokeWidth={2.5} />}
                    </button>
                </form>
            </div>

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
