import React, { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import type { BuyRequest } from '../types/admin';
import { Button, Chip, Segmented, buttonClass } from '@/components/ui/primitives';
import { sourceName } from '@/features/mayoreo/platforms';
import { tellMessage } from '@/features/wanted/tellMessage';
import { amount } from '../../../api/_lib/domain/wholesaleOrder';

const card = 'mt-4 rounded-3xl bg-white p-4 md:p-5';
type Show = 'told' | 'open' | 'all';

/** 求购: what people asked for, where they came from, and whom to tell that somebody listed one. */
export const BuyRequests: React.FC = () => {
    const lang = getAdminLang();
    const [all, setAll] = useState<BuyRequest[] | null>(null), [ready, setReady] = useState(true), [failed, setFailed] = useState(''), [show, setShow] = useState<Show>('open');
    const load = useCallback(() => { adminApi.getBuyRequests().then(r => { setAll(r.data?.requests ?? []); setReady(r.data?.ready ?? false); }, err => setFailed(getAdminErrorMessage(err, '数据没加载出来'))); }, []);
    useEffect(load, [load]);
    const due = (r: BuyRequest) => !r.member && r.status === 'open' && r.finds.some(f => !f.told);
    const waiting = useMemo(() => (all ?? []).filter(due), [all]);
    const shown = (all ?? []).filter(r => (show === 'all' ? true : show === 'open' ? r.status === 'open' : due(r)));
    const sources = useMemo(() => { const n = new Map<string, number>(); for (const r of all ?? []) n.set(r.source ?? '', (n.get(r.source ?? '') ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1]); }, [all]);
    const change = async (r: BuyRequest, what: Parameters<typeof adminApi.changeBuyRequest>[1]) => { try { await adminApi.changeBuyRequest(r.id, what); load(); } catch (err) { toast.error(getAdminErrorMessage(err, '没有保存成功')); } };
    const door = (r: BuyRequest) => { const text = tellMessage(r, r.finds.filter(f => !f.told)); return r.contact_kind === 'email' ? `mailto:${r.contact}?subject=${encodeURIComponent(`DESCU: ${r.q}`)}&body=${encodeURIComponent(text)}` : `https://wa.me/${r.contact}?text=${encodeURIComponent(text)}`; };
    return (
        <div className="mx-auto max-w-4xl pb-10">
            <h1 className="text-2xl font-bold text-gray-900">求购</h1>
            <p className="mt-2 max-w-2xl text-[15px] leading-[22px] text-gray-600">有账号的人会自动收到站内通知。没账号的人留了手机号或邮箱，有货时在这里点一下通知他。</p>
            {failed ? <section className={card} role="alert"><p className="text-[15px]">{failed}</p></section> : all === null ? <div className="mt-4 h-64 animate-pulse rounded-3xl bg-white" role="status" aria-label="加载中" /> : !ready ? <section className={card}><p className="text-[15px]">数据表还没有装好。</p></section> : (
                <>
                    {sources.length > 0 && <section className={card}><h2 className="text-base font-bold">从哪来的</h2><ul className="mt-2 flex flex-wrap gap-2">{sources.map(([from, n]) => <li key={from} className="rounded-full bg-gray-100 px-3.5 py-2 text-sm">{from ? <span data-no-translate>{sourceName(from, lang)}</span> : '直接打开，或没有记录'} <b data-no-translate>{n}</b></li>)}</ul></section>}
                    <section className={card}>
                        <Segmented<Show> className="max-w-md" label="看什么" value={show} onChange={setShow} options={[{ value: 'told', label: '等通知', badge: waiting.length }, { value: 'open', label: '在找的' }, { value: 'all', label: '全部' }]} />
                        {shown.length === 0 ? <p className="mt-4 text-[15px] text-gray-600">{show === 'told' ? '现在没有要通知的人。' : '还没有人发求购。'}</p> : (
                            <ul className="mt-2 divide-y divide-gray-200">
                                {shown.map(r => (
                                    <li key={r.id} className="py-4">
                                        <p className="flex flex-wrap items-center gap-2 text-base font-bold"><span data-no-translate>{r.q}{r.max_price ? ` ≤ $${amount(Number(r.max_price))}` : ''}</span>{r.status === 'closed' && <Chip>已结束</Chip>}{r.status === 'hidden' && <Chip tone="warning">已隐藏</Chip>}{r.member && <Chip tone="info">有账号</Chip>}</p>
                                        <p data-no-translate className="mt-0.5 text-[13px] text-gray-600">{[r.city, r.created_at.slice(0, 10), r.source && sourceName(r.source, lang), r.page && `/busco/${r.page}`, r.contact].filter(Boolean).join(' · ')}</p>
                                        {r.finds.length > 0 && <ul className="mt-2 space-y-1">{r.finds.slice(0, 5).map(f => <li key={f.id} data-no-translate className="text-sm"><a href={`/product/${f.id}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{f.title}, ${amount(f.price)}</a>{f.told ? ' ✓' : ''}</li>)}</ul>}
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            {due(r) && <a href={door(r)} target="_blank" rel="noopener noreferrer" onClick={() => { void change(r, { told: true }); }} className={buttonClass(r.contact_kind === 'email' ? 'primary' : 'whatsapp', 'sm')}>{r.contact_kind === 'email' ? '写邮件通知' : '发消息通知'}</a>}
                                            {r.status === 'open' ? <Button size="sm" variant="ghost" onClick={() => change(r, { status: 'hidden' })}>隐藏</Button> : <Button size="sm" variant="ghost" onClick={() => change(r, { status: 'open' })}>重新打开</Button>}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </>
            )}
        </div>
    );
};
