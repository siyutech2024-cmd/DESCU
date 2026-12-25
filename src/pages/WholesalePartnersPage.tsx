import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Copy, Share2 } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useRegion } from '@/contexts/RegionContext';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { notify } from '@/lib/toast';
import { track } from '@/lib/track';
import { api } from '@/lib/api/client';
import { AgentLine, Button, Field, IconButton, inputClass } from '@/components/ui/primitives';
import { ShareSheet } from '@/features/products/components/ShareSheet';
import { Questions } from '@/features/mayoreo/Questions';
import { partnerPath } from '@/features/mayoreo/partner';
import { PartnerMessages } from '@/features/mayoreo/PartnerMessages';
import { BASE_URL } from '../../api/_lib/seo/site';
import { faqSchema } from '../../api/_lib/seo/schema';
import { partnersText } from '../../api/_lib/seo/wholesaleText';
import type { OrderStatus } from '../../api/_lib/domain/wholesaleOrders';

interface Partnership {
    partner: { code: string; name: string; phone: string; city: string; about: string; status: 'active' | 'paused'; rate: number } | null;
    next: string;
    orders?: { number: string; at: string; status: OrderStatus; stage: 'open' | 'earned' | 'paid' | 'lost'; goods: number; commission: number }[];
    sums?: { open: number; earned: number; paid: number };
    payouts?: { at: string; amount: number; orders: number }[];
}
const KEY = ['mayoreo', 'partner'];

/** /mayoreo/socios: anybody with an account gets a link and 2 % of what its customers order, paid every two weeks. */
export const WholesalePartnersPage: React.FC<{ user: { id: string; name?: string | null } | null; onLogin: () => void }> = ({ user, onLogin }) => {
    const c = useCopy();
    const { language, t } = useLanguage();
    const { formatCurrency } = useRegion();
    const money = (n: number) => formatCurrency(n, 'MXN');
    const goBack = useBackNavigation('/mayoreo');
    const client = useQueryClient();
    const text = partnersText(language);
    useSEO({ title: text.title, description: text.desc, schema: [faqSchema(text.faq)] });

    const { data, isLoading, error, refetch } = useQuery<Partnership>({ queryKey: [...KEY, user?.id], queryFn: ({ signal }) => api.get<Partnership>('/api/mayoreo/partner', { auth: 'required', signal }), enabled: !!user, staleTime: 30_000 });
    const partner = data?.partner ?? null;
    const [form, setForm] = useState({ name: '', phone: '', city: '', about: '' });
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [sharing, setSharing] = useState(false);
    useEffect(() => { if (partner) setForm({ name: partner.name, phone: partner.phone, city: partner.city, about: partner.about }); else if (user?.name) setForm(f => (f.name ? f : { ...f, name: user.name! })); }, [partner, user?.name]);

    const ready = form.name.trim().length > 1 && form.phone.replace(/\D/g, '').length >= 10 && form.city.trim().length > 1;
    const join = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!ready) { notify.error(c('Escribe tu nombre, tu WhatsApp con 10 dígitos y tu ciudad.', 'Write your name, your WhatsApp number and your city.', '请填姓名、WhatsApp 号码和城市。')); return; }
        setSaving(true);
        try {
            const saved = await api.post<Partnership>('/api/mayoreo/partner', { name: form.name.trim(), phone: form.phone.trim(), city: form.city.trim(), about: form.about.trim() }, { auth: 'required' });
            if (!partner) track('sign_up', { method: 'mayoreo_socio' });
            client.setQueryData([...KEY, user?.id], saved);
            setEditing(false);
        } catch {
            notify.error(c('No se guardó. Inténtalo otra vez.', "It wasn't saved. Please try again.", '没有保存成功，请再试一次。'));
        } finally {
            setSaving(false);
        }
    };
    const link = partner ? `${BASE_URL}${partnerPath(partner.code)}` : '';
    const copy = async () => { try { await navigator.clipboard.writeText(link); notify.success(c('Enlace copiado', 'Link copied', '链接已复制')); } catch { setSharing(true); } };
    const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(language === 'en' ? 'en-US' : language === 'zh' ? 'zh-CN' : 'es-MX', { day: 'numeric', month: 'short' });
    const STAGE = {
        open: c('En camino', 'Under way', '进行中'), earned: c('Por pagar', 'To be paid', '待结算'), paid: c('Pagada', 'Paid', '已结算'), lost: c('Cancelado', 'Cancelled', '已取消'),
    };
    const field = (id: keyof typeof form, label: string, placeholder: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
        <Field label={label} htmlFor={`socio-${id}`}><input id={`socio-${id}`} value={form[id]} placeholder={placeholder} onChange={e => setForm(f => ({ ...f, [id]: e.target.value }))} className={inputClass} {...more} /></Field>
    );
    const theForm = (
        <form onSubmit={join} className="mt-5 max-w-md space-y-4">
            {field('name', c('Tu nombre', 'Your name', '姓名'), 'Laura Pérez', { autoComplete: 'name', maxLength: 80 })}
            {field('phone', c('Tu WhatsApp', 'Your WhatsApp', 'WhatsApp 号码'), '55 1234 5678', { autoComplete: 'tel', inputMode: 'tel', maxLength: 28 })}
            {field('city', c('Tu ciudad', 'Your city', '所在城市'), 'Puebla', { maxLength: 60 })}
            {field('about', c('¿A quién se lo vas a compartir? (opcional)', 'Who will you share it with? (optional)', '准备分享给谁？（可不填）'), c('Tengo un grupo de papelerías', 'I run a group of stationery shops', '我有一个文具店老板群'), { maxLength: 400 })}
            <Button type="submit" size="lg" loading={saving}>{partner ? c('Guardar', 'Save', '保存') : c('Obtener mi enlace', 'Get my link', '生成我的链接')}</Button>
            <p className="text-[13px] leading-[19px] text-gray-500">{c('Usamos tu nombre y tu WhatsApp solo para pagarte y hablar de tus pedidos.', 'We use your name and number only to pay you and to talk about your orders.', '姓名和号码只用来给你结算佣金和沟通订单。')}</p>
        </form>
    );

    return (
        <main className="mx-auto w-full min-w-0 max-w-6xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <h1 className="max-w-3xl text-[31px] font-semibold leading-[38px] tracking-[-0.015em] [text-wrap:pretty] md:text-[44px] md:leading-[52px]">{text.heading}</h1>

            {partner && !editing ? (
                <>
                    <section className="mt-5 max-w-3xl rounded-[28px] bg-blush p-5 md:p-7">
                        <AgentLine>{partner.status === 'active' ? c('Tu enlace. Lo que pidan con él cuenta para ti', 'Your link. Whatever is ordered through it counts for you', '你的专属链接，通过它下的单都算你的') : c('Tu enlace está en pausa. Escríbenos por WhatsApp', 'Your link is paused. Write to us on WhatsApp', '你的链接已暂停，请用 WhatsApp 联系我们')}</AgentLine>
                        <p className="mt-3 break-all text-[17px] font-bold leading-6">{link.replace('https://', '')}</p>
                        <div className="mt-4 flex flex-wrap gap-2.5">
                            <Button icon={<Share2 size={18} />} disabled={partner.status !== 'active'} onClick={() => setSharing(true)}>{c('Compartir', 'Share', '分享')}</Button>
                            <Button variant="secondary" icon={<Copy size={18} />} disabled={partner.status !== 'active'} onClick={copy}>{c('Copiar', 'Copy', '复制')}</Button>
                        </div>
                        <p className="mt-4 text-[13px] leading-[19px] text-gray-700">{c(`También sirve en cualquier página de mayoreo: agrega ?socio=${partner.code} al final de la dirección.`, `It works on any wholesale page too: add ?socio=${partner.code} to the end of the address.`, `任何批发页面都能用：在网址后面加上 ?socio=${partner.code}。`)}</p>
                    </section>
                    {partner.status === 'active' && <PartnerMessages code={partner.code} />}
                    <dl className="mt-8 grid max-w-3xl grid-cols-3 gap-3 text-center">
                        {([['open', c('En camino', 'Under way', '进行中')], ['earned', c('Por pagarte', 'To be paid', '待结算')], ['paid', c('Ya pagado', 'Paid', '已结算')]] as const).map(([key, label]) => (
                            <div key={key} className="rounded-3xl bg-gray-100 px-2 py-4"><dt className="text-[13px] text-gray-600">{label}</dt><dd className="mt-1 text-lg font-bold md:text-2xl">{money(data?.sums?.[key] ?? 0)}</dd></div>
                        ))}
                    </dl>
                    <p className="mt-3 max-w-3xl text-[15px] leading-[22px] text-gray-700">{c(`Próximo pago: ${day(data!.next)}. Pagamos cada dos semanas lo que ya recibió el cliente.`, `Next payment: ${day(data!.next)}. Every two weeks we pay what customers have received.`, `下次结算：${day(data!.next)}。每两周结算一次客户已经收到货的订单。`)}</p>
                    <section className="mt-8 max-w-3xl">
                        <h2 className="text-base font-bold md:text-xl">{c('Tus pedidos', 'Your orders', '你带来的订单')}</h2>
                        {(data?.orders ?? []).length === 0 ? <p className="mt-2 text-[15px] leading-[22px] text-gray-600">{c('Todavía no hay. Aparecen aquí en cuanto alguien pide con tu enlace.', 'None yet. They show up here as soon as somebody orders through your link.', '还没有。有人通过你的链接下单，就会出现在这里。')}</p> : (
                            <ul className="mt-2 border-b border-gray-200">
                                {data!.orders!.map(o => (
                                    <li key={o.number} className="flex items-center justify-between gap-3 border-t border-gray-200 py-3 text-[15px]">
                                        <span className="min-w-0"><span className="block font-semibold">{o.number}</span><span className="block text-[13px] text-gray-500">{day(o.at)} · {STAGE[o.stage]} · {money(o.goods)}</span></span>
                                        <span className={`flex-shrink-0 font-bold ${o.stage === 'lost' ? 'text-gray-400 line-through' : ''}`}>{money(o.commission)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <button type="button" onClick={() => setEditing(true)} className="mt-4 min-h-11 rounded-lg text-sm font-bold text-brand-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">{c('Cambiar mis datos', 'Change my details', '修改我的资料')}</button>
                    </section>
                </>
            ) : (
                <>
                    <p className="mt-3 max-w-2xl text-[17px] leading-[26px] text-gray-800">{text.intro}</p>
                    {!user ? <Button size="lg" className="mt-5" onClick={onLogin}>{c('Entrar para obtener mi enlace', 'Sign in to get my link', '登录并生成我的链接')}</Button>
                        : isLoading ? <div className="mt-6 h-40 max-w-md animate-pulse rounded-3xl bg-gray-100" role="status" aria-label={t('common.loading')} />
                            : error ? <div className="mt-6 max-w-md rounded-3xl bg-gray-100 p-5"><p className="text-[15px] leading-[22px]">{c('No pude cargar tus datos.', "I couldn't load your details.", '没有加载出来。')}</p><Button size="sm" variant="secondary" className="mt-3" onClick={() => refetch()}>{c('Reintentar', 'Retry', '重试')}</Button></div>
                                : theForm}
                    {!partner && <PartnerMessages code={null} />}
                </>
            )}
            <Questions faq={text.faq} />
            <ShareSheet open={sharing} onClose={() => setSharing(false)} path={partner ? partnerPath(partner.code) : '/mayoreo'} text={c('Mayoreo para tu tienda: miles de productos, se pide por WhatsApp', 'Wholesale for your shop: thousands of products, order on WhatsApp', '小店批发进货：上万种商品，用 WhatsApp 下单')} />
        </main>
    );
};
