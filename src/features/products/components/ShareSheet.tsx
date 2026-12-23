import React, { useState } from 'react';
import { Check, Facebook, Link as LinkIcon, MoreHorizontal } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { copyText } from '@/lib/clipboard';
import { notify } from '@/lib/toast';
import { Sheet } from '@/components/ui/Sheet';
import { Button, buttonClass } from '@/components/ui/primitives';

/** Share links use the production host (never capacitor://localhost inside the app). */
export const ShareSheet: React.FC<{ open: boolean; onClose: () => void; path: string; text: string }> = ({ open, onClose, path, text }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const [copied, setCopied] = useState(false);
    const url = `https://descu.ai${path}`;
    const copy = async () => {
        if (!(await copyText(url))) { notify.info(url); return; }
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
    };
    // The phone's own share menu: Messenger, WeChat, Instagram, mail…
    const more = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
        ? () => { navigator.share({ title: text, text, url }).catch(() => undefined); }
        : null;
    return (
        <Sheet open={open} onClose={onClose} variant="bottom" size="sm" title={t('product.share')} closeLabel={t('modal.close')}>
            <div className="space-y-2.5">
                <a className={buttonClass('whatsapp', 'lg', 'w-full')} href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`} target="_blank" rel="noopener noreferrer">{c('Enviar por WhatsApp', 'Send on WhatsApp', '用 WhatsApp 发送')}</a>
                <a className={buttonClass('secondary', 'lg', 'w-full')} href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer"><Facebook size={18} aria-hidden="true" />Facebook</a>
                <Button block size="lg" variant="secondary" onClick={copy} icon={copied ? <Check size={18} /> : <LinkIcon size={18} />}>{copied ? t('product.link_copied') : t('product.copy_link')}</Button>
                {more && <Button block size="lg" variant="ghost" onClick={more} icon={<MoreHorizontal size={18} />}>{c('Otras apps', 'Other apps', '其他应用')}</Button>}
            </div>
        </Sheet>
    );
};
