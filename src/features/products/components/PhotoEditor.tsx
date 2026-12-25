import React, { useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { notify } from '@/lib/toast';
import { compressImage } from '@/services/utils';
import { uploadProductImage } from '@/services/supabase';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';

const MOST = 5;
const sizeOf = (file: File): Promise<{ width: number; height: number } | undefined> => new Promise(resolve => {
    const url = URL.createObjectURL(file), img = new Image();
    const done = (size?: { width: number; height: number }) => { URL.revokeObjectURL(url); resolve(size); };
    img.onload = () => done({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => done();
    img.src = url;
});

/** The photos of a listing that is already out: add, remove, or make another one the cover. */
export const PhotoEditor: React.FC<{ photos: string[]; onChange: (photos: string[]) => void; onBusy: (busy: boolean) => void }> = ({ photos, onChange, onBusy }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const input = useRef<HTMLInputElement>(null);
    const [adding, setAdding] = useState(false);

    const add = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? []).slice(0, Math.max(0, MOST - photos.length));
        e.target.value = '';
        if (files.length === 0) return;
        setAdding(true);
        onBusy(true);
        const next = [...photos];
        try {
            for (const f of files) {
                const small = await compressImage(f, 1200, 0.8, 220), url = await uploadProductImage(small, await sizeOf(small));
                if (!url) throw new Error('upload failed');
                next.push(url);
                onChange([...next]);
            }
        } catch {
            notify.error(t('toast.upload_failed'));
        } finally {
            setAdding(false);
            onBusy(false);
        }
    };
    return (
        <>
            <ul className="grid grid-cols-5 gap-2">
                {photos.map((src, i) => (
                    <li key={src} className="relative">
                        <button type="button" disabled={adding} aria-label={i === 0 ? t('modal.cover') : c('Usar como portada', 'Use as cover', '设为封面')} onClick={() => onChange([src, ...photos.filter(p => p !== src)])} className={`block aspect-square w-full overflow-hidden rounded-2xl border-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${i === 0 ? 'border-gray-900' : 'border-transparent'}`}>
                            <img src={getOptimizedImageUrl(src, 'thumbnail')} alt="" className="h-full w-full bg-gray-100 object-cover" />
                        </button>
                        {photos.length > 1 && (
                            <button type="button" disabled={adding} aria-label={c('Quitar foto', 'Remove photo', '删除照片')} onClick={() => onChange(photos.filter(p => p !== src))} className="absolute -right-1.5 -top-1.5 grid h-9 w-9 place-items-center focus:outline-none">
                                <span className="grid h-6 w-6 place-items-center rounded-full bg-gray-900 text-white"><X size={14} strokeWidth={2.5} aria-hidden="true" /></span>
                            </button>
                        )}
                    </li>
                ))}
                {photos.length < MOST && (
                    <li>
                        <button type="button" disabled={adding} aria-label={c('Agregar fotos', 'Add photos', '添加照片')} onClick={() => input.current?.click()} className={`grid aspect-square w-full place-items-center rounded-2xl bg-gray-100 text-gray-900 transition-colors hover:bg-gray-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${adding ? 'animate-pulse' : ''}`}><Plus size={22} aria-hidden="true" /></button>
                    </li>
                )}
            </ul>
            <p className="mt-2 text-[13px] text-gray-600">{c('La primera es la portada. Toca otra para ponerla primero.', 'The first one is the cover. Tap another to put it first.', '第一张是封面，点另一张可以换到最前。')}</p>
            <input ref={input} type="file" accept="image/*" multiple className="hidden" tabIndex={-1} aria-hidden="true" onChange={add} />
        </>
    );
};
