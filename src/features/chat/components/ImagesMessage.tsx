import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '@/i18n';

interface ImagesMessageProps {
    content: {
        images: string[];
        count?: number;
    };
}

/** Photo bubble: a tight grid of thumbnails that opens a full-screen viewer. */
export const ImagesMessage: React.FC<ImagesMessageProps> = ({ content }) => {
    const { t } = useLanguage();
    const images = (content.images || []).filter(Boolean);
    const count = images.length;
    const [viewer, setViewer] = useState<number | null>(null);

    useEffect(() => {
        if (viewer === null) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') { e.preventDefault(); setViewer(null); }
            if (e.key === 'ArrowRight') setViewer(v => (v === null ? v : (v + 1) % count));
            if (e.key === 'ArrowLeft') setViewer(v => (v === null ? v : (v - 1 + count) % count));
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [viewer, count]);

    if (count === 0) return null;

    const cols = count === 1 ? 'grid-cols-1' : count === 3 ? 'grid-cols-3' : 'grid-cols-2';
    const shown = images.slice(0, count > 4 ? 4 : count);

    return (
        <>
            <div className={`grid ${cols} gap-1 overflow-hidden rounded-[20px]`}>
                {shown.map((url, idx) => (
                    <button
                        key={`${url}-${idx}`}
                        type="button"
                        onClick={() => setViewer(idx)}
                        className={`relative overflow-hidden bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${count === 1 ? '' : 'aspect-square'}`}
                        aria-label={`${t('chat.preview.image')} ${idx + 1}/${count}`}
                    >
                        <img src={url} alt="" loading="lazy" className={`w-full h-full object-cover transition-transform duration-300 hover:scale-[1.03] ${count === 1 ? 'max-h-72' : ''}`} />
                        {idx === 3 && count > 4 && (
                            <span className="absolute inset-0 flex items-center justify-center bg-gray-900/60 text-2xl font-bold text-white">+{count - 4}</span>
                        )}
                    </button>
                ))}
            </div>

            {viewer !== null && createPortal(
                <div className="fixed inset-0 z-toast bg-black/95 flex items-center justify-center p-4 animate-fade-in" onClick={() => setViewer(null)} role="dialog" aria-modal="true">
                    <button type="button" onClick={() => setViewer(null)} aria-label={t('modal.close')} className="absolute top-[calc(1rem+env(safe-area-inset-top,0px))] right-4 w-11 h-11 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20 transition-colors">
                        <X size={22} />
                    </button>
                    {count > 1 && (
                        <>
                            <button type="button" onClick={e => { e.stopPropagation(); setViewer((viewer - 1 + count) % count); }} className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20"><ChevronLeft size={22} /></button>
                            <button type="button" onClick={e => { e.stopPropagation(); setViewer((viewer + 1) % count); }} className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20"><ChevronRight size={22} /></button>
                        </>
                    )}
                    <img src={images[viewer]} alt="" className="max-w-full max-h-[90vh] object-contain rounded-xl shadow-2xl" onClick={e => e.stopPropagation()} />
                    {count > 1 && (
                        <span className="absolute bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs font-bold text-white">{viewer + 1} / {count}</span>
                    )}
                </div>,
                document.body,
            )}
        </>
    );
};
