import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { Sheet } from '@/components/ui/Sheet';
import { Field, buttonClass, inputClass } from '@/components/ui/primitives';

/**
 * Asked before WhatsApp opens with a list. Some open it and never press send; without a number nobody could answer them.
 * The button is the link itself: browsers only open another window for a press on it.
 */
export const PhoneSheet: React.FC<{
    open: boolean; onClose: () => void;
    typed: string; onType: (text: string) => void; /** What was typed is a telephone. */ ready: boolean;
    /** WhatsApp with the message in it. */
    href: string; onSend: () => void;
}> = ({ open, onClose, typed, onType, ready, href, onSend }) => {
    const c = useCopy();
    const { t } = useLanguage();
    const [wrong, setWrong] = useState(false);
    const input = useRef<HTMLInputElement>(null), go = useRef<HTMLAnchorElement>(null);
    useEffect(() => { if (!open || ready) setWrong(false); }, [open, ready]);
    return (
        <Sheet open={open} onClose={onClose} variant="bottom" size="sm" title={c('¿A qué WhatsApp te contestamos?', 'Which WhatsApp do we answer you on?', '用哪个 WhatsApp 联系你？')} closeLabel={t('modal.close')} initialFocusRef={input}>
            <form noValidate onSubmit={e => { e.preventDefault(); go.current?.click(); }}>
                <Field
                    label={c('Tu WhatsApp', 'Your WhatsApp', '你的 WhatsApp 号码')} htmlFor="mayoreo-phone"
                    hint={c('Ahí te confirmamos existencia, envío y total de tu pedido.', 'We confirm stock, shipping and total of your order there.', '我们会在那里确认这一单的库存、运费和总价。')}
                    error={wrong ? c('Escribe los 10 dígitos de tu WhatsApp', 'Write the 10 digits of your WhatsApp number', '请填 10 位的 WhatsApp 号码') : undefined}
                >
                    <input ref={input} id="mayoreo-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={24} placeholder="55 1234 5678" aria-invalid={wrong} value={typed} onChange={e => onType(e.target.value)} className={inputClass} />
                </Field>
                <a ref={go} href={href} target="_blank" rel="noopener noreferrer" className={buttonClass('whatsapp', 'lg', 'mt-4 w-full')} onClick={e => {
                    if (ready) return onSend();
                    e.preventDefault();
                    setWrong(true);
                    input.current?.focus();
                }}>{c('Seguir a WhatsApp', 'Continue to WhatsApp', '去 WhatsApp 发送')}</a>
                <p className="mt-3 text-[13px] leading-[19px] text-gray-600">{c('Tu lista ya va escrita en el mensaje: solo toca enviar. ', 'Your list is already written in the message: just press send. ', '清单已经写在消息里，到那边按发送就行。')}<Link to="/privacy-policy" className="underline underline-offset-2">{c('Privacidad', 'Privacy', '隐私')}</Link></p>
            </form>
        </Sheet>
    );
};
