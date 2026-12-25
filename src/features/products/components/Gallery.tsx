import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';

/** Listing photos: swipe on phones, arrows and thumbnails with a mouse. Whole photos, never cropped. */
export const Gallery: React.FC<{ images: string[]; title: string; faded?: boolean; children?: React.ReactNode }> = ({ images, title, faded = false, children }) => {
    const c = useCopy();
    const track = useRef<HTMLDivElement>(null);
    const [index, setIndex] = useState(0);
    const many = images.length > 1;

    const show = (i: number) => {
        const el = track.current;
        if (!el || i < 0 || i >= images.length) return;
        el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
    };
    const arrow = 'absolute top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white text-gray-900 shadow-md transition-colors hover:bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:opacity-0 md:grid';

    return (
        <div className="min-w-0">
            <div className="relative -mx-4 overflow-hidden bg-gray-100 md:mx-0 md:rounded-[28px]">
                <div
                    ref={track}
                    tabIndex={many ? 0 : undefined}
                    role={many ? 'group' : undefined}
                    aria-label={many ? c('Fotos del artículo', 'Photos of the item', '商品照片') : undefined}
                    onScroll={e => { const el = e.currentTarget; setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))); }}
                    onKeyDown={e => { if (e.key === 'ArrowRight') { e.preventDefault(); show(index + 1); } if (e.key === 'ArrowLeft') { e.preventDefault(); show(index - 1); } }}
                    className="no-scrollbar flex h-[min(100vw,54dvh)] snap-x snap-mandatory overflow-x-auto overscroll-x-contain focus:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-brand-200 md:h-[min(640px,70dvh)]"
                >
                    {images.map((src, i) => (
                        <img
                            key={src + i}
                            src={getOptimizedImageUrl(src, 'medium')}
                            alt={many ? `${title}, ${i + 1}/${images.length}` : title}
                            loading={i === 0 ? 'eager' : 'lazy'}
                            {...(i === 0 ? { fetchpriority: 'high' } : {})}
                            className={`h-full w-full flex-shrink-0 snap-center object-contain ${faded ? 'opacity-60 grayscale' : ''}`}
                        />
                    ))}
                </div>
                {many && (
                    <>
                        <button type="button" className={`${arrow} left-3`} onClick={() => show(index - 1)} disabled={index === 0} aria-label={c('Foto anterior', 'Previous photo', '上一张')}><ChevronLeft size={22} /></button>
                        <button type="button" className={`${arrow} right-3`} onClick={() => show(index + 1)} disabled={index === images.length - 1} aria-label={c('Foto siguiente', 'Next photo', '下一张')}><ChevronRight size={22} /></button>
                        <span className="absolute bottom-3 right-3 rounded-full bg-white px-3 py-1.5 text-[13px] font-bold text-gray-900">{index + 1}/{images.length}</span>
                    </>
                )}
                {children}
            </div>
            {many && (
                <div className="no-scrollbar mt-3 hidden gap-2.5 overflow-x-auto p-1 md:flex">
                    {images.map((src, i) => (
                        <button
                            key={src + i}
                            type="button"
                            onClick={() => show(i)}
                            aria-label={`${i + 1}/${images.length}`}
                            aria-current={i === index}
                            className={`h-[72px] w-[72px] flex-shrink-0 overflow-hidden rounded-2xl border-2 bg-gray-100 transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${i === index ? 'border-gray-900' : 'border-transparent hover:border-gray-300'}`}
                        >
                            <img src={getOptimizedImageUrl(src, 'thumbnail')} alt="" loading="lazy" className="h-full w-full object-cover" />
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};
