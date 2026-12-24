import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ChevronDown } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import { CopyButton } from '../components/CopyButton';
import type { WholesalePartner } from '../types/admin';
import { Button, Chip, EmptyState, Field, buttonClass, inputClass, type ChipTone } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { partnerPath } from '@/features/mayoreo/partner';
import { phoneIn } from '@/features/mayoreo/reply';
import { amount } from '../../../api/_lib/domain/wholesaleOrder';
import { BASE_URL } from '../../../api/_lib/seo/site';

const pesos = (n: number) => `MX$${amount(n)}`;
const STAGE: Record<WholesalePartner['orders'][number]['stage'], { name: string; tone: ChipTone }> = {
    open: { name: '进行中', tone: 'neutral' }, earned: { name: '可以结算', tone: 'warning' }, paid: { name: '已结算', tone: 'success' }, lost: { name: '已取消', tone: 'neutral' },
};
const cents = (n: number) => Math.round(n * 100) / 100;

/** 分销: who recommends wholesale, what they brought, and what they are owed every second Friday. */
export const WholesalePartners: React.FC = () => {
    const lang = getAdminLang();
    const [partners, setPartners] = useState<WholesalePartner[]>([]);
    const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
    const [next, setNext] = useState('');
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState('');
    const [paying, setPaying] = useState<{ partner: WholesalePartner; note: string; busy: boolean } | null>(null);
    const load = useCallback(async () => {
        try {
            const { data } = await adminApi.getWholesalePartners();
            setPartners(data?.partners ?? []);
            setNext(data?.next ?? '');
            setState(data?.ready === false ? 'missing' : 'ready');
        } catch (err) { toast.error(getAdminErrorMessage(err, '加载失败')); setState(s => (s === 'ready' ? s : 'failed')); }
    }, []);
    useEffect(() => { void load(); }, [load]);

    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        return partners.filter(p => !q || `${p.name} ${p.phone} ${p.city} ${p.code}`.toLowerCase().includes(q)).sort((a, b) => b.sums.earned - a.sums.earned || b.sums.open - a.sums.open);
    }, [partners, query]);
    const owed = cents(partners.reduce((n, p) => n + p.sums.earned, 0));
    const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(lang === 'es' ? 'es-MX' : 'zh-CN', { month: 'short', day: 'numeric' });
    const change = async (p: WholesalePartner, to: { status?: 'active' | 'paused'; note?: string }) => {
        try { await adminApi.changeWholesalePartner(p.id, to); setPartners(list => list.map(x => (x.id === p.id ? { ...x, ...to } : x))); } catch (err) { toast.error(getAdminErrorMessage(err, '操作失败')); }
    };
    const pay = async () => {
        if (!paying) return;
        setPaying({ ...paying, busy: true });
        const due = paying.partner.orders.filter(o => o.stage === 'earned');
        try {
            await adminApi.payWholesalePartner(paying.partner.id, { orders: due.map(o => o.id), amount: cents(due.reduce((n, o) => n + o.commission, 0)), note: paying.note.trim() });
            toast.success('已经记为结算');
            setPaying(null);
        } catch (err) {
            toast.error((err as { status?: number }).status === 409 ? '订单刚有变化，已经刷新，请再看一眼' : getAdminErrorMessage(err, '没有保存成功'));
            setPaying(null);
        } finally { void load(); }
    };

    return (
        <div className="mx-auto max-w-3xl pb-10">
            <h1 className="text-2xl font-bold text-gray-900">批发分销</h1>
            <p className="mt-1 text-[15px] leading-[22px] text-gray-600">有账号的人都能生成分销链接，客户通过链接下单，商品金额的 2% 归他。客户收到货、没有未解决的售后，就可以结算，每两周一次。</p>
            <a href="/mayoreo/socios" target="_blank" rel="noreferrer" className={buttonClass('ghost', 'sm', '!px-0')}>看分销商看到的页面</a>
            {state === 'loading' ? <div className="mt-4 animate-pulse space-y-3" role="status" aria-label="加载中">{[0, 1, 2].map(i => <div key={i} className="h-24 rounded-3xl bg-gray-200/60" />)}</div>
                : state === 'missing' ? <p className="mt-4 rounded-3xl bg-amber-50 p-5 text-[15px] font-medium leading-6 text-amber-900">分销的数据表还没有建好。</p>
                    : state === 'failed' ? <Button variant="secondary" className="mt-4" onClick={() => { setState('loading'); void load(); }}>重试</Button>
                        : partners.length === 0 ? <div className="mt-4 rounded-3xl bg-white p-2"><EmptyState title="还没有分销商" hint="把分销页面的链接发给有店主朋友的人，他们登录后马上能拿到自己的链接。" action={<CopyButton text={`${BASE_URL}/mayoreo/socios`}>复制分销页面的链接</CopyButton>} /></div>
                            : (
                                <>
                                    <div className="mt-3 rounded-3xl bg-white p-4 md:p-5"><p className="text-[15px] text-gray-600">现在可以结算</p><p className="text-3xl font-bold tracking-[-0.02em]">{pesos(owed)}</p><p className="mt-1 text-[13px] text-gray-500">下一个结算日：<span data-no-translate>{next && day(next)}</span></p></div>
                                    {partners.length > 5 && <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="搜姓名、电话、城市、编号" aria-label="搜姓名、电话、城市、编号" className={`${inputClass} mt-3`} />}
                                    <ul className="mt-3 divide-y divide-gray-200 rounded-3xl bg-white px-4">
                                        {shown.map(p => {
                                            const phone = phoneIn(p.phone), is = open === p.id;
                                            return (
                                                <li key={p.id} className="py-3.5">
                                                    <button type="button" aria-expanded={is} onClick={() => setOpen(is ? '' : p.id)} className="flex w-full items-center gap-3 rounded-2xl text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                                        <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span data-no-translate className="text-base font-bold">{p.name}</span>{p.status === 'paused' && <Chip tone="neutral">已暂停</Chip>}</span><span data-no-translate className="block text-[13px] text-gray-500">{[p.code, p.city, p.phone].filter(Boolean).join(' · ')}</span></span>
                                                        <span className="flex-shrink-0 text-right"><span className="block text-base font-bold">{pesos(p.sums.earned)}</span><span className="block text-[13px] text-gray-500">待结算</span></span>
                                                        <ChevronDown size={18} aria-hidden="true" className={`flex-shrink-0 text-gray-400 transition-transform ${is ? 'rotate-180' : ''}`} />
                                                    </button>
                                                    {is && (
                                                        <div className="mt-3 space-y-3">
                                                            <p className="text-[15px] text-gray-600">进行中 {pesos(p.sums.open)}，已经结过 {pesos(p.sums.paid)}，加入于 <span data-no-translate>{day(p.created_at)}</span></p>
                                                            {p.about && <p data-no-translate className="rounded-2xl bg-gray-100 px-4 py-3 text-[15px] leading-[22px]">{p.about}</p>}
                                                            {p.orders.length > 0 && <ul className="divide-y divide-gray-200 border-y border-gray-200 text-[15px]">{p.orders.map(o => <li key={o.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0"><Link data-no-translate className="font-semibold text-brand-700" to={`/admin/mayoreo-orders/${o.id}`}>{o.number}</Link><span className="block text-[13px] text-gray-500">商品 {pesos(o.goods)}，佣金 {pesos(o.commission)}</span></span><Chip tone={STAGE[o.stage].tone}>{STAGE[o.stage].name}</Chip></li>)}</ul>}
                                                            {p.payouts.length > 0 && <details className="text-[15px]"><summary className="min-h-11 cursor-pointer content-center font-semibold text-brand-700">结算过的</summary><ul className="space-y-1 text-gray-600">{p.payouts.map(x => <li key={x.id}><span data-no-translate>{day(x.at)}</span> · {pesos(x.amount)} · {x.orders.length} 单{x.note && <span data-no-translate> · {x.note}</span>}</li>)}</ul></details>}
                                                            <div className="flex flex-wrap items-center gap-2.5">
                                                                {p.sums.earned > 0 && <Button size="sm" onClick={() => setPaying({ partner: p, note: '', busy: false })}>结算 {pesos(p.sums.earned)}</Button>}
                                                                {phone && <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" className={buttonClass('whatsapp', 'sm')}>WhatsApp</a>}
                                                                <CopyButton size="sm" text={`${BASE_URL}${partnerPath(p.code)}`}>复制他的链接</CopyButton>
                                                                <Button size="sm" variant="ghost" onClick={() => change(p, { status: p.status === 'active' ? 'paused' : 'active' })}>{p.status === 'active' ? '暂停' : '恢复'}</Button>
                                                            </div>
                                                        </div>
                                                    )}
                                                </li>
                                            );
                                        })}
                                        {shown.length === 0 && <li className="py-8 text-center text-[15px] text-gray-500">没有找到</li>}
                                    </ul>
                                </>
                            )}
            <Sheet open={!!paying} variant="bottom" size="md" onClose={() => setPaying(null)} dismissible={!paying?.busy} title="结算佣金" closeLabel="关闭" footer={<Button block size="lg" loading={paying?.busy} onClick={pay}>我已经转账，记下来</Button>}>
                {paying && (
                    <div className="space-y-4 pb-4">
                        <p className="text-3xl font-bold tracking-[-0.02em]">{pesos(paying.partner.sums.earned)}</p>
                        <p className="text-[15px] leading-[22px] text-gray-600">先在银行或 WhatsApp 里把钱转给 <span data-no-translate className="font-semibold text-gray-900">{paying.partner.name}</span>，再点下面的按钮。这里只记账，不会转钱。</p>
                        <Field label="备注" htmlFor="pp-note" hint="比如转账日期或回执号。不要写账号。"><input id="pp-note" autoComplete="off" maxLength={200} value={paying.note} onChange={e => setPaying({ ...paying, note: e.target.value })} className={inputClass} /></Field>
                    </div>
                )}
            </Sheet>
        </div>
    );
};
