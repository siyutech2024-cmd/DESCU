import React, { useEffect, useRef, useState } from 'react';
import { X, Image as ImageIcon, Camera, Send, Plus } from 'lucide-react';
import { supabase } from '@/services/supabase';
import { uploadChatImage, compressImage } from '@/services/chatImageUpload';
import { sendRichMessage } from '@/services/chatService';
import { useLanguage } from '@/i18n';
import { notify } from '@/lib/toast';
import { useCamera } from '@/lib/useCamera';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/primitives';

interface ImageSenderProps {
    open: boolean;
    conversationId: string;
    onSent?: () => void;
    onClose: () => void;
}

const MAX_IMAGES = 5;

/** Bottom sheet to pick up to five photos and send them as one message. */
export const ImageSender: React.FC<ImageSenderProps> = ({ open, conversationId, onSent, onClose }) => {
    const { t } = useLanguage();
    const [files, setFiles] = useState<File[]>([]);
    const [previews, setPreviews] = useState<string[]>([]);
    const [progress, setProgress] = useState<number | null>(null);
    const galleryRef = useRef<HTMLInputElement>(null);
    const cameraRef = useRef<HTMLInputElement>(null);
    const openCamera = useCamera();

    // Object URLs are revoked whenever the preview set changes or the sheet unmounts.
    useEffect(() => () => { previews.forEach(u => URL.revokeObjectURL(u)); }, [previews]);

    const addFiles = (list: FileList | null) => {
        if (!list) return;
        const next = [...files, ...Array.from(list)].slice(0, MAX_IMAGES);
        setFiles(next);
        setPreviews(next.map(f => URL.createObjectURL(f)));
    };
    const removeAt = (i: number) => {
        const next = files.filter((_, idx) => idx !== i);
        setFiles(next);
        setPreviews(next.map(f => URL.createObjectURL(f)));
    };
    const reset = () => { setFiles([]); setPreviews([]); setProgress(null); };
    const close = () => { if (progress !== null) return; reset(); onClose(); };

    const send = async () => {
        if (files.length === 0) return;
        setProgress(0);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) { notify.error(t('image.login_first')); return; }
            const urls: string[] = [];
            for (let i = 0; i < files.length; i++) {
                const compressed = await compressImage(files[i]);
                const result = await uploadChatImage(compressed, session.user.id);
                urls.push(result.url);
                setProgress(Math.round(((i + 1) / files.length) * 100));
            }
            await sendRichMessage(conversationId, 'images', { images: urls }, `${t('image.shared').replace('{0}', String(urls.length))}`);
            reset();
            onSent?.();
        } catch {
            notify.error(t('image.send_failed'));
        } finally {
            setProgress(null);
        }
    };

    const uploading = progress !== null;

    return (
        <Sheet
            open={open}
            onClose={close}
            variant="bottom"
            title={t('image.title')}
            closeLabel={t('modal.close')}
            dismissible={!uploading}
            footer={
                <Button block size="lg" onClick={send} disabled={files.length === 0} loading={uploading} icon={<Send size={18} />}>
                    {uploading ? t('image.uploading').replace('{0}', String(progress)) : files.length === 0 ? t('image.title') : t('image.send').replace('{0}', String(files.length))}
                </Button>
            }
        >
            <input ref={galleryRef} type="file" accept="image/*" multiple hidden onChange={e => { addFiles(e.target.files); e.target.value = ''; }} />
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={e => { addFiles(e.target.files); e.target.value = ''; }} />

            <div className="space-y-4 pb-2">
                {files.length === 0 ? (
                    <div className="grid grid-cols-2 gap-3">
                        <button type="button" onClick={() => galleryRef.current?.click()} className="flex flex-col items-center justify-center gap-2 rounded-3xl bg-gray-100 py-8 text-gray-900 transition-colors hover:bg-gray-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                            <ImageIcon size={26} /><span className="text-sm font-bold">{t('image.from_gallery')}</span>
                        </button>
                        <button type="button" onClick={() => openCamera(cameraRef.current)} className="flex flex-col items-center justify-center gap-2 rounded-3xl bg-gray-100 py-8 text-gray-900 transition-colors hover:bg-gray-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                            <Camera size={26} /><span className="text-sm font-bold">{t('image.take_photo')}</span>
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-3 gap-2">
                        {previews.map((url, i) => (
                            <div key={url} className="relative aspect-square overflow-hidden rounded-2xl bg-gray-100">
                                <img src={url} alt="" className="w-full h-full object-cover" />
                                {!uploading && (
                                    <button type="button" onClick={() => removeAt(i)} aria-label={t('chat.delete')} className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-gray-900 text-white">
                                        <X size={14} />
                                    </button>
                                )}
                            </div>
                        ))}
                        {files.length < MAX_IMAGES && !uploading && (
                            <button type="button" onClick={() => galleryRef.current?.click()} className="flex aspect-square items-center justify-center rounded-2xl bg-gray-100 text-gray-900 transition-colors hover:bg-gray-200" aria-label={t('image.from_gallery')}>
                                <Plus size={24} />
                            </button>
                        )}
                    </div>
                )}

                {uploading && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                        <div className="h-full bg-brand-600 transition-all duration-300" style={{ width: `${progress}%` }} />
                    </div>
                )}

                <p className="text-center text-[13px] text-gray-500">{files.length > 0 ? t('image.count').replace('{0}', String(files.length)) : t('image.tip')}</p>
            </div>
        </Sheet>
    );
};
