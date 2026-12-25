import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLanguage } from '@/i18n';
import { useCopy } from '@/i18n/useCopy';
import { api } from '@/lib/api/client';
import { copyText } from '@/lib/clipboard';
import { isInAppBrowser, realBrowserLink } from '@/lib/inAppBrowser';
import { RichText } from '@/content/RichText';
import { Sheet } from '@/components/ui/Sheet';
import { Button, Field, buttonClass, inputClass } from '@/components/ui/primitives';
import { checkEmailCode, isNativePlatform, sendEmailCode } from '../authService';

interface LoginModalProps {
    isOpen: boolean;
    onClose: () => void;
    onLogin: () => void;
}

/** Google logo (inline so it works offline and in the app shell). */
const GoogleMark: React.FC = () => (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.1 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C41 35.3 44 30.1 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
);

/** The code by e-mail: first where to, then which. */
const EmailCode: React.FC<{ onDone: () => void }> = ({ onDone }) => {
    const c = useCopy();
    const [email, setEmail] = useState(''), [sent, setSent] = useState(false), [code, setCode] = useState(''), [busy, setBusy] = useState(false), [wrong, setWrong] = useState('');
    const act = async (work: () => Promise<void>, failed: string) => {
        setBusy(true);
        setWrong('');
        try { await work(); } catch (err) { console.warn('[auth] code:', err); setWrong(failed); } finally { setBusy(false); }
    };
    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!sent) {
            if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setWrong(c('Escribe tu correo', 'Write your e-mail', '请填邮箱'));
            void act(async () => { await sendEmailCode(email.trim()); setSent(true); }, c('No pude enviar el código. Espera un minuto e inténtalo otra vez.', "I couldn't send the code. Wait a minute and try again.", '验证码没发出去，等一分钟再试。'));
        } else void act(async () => { await checkEmailCode(email.trim(), code.replace(/\D/g, '')); onDone(); }, c('Ese código no es, o ya venció.', 'That code is wrong or has expired.', '验证码不对，或者已经过期。'));
    };
    return (
        <form onSubmit={submit} noValidate>
            {!sent ? <Field label={c('Tu correo', 'Your e-mail', '你的邮箱')} htmlFor="login-email" error={wrong || undefined}><input id="login-email" type="email" autoComplete="email" inputMode="email" className={inputClass} value={email} onChange={e => setEmail(e.target.value)} /></Field>
                : <Field label={c('Código de 6 dígitos', '6-digit code', '6 位验证码')} htmlFor="login-code" error={wrong || undefined} hint={c(`Lo mandamos a ${email.trim()}. Revisa también el correo no deseado.`, `We sent it to ${email.trim()}. Check the spam folder too.`, `已发到 ${email.trim()}，也看看垃圾邮件。`)}><input id="login-code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} className={`${inputClass} tracking-[0.3em]`} value={code} onChange={e => setCode(e.target.value)} autoFocus /></Field>}
            <Button type="submit" block size="lg" loading={busy} className="mt-3">{sent ? c('Entrar', 'Sign in', '登录') : c('Enviarme un código', 'Send me a code', '发验证码')}</Button>
            {sent && <Button block variant="ghost" className="mt-1" onClick={() => { setSent(false); setCode(''); setWrong(''); }}>{c('Usar otro correo', 'Use another e-mail', '换个邮箱')}</Button>}
        </form>
    );
};
/** Out of the small browser of Facebook and others, where Google does not work, into the real one. */
const RealBrowser: React.FC = () => {
    const c = useCopy(), link = realBrowserLink(), [copied, setCopied] = useState(false);
    const copy = async () => { if (await copyText(window.location.href)) { setCopied(true); setTimeout(() => setCopied(false), 2000); } };
    return (
        <div className="rounded-2xl bg-blush p-4">
            <p className="text-[15px] leading-[22px]">{c('Google no deja entrar desde esta app. Abre DESCU en tu navegador y entra ahí.', 'Google does not allow signing in from this app. Open DESCU in your browser and sign in there.', 'Google 不允许在这个应用里登录。请用手机浏览器打开 DESCU 再登录。')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
                {link && <a href={link} className={buttonClass('primary', 'md')}>{c('Abrir en mi navegador', 'Open in my browser', '用浏览器打开')}</a>}
                <Button variant="secondary" onClick={copy}>{copied ? c('Copiado', 'Copied', '已复制') : c('Copiar enlace', 'Copy the link', '复制链接')}</Button>
            </div>
        </div>
    );
};

export const LoginModal: React.FC<LoginModalProps> = ({ isOpen, onClose, onLogin }) => {
    const { t } = useLanguage();
    const c = useCopy();
    const [byEmail, setByEmail] = useState(false);
    const { data } = useQuery({ queryKey: ['login-ways'], staleTime: 600_000, enabled: isOpen, queryFn: () => api.get<{ email: boolean }>('/api/login-ways') });
    if (!isOpen) return null;
    const small = !isNativePlatform() && isInAppBrowser(), email = !!data?.email;
    return (
        <Sheet open={isOpen} onClose={onClose} variant="bottom" size="sm" title={t('login.required')} closeLabel={t('modal.close')}>
            <p className="text-[15px] leading-[22px] text-gray-600">{t('login.prompt')}</p>
            <div className="mt-5 space-y-3">
                {small && email && <EmailCode onDone={onClose} />}
                {small ? <RealBrowser /> : <Button block size="lg" variant="secondary" onClick={onLogin} icon={<GoogleMark />}>{t('login.google')}</Button>}
                {!small && email && (byEmail ? <EmailCode onDone={onClose} /> : <Button block size="lg" variant="ghost" onClick={() => setByEmail(true)}>{c('Entrar con un código por correo', 'Sign in with a code by e-mail', '用邮箱验证码登录')}</Button>)}
            </div>
            <p className="mt-4 text-[13px] leading-[19px] text-gray-500"><RichText onFollow={onClose}>{t('login.terms')}</RichText></p>
        </Sheet>
    );
};
