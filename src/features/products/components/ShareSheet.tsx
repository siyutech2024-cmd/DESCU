import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Check, Download, Facebook, Link as LinkIcon, MoreHorizontal, Send } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { copyText } from '@/lib/clipboard';
import { notify } from '@/lib/toast';
import { API_BASE_URL } from '@/services/apiConfig';
import { Sheet } from '@/components/ui/Sheet';
import { Button, buttonClass } from '@/components/ui/primitives';

/** Share links use the production host (never capacitor://localhost inside the app). */
const SITE = 'https://descu.ai';
const canSendFile = (file: File): boolean => {
    try { return typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }); } catch { return false; }
};

/**
 * `picture`: the address of an image with photo, price and a code to scan (api/_lib/services/listingPicture.ts), for wherever a link
 * shows no preview: a story on Instagram, WeChat.
 */
export const ShareSheet: React.FC<{ open: boolean; onClose: () => void; path: string; text: string; picture?: string }> = ({ open, onClose, path, text, picture: name }) => {
    const picture = name && `${API_BASE_URL}${name}`;
    const c = useCopy();
    const { t } = useLanguage();
    const [copied, setCopied] = useState(false);
    const [shown, setShown] = useState<'loading' | 'ready' | 'failed'>('loading');
    // Fetched ahead: iPhones only open their menu within a moment of the tap.
    const file = useRef<File | null>(null);
    const [sendable, setSendable] = useState(false);
    const url = `${SITE}${path}`;

    useEffect(() => {
        if (!open || !picture) return;
        let alive = true;
        setShown('loading');
        file.current = null;
        setSendable(false);
        // The app has no way to hand a file to another app yet; there the picture can be opened and kept.
        if (!Capacitor.isNativePlatform()) {
            fetch(picture).then(r => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then(blob => {
                if (!alive) return;
                file.current = new File([blob], 'descu.jpg', { type: 'image/jpeg' });
                setSendable(canSendFile(file.current));
            }).catch(() => undefined);
        }
        return () => { alive = false; };
    }, [open, picture]);

    const copy = async () => {
        if (!(await copyText(url))) { notify.info(url); return; }
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
    };
    const send = () => { if (file.current) navigator.share({ files: [file.current], text: `${text}\n${url}` }).catch(() => undefined); };
    const keep = () => {
        const href = file.current ? URL.createObjectURL(file.current) : `${SITE}${name}`;
        const a = document.createElement('a');
        a.href = href; a.download = 'descu.jpg'; a.target = '_blank'; a.rel = 'noopener';
        document.body.appendChild(a); a.click(); a.remove();
        if (file.current) setTimeout(() => URL.revokeObjectURL(href), 10_000);
    };
    // The phone's own share menu, for the link: Messenger, Instagram, mail…
    const more = typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? () => { navigator.share({ title: text, text, url }).catch(() => undefined); } : null;
    const withPicture = !!picture && shown !== 'failed';

    return (
        <Sheet open={open} onClose={onClose} variant="bottom" size="sm" title={t('product.share')} closeLabel={t('modal.close')}>
            <div className="space-y-2.5">
                {withPicture && (
                    <>
                        <div className="mx-auto mb-1 w-[min(62vw,240px)] overflow-hidden rounded-[20px] border border-gray-200 bg-gray-100" style={{ aspectRatio: '4 / 5' }}>
                            <img src={picture} alt={c('Imagen con foto, precio y código para abrirlo', 'Picture with photo, price and a code to open it', '带照片、价格和二维码的图片')} onLoad={() => setShown('ready')} onError={() => setShown('failed')} className={`h-full w-full object-cover transition-opacity ${shown === 'ready' ? '' : 'opacity-0'}`} />
                        </div>
                        <Button block size="lg" icon={sendable ? <Send size={18} /> : <Download size={18} />} disabled={shown !== 'ready'} onClick={sendable ? send : keep}>{sendable ? c('Enviar esta imagen', 'Send this picture', '发送这张图') : c('Guardar esta imagen', 'Save this picture', '保存这张图')}</Button>
                    </>
                )}
                <a className={buttonClass('whatsapp', 'lg', 'w-full')} href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`} target="_blank" rel="noopener noreferrer">{c('Enviar enlace por WhatsApp', 'Send the link on WhatsApp', '用 WhatsApp 发链接')}</a>
                <div className="grid grid-cols-2 gap-2.5">
                    <a className={buttonClass('secondary', 'lg', '!px-3')} href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer"><Facebook size={18} aria-hidden="true" />Facebook</a>
                    <Button size="lg" variant="secondary" className="!px-3" onClick={copy} icon={copied ? <Check size={18} /> : <LinkIcon size={18} />}>{copied ? t('product.link_copied') : t('product.copy_link')}</Button>
                </div>
                {more && <Button block size="md" variant="ghost" onClick={more} icon={<MoreHorizontal size={18} />}>{c('Otras apps', 'Other apps', '其他应用')}</Button>}
                {withPicture && <p className="text-center text-[13px] leading-[19px] text-gray-600">{c('La imagen sirve para historias y grupos: escanean el código y lo abren.', 'The picture works in stories and groups: they scan the code to open it.', '发微信、朋友圈、Instagram 都有图，扫码就打开。')}</p>}
            </div>
        </Sheet>
    );
};
