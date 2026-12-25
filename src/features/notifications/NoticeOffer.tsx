import React, { useState } from 'react';
import { useCopy } from '@/i18n/useCopy';
import { notify } from '@/lib/toast';
import { AgentLine, Button } from '@/components/ui/primitives';
import { useNotices } from './useNotices';

const LATER = 'descu_notices_later', AGAIN_AFTER = 30 * 86_400_000;
const putOff = (): boolean => { try { return Date.now() - Number(localStorage.getItem(LATER)) < AGAIN_AFTER; } catch { return false; } };

/** Offered when somebody has just started to wait for an answer, not on the first visit. */
export const NoticeOffer: React.FC<{ className?: string; /** What they wait for; an answer in a chat when left out. */ ask?: string }> = ({ className = '', ask }) => {
    const c = useCopy();
    const { settings, state, turnOn } = useNotices();
    const [later, setLater] = useState(putOff);
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(false);
    if (done) return <AgentLine className={className}>{c('Listo, te avisamos aquí.', 'Done, we tell you here.', '好了，会在这里通知你。')}</AgentLine>;
    if (!settings || later || (state !== 'ask' && state !== 'off')) return null;
    return (
        <div className={`rounded-3xl bg-blush p-4 ${className}`}>
            <AgentLine>{ask ?? c('¿Te avisamos aquí cuando contesten, aunque cierres DESCU?', 'Shall we tell you here when they answer, even with DESCU closed?', '对方回复时在这里通知你？关掉 DESCU 也能收到。')}</AgentLine>
            <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" loading={busy} onClick={async () => {
                    setBusy(true);
                    try { await turnOn(); setDone(typeof Notification !== 'undefined' && Notification.permission === 'granted'); }
                    catch (error) { notify.fromError(error, c('No se pudo activar', "Couldn't turn it on", '开启失败')); }
                    setBusy(false);
                }}>{c('Sí, avísame', 'Yes, tell me', '好，通知我')}</Button>
                <Button size="sm" variant="ghost" onClick={() => { try { localStorage.setItem(LATER, String(Date.now())); } catch { /* storage blocked */ } setLater(true); }}>{c('Ahora no', 'Not now', '以后再说')}</Button>
            </div>
        </div>
    );
};
