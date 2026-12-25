import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Share2 } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useAuth } from '@/features/auth';
import { NoticeOffer } from '@/features/notifications/NoticeOffer';
import { useRegion } from '@/contexts/RegionContext';
import { ShareSheet } from '@/features/products/components/ShareSheet';
import { Button, Field, inputClass } from '@/components/ui/primitives';
import { api } from '@/lib/api/client';
import { cameFrom } from '@/lib/cameFrom';
import { tell } from '@/lib/events';
import { notify } from '@/lib/toast';
import { track } from '@/lib/track';
import { contactOf } from '../../../api/_lib/domain/contact';
import { closeWanted, keepWanted, type MyWanted } from './myWanted';

export interface Wish { q: string; max?: number | null; page?: string | null }
const CONTACT = 'descu.wanted.contact';
const remembered = () => { try { return localStorage.getItem(CONTACT) ?? ''; } catch { return ''; } };

/** Says what somebody wants and what they can pay. No account is needed: a WhatsApp number or an e-mail is enough, and nobody else sees it. */
export const WantedForm: React.FC<{ wish: Wish; /** The town, when it is known. */ town?: string; /** On a page about one thing its name need not be asked again, only which one of them. */ fixed?: boolean; className?: string }> = ({ wish, town = '', fixed = false, className = '' }) => {
    const c = useCopy(), { language } = useLanguage(), { user } = useAuth(), { formatCurrency } = useRegion(), cache = useQueryClient();
    const [q, setQ] = useState(wish.q), [which, setWhich] = useState(''), [max, setMax] = useState(wish.max ? String(wish.max) : ''), [city, setCity] = useState(town), [contact, setContact] = useState(remembered);
    const [touchedCity, setTouchedCity] = useState(false), [busy, setBusy] = useState(false), [wrong, setWrong] = useState<'q' | 'contact' | null>(null), [done, setDone] = useState<MyWanted | null>(null), [sharing, setSharing] = useState(false);
    // The town is often known a moment later than the form.
    useEffect(() => { if (!touchedCity) setCity(town); }, [town, touchedCity]);
    useEffect(() => { setQ(wish.q); setMax(wish.max ? String(wish.max) : ''); setDone(null); }, [wish.q, wish.max]);
    const pesos = Math.round(Number(max.replace(/[^\d.]/g, ''))) || null, id = `busco-${wish.page ?? 'form'}`;

    const post = async (e: React.FormEvent) => {
        e.preventDefault();
        const thing = `${q} ${fixed ? which : ''}`.replace(/\s+/g, ' ').trim().slice(0, 80);
        if (thing.length < 2) return setWrong('q');
        if (!user && !contactOf(contact)) return setWrong('contact');
        setWrong(null);
        setBusy(true);
        try {
            const made = await api.post<{ id: string; secret: string; page: string | null }>('/api/busco', { page: wish.page ?? undefined, q: thing, max_price: pesos ?? undefined, city: city.trim() || undefined, contact: user ? undefined : contact, source: cameFrom() ?? undefined, lang: language }, { auth: 'optional' });
            const mine: MyWanted = { id: made.id, secret: made.secret, q: thing, max: pesos, city: city.trim() || null, page: made.page, at: Date.now() };
            keepWanted(mine);
            if (!user) try { localStorage.setItem(CONTACT, contact.trim()); } catch { /* asked again next time */ }
            tell('request', { side: 'usado', q: thing.toLowerCase().slice(0, 80), value: pesos ?? undefined, extra: { member: !!user, ...(made.page ? { page: made.page } : {}) } });
            track('generate_lead', { kind: 'busco', item: thing });
            void cache.invalidateQueries({ queryKey: ['page', 'busco'] });
            void cache.invalidateQueries({ queryKey: ['wanted'] });
            setDone(mine);
        } catch (err) {
            notify.fromError(err, c('No se pudo publicar. Inténtalo otra vez.', "It couldn't be posted. Please try again.", '没发出去，请再试一次。'));
        } finally {
            setBusy(false);
        }
    };
    const stop = async () => { try { await closeWanted(done!); setDone(null); void cache.invalidateQueries({ queryKey: ['page', 'busco'] }); void cache.invalidateQueries({ queryKey: ['wanted'] }); } catch (err) { notify.fromError(err, c('No se pudo quitar.', "It couldn't be removed.", '没撤下来。')); } };

    if (done) {
        const price = done.max ? formatCurrency(done.max, 'MXN') : '';
        return (
            <div className={className}>
            <section className="rounded-3xl bg-blush p-5 md:p-6" aria-live="polite">
                <p className="flex items-center gap-2 text-xl font-bold leading-snug"><Check size={22} aria-hidden="true" className="flex-shrink-0 text-brand-700" />{c('Listo, ya está publicado.', 'Done, it is posted.', '发布好了。')}</p>
                <p className="mt-2 text-[15px] leading-[22px]">{c(`Buscas ${done.q}${price && ` hasta ${price}`}${done.city ? ` en ${done.city}` : ''}. `, `You want ${done.q}${price && ` up to ${price}`}${done.city ? ` in ${done.city}` : ''}. `, `你在找${done.q}${price && `，${price} 以内`}${done.city ? `，${done.city}` : ''}。`)}{user ? c('Te aviso cuando alguien publique uno.', 'I tell you when somebody lists one.', '有人发布，我就通知你。') : c('Te escribimos cuando alguien publique uno.', 'We write to you when somebody lists one.', '有人发布，我们就联系你。')}</p>
                <p className="mt-2 text-[15px] leading-[22px] text-gray-700">{c('Mándalo también a tus grupos: así aparece más rápido.', 'Send it to your groups too: that finds one faster.', '也转发到你的群里，会更快找到。')}</p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                    <Button icon={<Share2 size={18} />} onClick={() => setSharing(true)}>{c('Compartir', 'Share', '转发')}</Button>
                    <Button variant="ghost" onClick={stop}>{c('Ya no lo busco', 'Not any more', '不找了')}</Button>
                </div>
                <ShareSheet open={sharing} onClose={() => setSharing(false)} path={`${done.page ? `/busco/${done.page}` : '/busco'}?utm_source=compartido&utm_medium=busco`} text={c(`Busco ${done.q}${price && `, hasta ${price}`}${done.city ? `, en ${done.city}` : ''}. ¿Alguien vende uno?`, `I want ${done.q}${price && `, up to ${price}`}${done.city ? `, in ${done.city}` : ''}. Is anybody selling one?`, `求购${done.q}${price && `，${price} 以内`}${done.city ? `，${done.city}` : ''}。有人卖吗？`)} />
            </section>
            {user && <NoticeOffer className="mt-3" ask={c('¿Te avisamos en este teléfono o computadora cuando aparezca uno?', 'Shall we tell you on this device when one shows up?', '有人发布时，在这台设备上通知你？')} />}
            </div>
        );
    }
    return (
        <form id="publicar" onSubmit={post} noValidate className={`scroll-mt-20 rounded-3xl bg-blush p-5 md:p-6 ${className}`}>
            <div className="grid gap-4 md:grid-cols-2">
                {!fixed && <Field label={c('¿Qué buscas?', 'What do you want?', '想买什么？')} htmlFor={`${id}-q`} error={wrong === 'q' ? c('Escribe qué buscas', 'Write what you want', '写一下想买什么') : undefined} className="md:col-span-2"><input id={`${id}-q`} className={inputClass} value={q} maxLength={80} autoComplete="off" placeholder={c('iPhone 13, bicicleta, refrigerador…', 'iPhone 13, bicycle, fridge…', 'iPhone 13、自行车、冰箱…')} onChange={e => setQ(e.target.value)} /></Field>}
                {fixed && <Field label={c('¿Cuál exactamente? (opcional)', 'Which one exactly? (optional)', '具体要哪一种？（可以不填）')} htmlFor={`${id}-which`} className="md:col-span-2"><input id={`${id}-which`} className={inputClass} value={which} maxLength={Math.max(10, 79 - q.length)} autoComplete="off" placeholder={c('Modelo, tamaño, color, para quién…', 'Model, size, colour, who it is for…', '型号、尺寸、颜色、给谁用…')} onChange={e => setWhich(e.target.value)} /></Field>}
                <Field label={c('¿Cuánto puedes pagar? (MXN)', 'How much can you pay? (MXN)', '最多出多少？（比索）')} htmlFor={`${id}-max`}><input id={`${id}-max`} className={inputClass} value={max} inputMode="numeric" maxLength={12} autoComplete="off" placeholder="6,000" onChange={e => setMax(e.target.value)} /></Field>
                <Field label={c('¿En qué ciudad?', 'In which city?', '在哪个城市？')} htmlFor={`${id}-city`}><input id={`${id}-city`} className={inputClass} value={city} maxLength={60} autoComplete="address-level2" onChange={e => { setTouchedCity(true); setCity(e.target.value); }} /></Field>
                {!user && <Field label={c('¿Dónde te avisamos?', 'Where do we tell you?', '有货怎么通知你？')} htmlFor={`${id}-contact`} className="md:col-span-2" hint={c('Tu WhatsApp o tu correo. Nadie más lo ve.', 'Your WhatsApp or e-mail. Nobody else sees it.', 'WhatsApp 号码或邮箱，别人看不到。')} error={wrong === 'contact' ? c('Escribe un WhatsApp de 10 dígitos o un correo', 'Write a WhatsApp number or an e-mail', '请填 WhatsApp 号码或邮箱') : undefined}><input id={`${id}-contact`} className={inputClass} value={contact} maxLength={120} autoComplete="tel" placeholder="55 1234 5678" onChange={e => setContact(e.target.value)} /></Field>}
            </div>
            <Button type="submit" size="lg" block loading={busy} className="mt-5 md:w-auto">{c('Publicar lo que busco', 'Post what I want', '发布求购')}</Button>
            <p className="mt-3 text-[13px] leading-[19px] text-gray-600">{c('Es gratis. Se ve qué buscas, tu presupuesto y tu ciudad, sin tu nombre. ', 'It is free. Others see what you want, your budget and your city, not your name. ', '免费。别人只看到想买什么、预算和城市，看不到你是谁。')}<Link to="/privacy-policy" className="underline underline-offset-2">{c('Privacidad', 'Privacy', '隐私')}</Link></p>
        </form>
    );
};
