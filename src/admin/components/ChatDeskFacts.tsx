import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ChevronRight, Mail, MessageSquare, Phone } from 'lucide-react';
import { Button, Chip, Field, buttonClass, inputClass } from '@/components/ui/primitives';
import { ConfirmSheet } from '@/components/ui/Sheet';
import { invitation } from '@/features/mayoreo/chat/readyAnswers';
import { sourceName } from '@/features/mayoreo/platforms';
import { shopName, isShop } from '@/features/mayoreo/shops';
import { phoneShown } from '@/features/mayoreo/phone';
import { orderSum } from '@/features/mayoreo/reply';
import { timeAgo } from '@/lib/timeAgo';
import { amount } from '../../../api/_lib/domain/wholesaleOrder';
import { isHere, type DeskChat } from '../../../api/_lib/domain/wholesaleChat';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import type { ChatChange, WholesaleOrder } from '../types/admin';
import { CopyButton } from './CopyButton';
import { STATUS } from './WholesaleOrderDetail';

/** Whether the customer can read an answer right now, in the language of the desk. */
export const whereabouts = (c: DeskChat): { text: string; here: boolean } => {
    const lang = getAdminLang(), es = lang === 'es';
    if (isHere(c.seen_at)) return { text: es ? 'En el sitio ahora' : '正在网站上', here: true };
    if (c.seen_at) return { text: `${es ? 'Última visita: ' : '上次来网站：'}${timeAgo(c.seen_at, lang)}`, here: false };
    return { text: c.opened ? (es ? 'No está en el sitio' : '不在网站上') : es ? 'Aún no ha abierto esta conversación' : '客人还没有打开过这个对话', here: false };
};

/** "3 种商品，32 件" */
export const counted = (o: WholesaleOrder, lang: 'es' | 'zh'): string => {
    const n = o.items.length, pieces = o.items.reduce((sum, l) => sum + l.pieces, 0);
    return lang === 'es' ? `${n} ${n === 1 ? 'producto' : 'productos'}, ${pieces} ${pieces === 1 ? 'pieza' : 'piezas'}` : `${n} 种商品，${pieces} 件`;
};

/** Opens a call, a text message, WhatsApp or an e-mail on this device, with the words that bring the customer back. */
export const ContactWays: React.FC<{ chat: DeskChat; link: string }> = ({ chat: c, link }) => {
    const phone = c.contact_kind === 'whatsapp' ? c.contact : '', words = invitation(c.language, link, c.order_number), way = buttonClass('secondary', 'sm', '!px-3.5');
    if (!c.contact) return null;
    return (
        <div className="flex flex-wrap gap-2">
            {phone ? <>
                <a href={`sms:+${phone}?&body=${encodeURIComponent(words)}`} className={way}><MessageSquare size={15} />发短信</a>
                <a href={`https://wa.me/${phone}?text=${encodeURIComponent(words)}`} target="_blank" rel="noreferrer" className={buttonClass('whatsapp', 'sm', '!px-3.5')}>WhatsApp</a>
                <a href={`tel:+${phone}`} className={way}><Phone size={15} />打电话</a>
            </> : <a href={`mailto:${c.contact}?subject=${encodeURIComponent('DESCU Mayoreo')}&body=${encodeURIComponent(words)}`} className={way}><Mail size={15} />写邮件</a>}
        </div>
    );
};

/** Who the customer is, how else to reach them, and their orders. */
export const ChatDeskFacts: React.FC<{ chat: DeskChat; orders: WholesaleOrder[]; link: string; onChanged: (c: DeskChat) => void; onDeleted: (id: string) => void }> = ({ chat: c, orders, link, onChanged, onDeleted }) => {
    const lang = getAdminLang();
    const [draft, setDraft] = useState({ name: c.name, contact: c.contact_kind === 'whatsapp' ? phoneShown(c.contact) : c.contact, city: c.city, note: c.note });
    const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false);
    // What the customer leaves while this is open.
    useEffect(() => { setDraft(d => ({ ...d, contact: c.contact_kind === 'whatsapp' ? phoneShown(c.contact) : c.contact })); }, [c.contact, c.contact_kind]);
    const save = async (change: ChatChange) => {
        try { const { data } = await adminApi.changeWholesaleChat(c.id, change); if (data) onChanged(data); return true; } catch (err) { toast.error(getAdminErrorMessage(err, '没有保存成功')); return false; }
    };
    const field = (key: 'name' | 'contact' | 'city' | 'note') => ({
        value: draft[key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(d => ({ ...d, [key]: e.target.value })),
        onBlur: () => { const v = draft[key].trim(), was = key === 'contact' && c.contact_kind === 'whatsapp' ? phoneShown(c.contact) : c[key]; if (v !== was) void save({ [key]: v }); },
    });
    const at = whereabouts(c);
    return (
        <div className="space-y-5">
            <p className="flex items-center gap-2 text-[15px]"><span className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${at.here ? 'bg-green-600' : 'bg-gray-300'}`} aria-hidden="true" /><span data-no-translate>{at.text}</span></p>

            {orders.length > 0 && (
                <ul className="space-y-2">
                    {orders.map(o => {
                        const { goods, total } = orderSum(o);
                        return (
                            <li key={o.id}><Link to={`/admin/mayoreo-orders/${o.id}`} className="flex items-center gap-2 rounded-2xl border border-gray-200 p-3 hover:border-gray-400 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span data-no-translate className="text-[15px] font-bold">{o.number}</span><Chip tone={STATUS[o.status].tone}>{STATUS[o.status].name}</Chip></span><span data-no-translate className="block text-[13px] text-gray-600">{`${counted(o, lang)} · MX$${amount(o.shipping === null ? goods : total)}`}{o.shipping === null && (lang === 'es' ? ' + envío' : '，没算运费')}</span></span>
                                <ChevronRight size={17} className="flex-shrink-0 text-gray-400" aria-hidden="true" />
                            </Link></li>
                        );
                    })}
                </ul>
            )}

            <div className="space-y-4">
                <Field label="名字" htmlFor="cf-name"><input id="cf-name" autoComplete="off" maxLength={80} {...field('name')} className={inputClass} /></Field>
                <Field label="电话或邮箱" htmlFor="cf-contact"><input id="cf-contact" autoComplete="off" maxLength={120} placeholder="55 1234 5678" {...field('contact')} className={inputClass} /></Field>
                <ContactWays chat={c} link={link} />
                <div>
                    <CopyButton size="sm" text={invitation(c.language, link, c.order_number)}>复制请他回来看的话</CopyButton>
                    <p className="mt-1.5 text-[13px] leading-[19px] text-gray-500">里面有一个链接，客人在任何手机上点开都能看到这个对话，一个月有效。</p>
                </div>
                <Field label="城市" htmlFor="cf-city"><input id="cf-city" autoComplete="off" maxLength={60} {...field('city')} className={inputClass} /></Field>
                <Field label="备注" htmlFor="cf-note" hint="只有我们自己看得到。"><textarea id="cf-note" rows={2} maxLength={1000} {...field('note')} className={`${inputClass} resize-none`} /></Field>
            </div>

            <dl className="space-y-1 text-sm text-gray-600">
                {isShop(c.shop) && <div className="flex gap-1.5"><dt className="font-semibold text-gray-900">店型</dt><dd data-no-translate>{shopName(c.shop, lang)}</dd></div>}
                {c.source && <div className="flex gap-1.5"><dt className="flex-shrink-0 font-semibold text-gray-900">客户来自</dt><dd data-no-translate className="min-w-0 break-words">{sourceName(c.source, lang)}</dd></div>}
                <div className="flex gap-1.5"><dt className="font-semibold text-gray-900">客人的语言</dt><dd>{{ es: '西语', en: '英语', zh: '中文' }[c.language]}</dd></div>
            </dl>
            <p className="!mt-1 text-sm text-gray-600">{c.notices ? '他关掉页面也会收到提醒' : '他关掉页面就收不到提醒'}</p>
            <Button variant="ghost" size="sm" className="!px-0 !text-red-700" onClick={() => setAsking(true)}>删除对话</Button>
            <ConfirmSheet open={asking} onClose={() => setAsking(false)} busy={busy} destructive title="删除这个对话？" description="文字和照片都会删掉，客人那边也看不到了，不能恢复。订单不受影响。" confirmLabel="删除" cancelLabel="返回" onConfirm={async () => {
                setBusy(true);
                try { await adminApi.deleteWholesaleChat(c.id); onDeleted(c.id); } catch (err) { toast.error(getAdminErrorMessage(err, '删除失败')); } finally { setBusy(false); setAsking(false); }
            }} />
        </div>
    );
};
