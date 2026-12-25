import React, { useState } from 'react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { notify } from '@/lib/toast';
import { Switch } from '@/components/ui/primitives';
import { useNotices } from './useNotices';

const Row: React.FC<{ id: string; title: string; hint: string; on?: boolean; busy?: boolean; onChange?: (on: boolean) => void }> = ({ id, title, hint, on, busy, onChange }) => (
    <div className="flex min-h-16 items-center gap-3 border-t border-gray-200 py-2.5">
        <span className="min-w-0 flex-1">
            <span id={id} className="block text-[15px] font-semibold">{title}</span>
            <span className="block text-[13px] leading-[18px] text-gray-600">{hint}</span>
        </span>
        {onChange && <Switch on={!!on} onChange={onChange} labelledBy={id} disabled={busy} />}
    </div>
);

/** In the profile: what the person hears about, and where. */
export const NoticeSwitches: React.FC = () => {
    const c = useCopy();
    const { t } = useLanguage();
    const { settings, state, change, turnOn, turnOff } = useNotices();
    const [busy, setBusy] = useState(false);
    if (!settings) return null;
    const run = async (what: () => Promise<unknown>) => {
        setBusy(true);
        try { await what(); } catch (error) { notify.fromError(error, t('toast.action_failed')); }
        setBusy(false);
    };
    const nothing = !settings.canMail && (state === 'none' || state === null);
    return (
        <section className="mt-9">
            <h2 className="mb-3 text-base font-bold">{c('Avisos', 'Notices', '通知')}</h2>
            <div className="border-b border-gray-200">
                {nothing && <Row id="notice-none" title={c('Solo dentro de DESCU', 'Only inside DESCU', '只在 DESCU 里')} hint={c('Este navegador no puede mostrar avisos.', 'This browser cannot show notices.', '这个浏览器不能显示通知。')} />}
                {(state === 'on' || state === 'off' || state === 'ask') && (
                    <Row id="notice-here" title={c('En este navegador', 'In this browser', '在这个浏览器')} hint={c('Mensajes, ofertas y pedidos, aunque cierres DESCU.', 'Messages, offers and orders, even with DESCU closed.', '消息、出价和订单，关掉 DESCU 也能收到。')} on={state === 'on' && settings.push} busy={busy} onChange={on => void run(on ? turnOn : turnOff)} />
                )}
                {state === 'blocked' && <Row id="notice-blocked" title={c('En este navegador', 'In this browser', '在这个浏览器')} hint={c('Los bloqueaste. Actívalos en los permisos del sitio, junto a la dirección.', 'You blocked them. Turn them on in the site permissions, next to the address.', '你之前禁止了通知。请在地址栏旁边的网站权限里打开。')} />}
                {settings.canMail && <Row id="notice-mail" title={c('Por correo', 'By e-mail', '邮件')} hint={c('Pagos, pedidos y mensajes que no has leído.', 'Payments, orders and messages you have not read.', '付款、订单和没看的消息。')} on={settings.email} busy={busy} onChange={on => void run(() => change({ email: on }))} />}
            </div>
        </section>
    );
};
