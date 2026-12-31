import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import { CopyButton } from './CopyButton';
import type { WholesaleOrder, WholesaleOrderChange, WholesaleProduct } from '../types/admin';
import { sourceName } from '@/features/mayoreo/platforms';
import { buyingList, customerReply, issueReply, leavesBy, packs, phoneIn } from '@/features/mayoreo/reply';
import { SmallPicture } from '@/features/mayoreo/ProductPicture';
import { shopName } from '@/features/mayoreo/shops';
import { Button, Chip, ChoiceChip, Field, IconButton, Switch, buttonClass, inputClass, type ChipTone } from '@/components/ui/primitives';
import { ConfirmSheet, Sheet } from '@/components/ui/Sheet';
import { WHOLESALE_SHIPPING, amount, parcelsFor, unitPrice, type WholesaleProduct as Goods } from '../../../api/_lib/domain/wholesaleOrder';
import { commissionOf, sums, type Issue, type OrderLine, type OrderStatus, type Parcel, type Payment } from '../../../api/_lib/domain/wholesaleOrders';

const pesos = (n: number) => `${n < 0 ? '-' : ''}MX$${amount(Math.abs(n))}`;
const typedNumber = (v: string) => v.replace(/[^\d.]/g, '').slice(0, 10);
const newId = () => Math.random().toString(36).slice(2, 10);

export const STATUS: Record<OrderStatus, { name: string; tone: ChipTone }> = {
    new: { name: '新订单', tone: 'brand' }, confirmed: { name: '等付款', tone: 'warning' }, paid: { name: '待发货', tone: 'info' }, shipped: { name: '已发货', tone: 'info' },
    done: { name: '已完成', tone: 'success' }, cancelled: { name: '已取消', tone: 'neutral' }, replaced: { name: '客户改单了', tone: 'neutral' },
};
/** The one thing to do next. */
const NEXT: Partial<Record<OrderStatus, { to: Exclude<OrderStatus, 'replaced'>; action: string; hint: string }>> = {
    new: { to: 'confirmed', action: '货和运费都确认了', hint: '先把采购单发给供应商问有没有货，没货的在下面关掉。看好每个仓库几个包裹、运费多少，再把回复发给客户。' },
    confirmed: { to: 'paid', action: '已经收齐货款', hint: '客户答应后，你自己把收款账号发给他。收到钱就在下面记一笔。' },
    paid: { to: 'shipped', action: '已经全部发货', hint: '向供应商采购，买好的仓库打勾。寄出后填上快递和单号，把回复发给客户。' },
    shipped: { to: 'done', action: '客户都收到了', hint: '客户说收到了，就可以结束这个订单。少货或破损记在下面的售后里。' },
};
const METHODS: Record<Payment['method'], string> = { transfer: '转账', cash: '现金或便利店', card: '刷卡', other: '其他' };
const KINDS: Record<Issue['kind'], string> = { missing: '少货', broken: '破损', wrong: '发错', other: '其他' };
const SOLVES: Record<NonNullable<Issue['solution']>, string> = { resend: '补发', refund: '退款', credit: '下单抵扣' };

export const about = (o: WholesaleOrder, lang: 'es' | 'zh') => [o.shop && shopName(o.shop, lang), o.city].filter(Boolean).join(' · ');
/** Until when it has to leave, and whether that is over. */
export const deadline = (o: WholesaleOrder): { day: string; late: boolean } | null => {
    const by = o.status === 'paid' ? leavesBy(o) : null;
    return by && { day: by.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }), late: Date.now() > by.getTime() };
};
export const openIssues = (o: WholesaleOrder) => (o.issues ?? []).filter(i => !i.solved_at).length;

const Section: React.FC<{ title?: string; action?: React.ReactNode; children: React.ReactNode }> = ({ title, action, children }) => (
    <section className="mt-4 rounded-3xl bg-white p-4 md:p-5">
        {title && <div className="mb-2 flex min-h-11 items-center justify-between gap-3"><h2 className="text-base font-bold">{title}</h2>{action}</div>}
        {children}
    </section>
);

/** Quantities and agreed prices, products added and taken off: saved in one go. */
const LinesSheet: React.FC<{ order: WholesaleOrder; products: Map<string, WholesaleProduct>; busy: boolean; onSave: (lines: NonNullable<WholesaleOrderChange['lines']>) => Promise<boolean>; onClose: () => void }> = ({ order, products, busy, onSave, onClose }) => {
    const lang = getAdminLang();
    const [lines, setLines] = useState(() => order.items.map(l => ({ ...l, typed: String(l.pieces), price: String(l.unit_price) })));
    const [known, setKnown] = useState(products);
    const [word, setWord] = useState('');
    const [found, setFound] = useState<WholesaleProduct[]>([]);
    useEffect(() => {
        const q = word.trim();
        if (q.length < 2) { setFound([]); return; }
        const wait = setTimeout(() => { adminApi.getWholesale({ q, show: 'active' }).then(({ data }) => setFound((data?.products ?? []).slice(0, 8)), () => setFound([])); }, 300);
        return () => clearTimeout(wait);
    }, [word]);
    const add = (p: WholesaleProduct) => {
        const pieces = p.tiers[0]?.min ?? 1, price = p.tiers[0]?.price ?? 0;
        setKnown(now => new Map(now).set(p.code, p));
        setLines(now => (now.some(l => l.code === p.code) ? now : [...now, { code: p.code, title_es: p.title_es, title_zh: p.title_zh, pieces, unit_price: price, total: pieces * price, depot: p.depot ?? null, typed: String(pieces), price: String(price) }]));
        setWord('');
        setFound([]);
    };
    const change = (code: string, typed: string) => setLines(now => now.map(l => {
        if (l.code !== code) return l;
        // Another quantity may reach another price, unless one was agreed by hand.
        const p = known.get(code) as unknown as Goods | undefined, was = Number(l.typed), agreed = p && was > 0 ? Number(l.price) !== unitPrice(p, was) : true;
        return { ...l, typed, price: p && !agreed && Number(typed) > 0 ? String(unitPrice(p, Number(typed))) : l.price };
    }));
    const wrong = lines.some(l => !(Number(l.typed) > 0) || !(Number(l.price) > 0));
    const total = lines.reduce((n, l) => n + (l.missing ? 0 : Number(l.typed) * Number(l.price)), 0);
    return (
        <Sheet open variant="bottom" size="md" onClose={onClose} title="改清单" closeLabel="关闭" footer={<Button block size="lg" loading={busy} disabled={wrong || lines.length === 0} onClick={async () => { if (await onSave(lines.map(l => ({ code: l.code, pieces: Number(l.typed), unit_price: Number(l.price), ...(l.missing ? { missing: true } : {}) })))) onClose(); }}>{`保存，商品共 ${pesos(Math.round(total * 100) / 100)}`}</Button>}>
            <div className="pb-4">
                <ul className="border-b border-gray-200">
                    {lines.map(l => (
                        <li key={l.code} className="border-t border-gray-200 py-3">
                            <div className="flex items-start justify-between gap-2"><p data-no-translate className="min-w-0 flex-1 text-[15px] font-semibold leading-5">{lang === 'es' ? l.title_es : l.title_zh || l.title_es} <span className="font-normal text-gray-500">{l.code}</span></p><IconButton aria-label="去掉" onClick={() => setLines(now => now.filter(x => x.code !== l.code))}><Trash2 size={18} /></IconButton></div>
                            <div className="mt-1 grid grid-cols-2 gap-2.5">
                                <label className="relative block"><input inputMode="numeric" autoComplete="off" aria-label="数量" value={l.typed} onChange={e => change(l.code, e.target.value.replace(/\D/g, '').slice(0, 7))} className={`${inputClass} !pr-12 text-right font-semibold`} /><span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[15px] text-gray-500">件</span></label>
                                <label className="relative block"><span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-gray-500">MX$</span><input inputMode="decimal" autoComplete="off" aria-label="单价" value={l.price} onChange={e => setLines(now => now.map(x => (x.code === l.code ? { ...x, price: typedNumber(e.target.value) } : x)))} className={`${inputClass} !pl-14 text-right font-semibold`} /></label>
                            </div>
                        </li>
                    ))}
                </ul>
                <Field className="mt-5" label="加商品" htmlFor="ol-add" hint="搜名称、编号或货号"><input id="ol-add" type="search" autoComplete="off" value={word} onChange={e => setWord(e.target.value)} className={inputClass} /></Field>
                <ul className="mt-2">{found.map(p => <li key={p.id}><button type="button" onClick={() => add(p)} className="flex w-full items-center gap-3 rounded-2xl py-2 text-left hover:bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><span className="block h-12 w-12 flex-shrink-0 overflow-hidden rounded-xl bg-gray-100">{p.images[0] && <SmallPicture src={p.images[0]} className="h-full w-full object-cover" />}</span><span data-no-translate className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{lang === 'es' ? p.title_es : p.title_zh || p.title_es}</span><span className="block text-[13px] text-gray-500">{p.code} · {p.tiers[0]?.min}+ {pesos(p.tiers[0]?.price ?? 0)}</span></span><Plus size={18} /></button></li>)}</ul>
            </div>
        </Sheet>
    );
};

const PaymentSheet: React.FC<{ due: number; busy: boolean; onSave: (p: Payment) => Promise<boolean>; onClose: () => void }> = ({ due, busy, onSave, onClose }) => {
    const [sum, setSum] = useState(due > 0 ? String(due) : ''), [method, setMethod] = useState<Payment['method']>('transfer'), [note, setNote] = useState('');
    return (
        <Sheet open variant="bottom" size="md" onClose={onClose} title="记一笔收款" closeLabel="关闭" footer={<Button block size="lg" loading={busy} disabled={!(Number(sum) > 0)} onClick={async () => { if (await onSave({ id: newId(), amount: Number(sum), method, note: note.trim(), at: new Date().toISOString() })) onClose(); }}>保存</Button>}>
            <div className="space-y-5 pb-4">
                <Field label="收到多少" htmlFor="op-sum"><input id="op-sum" inputMode="decimal" autoComplete="off" value={sum} onChange={e => setSum(typedNumber(e.target.value))} className={inputClass} /></Field>
                <div className="flex flex-wrap gap-2">{(Object.keys(METHODS) as Payment['method'][]).map(m => <ChoiceChip key={m} selected={method === m} onClick={() => setMethod(m)}>{METHODS[m]}</ChoiceChip>)}</div>
                <Field label="备注" htmlFor="op-note" hint="比如转账人姓名。不要写账号或卡号。"><input id="op-note" autoComplete="off" maxLength={200} value={note} onChange={e => setNote(e.target.value)} className={inputClass} /></Field>
            </div>
        </Sheet>
    );
};

const IssueSheet: React.FC<{ order: WholesaleOrder; issue: Issue | null; busy: boolean; onSave: (i: Issue) => Promise<boolean>; onClose: () => void }> = ({ order, issue, busy, onSave, onClose }) => {
    const lang = getAdminLang();
    const [i, setI] = useState<Issue>(issue ?? { id: newId(), code: order.items.length === 1 ? order.items[0].code : null, pieces: 0, kind: 'missing', solution: null, amount: 0, note: '', at: new Date().toISOString(), solved_at: null });
    const [typed, setTyped] = useState({ pieces: i.pieces ? String(i.pieces) : '', amount: i.amount ? String(i.amount) : '' });
    const set = (code: string | null, pieces: string) => { const l = order.items.find(x => x.code === code); setI(now => ({ ...now, code })); setTyped({ pieces, amount: l && Number(pieces) > 0 ? String(Math.round(l.unit_price * Number(pieces) * 100) / 100) : typed.amount }); };
    const ready: Issue = { ...i, pieces: Number(typed.pieces) || 0, amount: Number(typed.amount) || 0, note: i.note.trim() };
    return (
        <Sheet open variant="bottom" size="md" onClose={onClose} title="售后" closeLabel="关闭" footer={<div className="flex gap-2.5"><Button size="lg" variant="secondary" className="flex-1" loading={busy} onClick={async () => { if (await onSave({ ...ready, solved_at: null })) onClose(); }}>先记下</Button><Button size="lg" className="flex-1" loading={busy} disabled={!i.solution} onClick={async () => { if (await onSave({ ...ready, solved_at: new Date().toISOString() })) onClose(); }}>已经解决</Button></div>}>
            <div className="space-y-5 pb-4">
                <div className="flex flex-wrap gap-2">{(Object.keys(KINDS) as Issue['kind'][]).map(k => <ChoiceChip key={k} selected={i.kind === k} onClick={() => setI(now => ({ ...now, kind: k }))}>{KINDS[k]}</ChoiceChip>)}</div>
                <Field label="哪件商品" htmlFor="oi-code"><select id="oi-code" value={i.code ?? ''} onChange={e => set(e.target.value || null, typed.pieces)} className={inputClass}><option value="">不只一件，写在备注里</option>{order.items.map(l => <option key={l.code} value={l.code} data-no-translate>{l.code} {lang === 'es' ? l.title_es : l.title_zh || l.title_es}</option>)}</select></Field>
                <div className="grid grid-cols-2 gap-2.5">
                    <Field label="多少件" htmlFor="oi-pieces"><input id="oi-pieces" inputMode="numeric" autoComplete="off" value={typed.pieces} onChange={e => set(i.code, e.target.value.replace(/\D/g, '').slice(0, 7))} className={inputClass} /></Field>
                    <Field label="值多少钱" htmlFor="oi-sum"><input id="oi-sum" inputMode="decimal" autoComplete="off" value={typed.amount} onChange={e => setTyped(now => ({ ...now, amount: typedNumber(e.target.value) }))} className={inputClass} /></Field>
                </div>
                <div><p className="mb-2 text-sm font-semibold">怎么解决</p><div className="flex flex-wrap gap-2">{(Object.keys(SOLVES) as NonNullable<Issue['solution']>[]).map(s => <ChoiceChip key={s} selected={i.solution === s} onClick={() => setI(now => ({ ...now, solution: now.solution === s ? null : s }))}>{SOLVES[s]}</ChoiceChip>)}</div></div>
                <Field label="备注" htmlFor="oi-note"><textarea id="oi-note" rows={2} maxLength={500} value={i.note} onChange={e => setI(now => ({ ...now, note: e.target.value }))} className={`${inputClass} resize-none`} /></Field>
                <CopyButton text={issueReply(order, ready)}>复制给客户的回复</CopyButton>
            </div>
        </Sheet>
    );
};

/** One order from top to bottom: who, what, how much, and the next thing to do. */
export const WholesaleOrderDetail: React.FC<{
    order: WholesaleOrder; products: Map<string, WholesaleProduct>; onChanged: (o: WholesaleOrder) => void; onStock: (p: WholesaleProduct, in_stock: boolean) => void; onDeleted: (id: string) => void; onReload: () => void; onBack: () => void;
}> = ({ order: o, products, onChanged, onStock, onDeleted, onReload, onBack }) => {
    const lang = getAdminLang();
    const [draft, setDraft] = useState({ customer: o.customer, address: o.address ?? '', shipping: o.shipping === null ? '' : String(o.shipping), adjust: o.adjust ? String(Math.abs(o.adjust)) : '', note: o.note, partner: o.partner ?? '' });
    const [more, setMore] = useState((o.adjust ?? 0) > 0);
    const [parcels, setParcels] = useState<Parcel[]>(o.parcels ?? []);
    const [busy, setBusy] = useState(false);
    const [open, setOpen] = useState<'lines' | 'payment' | 'cancel' | 'delete' | 'unpaid' | null>(null);
    const [issue, setIssue] = useState<Issue | 'new' | null>(null);

    // One change after the other: leaving a field and pressing a button right after it are two, and the second has to know the first.
    const seen = useRef(o.updated_at), turn = useRef<Promise<unknown>>(Promise.resolve());
    useEffect(() => { seen.current = o.updated_at; }, [o.updated_at]);
    const save = (change: WholesaleOrderChange): Promise<boolean> => {
        const mine = turn.current.then(() => saveNow(change));
        turn.current = mine;
        return mine;
    };
    const saveNow = async (change: WholesaleOrderChange): Promise<boolean> => {
        setBusy(true);
        try {
            const { data } = await adminApi.updateWholesaleOrder(o.id, { ...change, seen: seen.current });
            if (data) { seen.current = data.updated_at; onChanged(data); }
            return true;
        } catch (err) {
            if ((err as { status?: number }).status === 409) { toast.error('别人刚改过这个订单，已经换成最新的，请再试一次'); onReload(); } else toast.error(getAdminErrorMessage(err, '没有保存成功'));
            return false;
        } finally {
            setBusy(false);
        }
    };
    const field = (name: 'customer' | 'address' | 'note') => ({
        value: draft[name],
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(d => ({ ...d, [name]: e.target.value })),
        onBlur: () => { if (draft[name].trim() !== (o[name] ?? '')) void save({ [name]: draft[name] }); },
    });

    const there = o.items.filter(l => !l.missing), s = sums(o), working = !['done', 'cancelled', 'replaced'].includes(o.status);
    /** Each warehouse sends its own parcels: how many the goods fill, until somebody has counted them. */
    const depots = useMemo(() => [...new Set(o.items.map(l => l.depot ?? ''))].map(depot => {
        const own = o.items.filter(l => (l.depot ?? '') === depot), alive = own.filter(l => !l.missing);
        const goods = alive.map(l => products.get(l.code)).filter((p): p is WholesaleProduct => !!p) as unknown as Goods[];
        const least = alive.length === 0 ? 0 : goods.length === 0 ? 1 : parcelsFor(goods, Object.fromEntries(goods.map(p => [p.id, alive.find(l => l.code === p.code)!.pieces])));
        return { depot, lines: own, alive, least, supplier: own.map(l => products.get(l.code)?.supplier).find(Boolean) ?? '' };
    }), [o.items, products]);
    const parcelOf = (depot: string): Parcel => parcels.find(p => p.depot === depot) ?? { depot, count: Math.max(1, depots.find(d => d.depot === depot)?.least ?? 1), carrier: '', tracking: '' };
    const allParcels = depots.filter(d => d.alive.length > 0).map(d => parcelOf(d.depot)), boxes = allParcels.reduce((n, p) => n + p.count, 0), usual = boxes * WHOLESALE_SHIPPING.parcelMxn;
    const putParcel = (next: Parcel, now = false) => { const all = [...parcels.filter(p => p.depot !== next.depot), next]; setParcels(all); if (now) void save({ parcels: all }); };
    const keepParcels = () => { if (JSON.stringify(parcels) !== JSON.stringify(o.parcels ?? [])) void save({ parcels }); };

    const shipping = draft.shipping === '' ? null : Number(draft.shipping), adjust = (more ? 1 : -1) * (Number(draft.adjust) || 0);
    const shown = { ...o, shipping, adjust, parcels: allParcels }, now = sums(shown);
    const reply = customerReply(shown), phone = phoneIn(o.customer), next = NEXT[o.status], by = deadline(o);
    const go = (sure = false) => {
        if (!next) return;
        if (next.to === 'confirmed' && shipping === null) { toast.error('先填运费，包邮就填零'); return; }
        if (next.to === 'paid' && s.due > 0 && !sure) { setOpen('unpaid'); return; }
        if (next.to === 'shipped' && allParcels.some(p => !p.tracking.trim()) && !sure) toast('有的包裹还没有单号，之后可以补填');
        void save({ status: next.to, ...(next.to === 'confirmed' ? { shipping, parcels: allParcels } : {}) }).then(done => { if (done) setOpen(null); });
    };
    const has = (code: string, is: boolean) => {
        void save({ missing: o.items.filter(l => (l.code === code ? !is : l.missing)).map(l => l.code) });
        const p = products.get(code);
        if (p && p.in_stock !== is) onStock(p, is);
    };
    const pay = async (p: Payment) => {
        const payments = [...(o.payments ?? []), p], left = sums({ ...o, payments }).due;
        // All of it is there: the order goes on by itself.
        const done = await save({ payments, ...(o.status === 'confirmed' && left <= 0 ? { status: 'paid' as const } : {}) });
        if (done && o.status === 'confirmed' && left <= 0) toast.success('货款收齐了，订单转到待发货');
        return done;
    };
    const profit = s.cost === null ? null : Math.round((s.goods + s.adjust - s.back - s.cost - (o.partner ? commissionOf(o) : 0)) * 100) / 100;
    const row = (label: React.ReactNode, value: React.ReactNode, strong = false) => <div className={`flex justify-between gap-4 py-1 ${strong ? 'text-lg font-bold' : ''}`}><dt className={strong ? '' : 'text-gray-600'}>{label}</dt><dd className={strong ? '' : 'font-semibold'}>{value}</dd></div>;
    const when = (iso: string) => <span data-no-translate>{new Date(iso).toLocaleString(lang === 'es' ? 'es-MX' : 'zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>;
    const text = 'min-h-11 rounded-lg text-sm font-bold text-brand-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200';

    return (
        <div className="mx-auto max-w-3xl pb-10">
            <div className="flex items-center gap-1">
                <IconButton onClick={onBack} aria-label="返回" className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
                <h1 className="min-w-0 flex-1 text-2xl font-bold text-gray-900">订单 <span data-no-translate>{o.number}</span></h1>
                <Chip tone={STATUS[o.status].tone}>{STATUS[o.status].name}</Chip>
            </div>
            <p className="mt-1 text-[15px] text-gray-600"><span data-no-translate>{[about(o, lang), new Date(o.created_at).toLocaleString(lang === 'es' ? 'es-MX' : 'zh-CN', { dateStyle: 'medium', timeStyle: 'short' })].filter(Boolean).join(' · ')}</span></p>
            {by && <p className={`mt-3 rounded-2xl px-4 py-3 text-[15px] font-semibold ${by.late ? 'bg-red-50 text-red-800' : 'bg-gray-100'}`}>{by.late ? '已经过了答应客户的发货日：' : '最晚要在这天发货：'}<span data-no-translate>{by.day}</span></p>}
            {o.replaced_by && <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-[15px] font-semibold text-amber-900">客户后来改了清单，以新的为准：<Link data-no-translate className="underline" to="/admin/mayoreo-orders" state={{ find: o.replaced_by }}>{o.replaced_by}</Link></p>}

            {next && (
                <Section>
                    <p className="text-[15px] leading-[22px]">{next.hint}</p>
                    <div className="mt-3.5 flex flex-wrap gap-2.5">
                        {o.status !== 'shipped' && <CopyButton text={buyingList(o, products)}>复制采购单</CopyButton>}
                        <CopyButton text={reply}>复制给客户的回复</CopyButton>
                        {phone && <a href={`https://wa.me/${phone}?text=${encodeURIComponent(reply)}`} target="_blank" rel="noreferrer" className={buttonClass('whatsapp', 'md')}>打开对话回复</a>}
                        <Link to={`/admin/mayoreo-chats?order=${o.number}`} className={buttonClass('secondary', 'md')}>在网站上回复他</Link>
                    </div>
                    <details className="mt-2 text-[15px]"><summary className="min-h-11 cursor-pointer content-center font-semibold text-brand-700">看看回复写了什么</summary><p data-no-translate className="whitespace-pre-wrap rounded-2xl bg-gray-100 px-4 py-3 leading-[22px]">{reply}</p></details>
                    <div className="mt-2 flex gap-2.5">
                        {o.status === 'confirmed' && <Button size="lg" className="flex-1" variant="secondary" onClick={() => setOpen('payment')}>记一笔收款</Button>}
                        <Button size="lg" className="flex-1" loading={busy} onClick={() => go()}>{next.action}</Button>
                    </div>
                </Section>
            )}
            {!next && o.status === 'done' && <Section><div className="flex flex-wrap gap-2.5"><CopyButton text={reply}>复制请客户再下单的消息</CopyButton>{phone && <a href={`https://wa.me/${phone}?text=${encodeURIComponent(reply)}`} target="_blank" rel="noreferrer" className={buttonClass('whatsapp', 'md')}>打开对话</a>}</div></Section>}

            {/* Warehouse by warehouse: each is bought, packed and sent on its own. */}
            {depots.map(({ depot, lines, alive, least, supplier }) => {
                const parcel = parcelOf(depot), bought = o.bought?.[depot];
                return (
                    <Section key={depot || '-'} title={depot ? `仓库 ${depot}` : '没写仓库'} action={o.status !== 'cancelled' && alive.length > 0 ? <CopyButton size="sm" text={buyingList(o, products, depot)}>采购单</CopyButton> : undefined}>
                        {supplier && <p data-no-translate className="-mt-2 mb-2 text-[13px] text-gray-500">{supplier}</p>}
                        <ul className="divide-y divide-gray-200 border-y border-gray-200">{lines.map(l => <Line key={l.code} line={l} product={products.get(l.code)} working={working} busy={busy} onHas={has} />)}</ul>
                        {alive.length > 0 && !['cancelled', 'replaced'].includes(o.status) && (
                            <div className="mt-3 space-y-3">
                                <div className="grid grid-cols-[88px_1fr_1.4fr] gap-2.5">
                                    <Field label="包裹数" htmlFor={`o-count-${depot}`}><input id={`o-count-${depot}`} inputMode="numeric" autoComplete="off" value={parcel.count} onChange={e => putParcel({ ...parcel, count: Math.min(500, Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1)) })} onBlur={keepParcels} className={inputClass} /></Field>
                                    <Field label="快递公司" htmlFor={`o-carrier-${depot}`}><input id={`o-carrier-${depot}`} autoComplete="off" maxLength={60} value={parcel.carrier} placeholder="Estafeta" onChange={e => putParcel({ ...parcel, carrier: e.target.value })} onBlur={keepParcels} className={inputClass} /></Field>
                                    <Field label="单号" htmlFor={`o-tracking-${depot}`}><input id={`o-tracking-${depot}`} autoComplete="off" maxLength={300} value={parcel.tracking} onChange={e => putParcel({ ...parcel, tracking: e.target.value })} onBlur={keepParcels} className={inputClass} /></Field>
                                </div>
                                {least > parcel.count && <p className="text-[13px] font-semibold text-amber-800">{`按装箱数算，大约要 ${least} 个包裹`}</p>}
                                {['paid', 'shipped', 'done'].includes(o.status) && <div className="flex min-h-11 items-center justify-between gap-3"><span id={`o-bought-${depot}`} className="text-[15px] font-semibold">已经向供应商买好了{bought && <span className="font-normal text-gray-500"> · {when(bought)}</span>}</span><Switch on={!!bought} disabled={busy} labelledBy={`o-bought-${depot}`} onChange={on => { const { [depot]: _was, ...rest } = o.bought ?? {}; void save({ bought: on ? { ...rest, [depot]: new Date().toISOString() } : rest }); }} /></div>}
                            </div>
                        )}
                    </Section>
                );
            })}
            {working && <div className="mt-2 flex flex-wrap items-center gap-x-5 px-1"><button type="button" className={text} onClick={() => setOpen('lines')}>改数量、价格，加减商品</button><span className="text-[13px] text-gray-500">关掉的商品不算进总价，目录里也会同时标成缺货。</span></div>}

            <Section title="货款">
                {working && (
                    <div className="mb-3 grid gap-3 sm:grid-cols-2">
                        <Field label="运费" htmlFor="o-shipping" hint={`${boxes} 个包裹，一般是 ${pesos(usual)}。包邮填零。`}>
                            <span className="flex gap-2"><input id="o-shipping" inputMode="decimal" autoComplete="off" placeholder={String(usual)} value={draft.shipping} onChange={e => { const v = typedNumber(e.target.value); setDraft(d => ({ ...d, shipping: v })); }} onBlur={() => { if (shipping !== o.shipping && !Number.isNaN(shipping)) void save({ shipping }); }} className={inputClass} />{draft.shipping === '' && <Button size="md" variant="secondary" onClick={() => { setDraft(d => ({ ...d, shipping: String(usual) })); void save({ shipping: usual, parcels: allParcels }); }}>填上</Button>}</span>
                        </Field>
                        <Field label={more ? '另加' : '优惠'} htmlFor="o-adjust" hint={<button type="button" className="font-bold text-brand-700" onClick={() => { setMore(m => !m); if (Number(draft.adjust)) void save({ adjust: -adjust }); }}>{more ? '改成优惠' : '改成另加'}</button>}><input id="o-adjust" inputMode="decimal" autoComplete="off" placeholder="0" value={draft.adjust} onChange={e => { const v = typedNumber(e.target.value); setDraft(d => ({ ...d, adjust: v })); }} onBlur={() => { if (adjust !== (o.adjust ?? 0)) void save({ adjust }); }} className={inputClass} /></Field>
                    </div>
                )}
                {working && <div className="mb-2 flex min-h-11 items-center justify-between gap-3 border-t border-gray-200"><span id="o-invoice" className="text-[15px] font-semibold">客户要发票，另加 16% IVA</span><Switch on={!!o.invoice} disabled={busy} labelledBy="o-invoice" onChange={invoice => void save({ invoice })} /></div>}
                <dl className="border-t border-gray-200 pt-2 text-[15px]">
                    {row(<>商品，共 <span>{there.reduce((n, l) => n + l.pieces, 0)}</span> 件</>, pesos(now.goods))}
                    {now.adjust !== 0 && row(now.adjust < 0 ? '优惠' : '另加', pesos(now.adjust))}
                    {row('运费', shipping === null ? '待确认' : pesos(now.shipping))}
                    {now.iva > 0 && row('IVA 16%', pesos(now.iva))}
                    {row('客户要付', pesos(now.total), true)}
                </dl>
                {(o.payments ?? []).length > 0 && (
                    <ul className="mt-2 divide-y divide-gray-200 border-t border-gray-200 text-[15px]">
                        {o.payments!.map(p => <li key={p.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0"><span className="block font-semibold">收到 {pesos(p.amount)} · {METHODS[p.method]}</span><span className="block text-[13px] text-gray-500">{when(p.at)}{p.note && <span data-no-translate> · {p.note}</span>}</span></span><IconButton aria-label="去掉这笔收款" disabled={busy} onClick={() => void save({ payments: o.payments!.filter(x => x.id !== p.id) })}><Trash2 size={17} /></IconButton></li>)}
                    </ul>
                )}
                {s.paid > 0 && <p className={`mt-2 text-[15px] font-bold ${now.due > 0 ? 'text-amber-800' : 'text-green-800'}`}>{now.due > 0 ? `还差 ${pesos(now.due)}` : now.due < 0 ? `多收了 ${pesos(-now.due)}` : '已经收齐'}</p>}
                {!['cancelled', 'replaced'].includes(o.status) && o.status !== 'confirmed' && now.due > 0 && <button type="button" className={text} onClick={() => setOpen('payment')}>记一笔收款</button>}
                {(profit !== null || o.partner) && <p className="mt-3 border-t border-gray-200 pt-3 text-[13px] text-gray-500">{profit !== null && <>进价合计 {pesos(s.cost!)}，毛利 <span className="font-bold text-gray-900">{pesos(profit)}</span></>}{o.partner && <>{profit !== null && '，'}已减分销佣金 {pesos(commissionOf(o))}</>}。顾客看不到。</p>}
            </Section>

            <Section title="客户">
                <div className="space-y-4">
                    <Field label="姓名和电话" htmlFor="o-customer" hint="写上名字和电话，下次能搜到，也能直接打开和他的对话。"><input id="o-customer" autoComplete="off" maxLength={120} placeholder="Laura 55 1234 5678" {...field('customer')} className={inputClass} /></Field>
                    <Field label="收货地址" htmlFor="o-address" hint="连邮编一起写。填了以后，给客户的回复就不再问地址。"><textarea id="o-address" rows={3} maxLength={500} {...field('address')} className={`${inputClass} resize-none`} /></Field>
                    <Field label="备注" htmlFor="o-note"><textarea id="o-note" rows={2} maxLength={1000} {...field('note')} className={`${inputClass} resize-none`} /></Field>
                    <Field label="分销商编号" htmlFor="o-partner" hint={o.payout ? '佣金已经结算，不能再改。' : '客户从分销链接来会自动填上，也可以手动补。'}><input id="o-partner" autoComplete="off" maxLength={5} disabled={!!o.payout} value={draft.partner} onChange={e => setDraft(d => ({ ...d, partner: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }))} onBlur={() => { const partner = draft.partner || null; if (partner !== (o.partner ?? null)) void save({ partner }).then(done => { if (!done) setDraft(d => ({ ...d, partner: o.partner ?? '' })); }); }} className={inputClass} /></Field>
                    {o.history[0]?.from && <p className="text-sm text-gray-600"><span className="font-semibold text-gray-900">客户来自：</span><span data-no-translate>{sourceName(o.history[0].from, lang)}</span></p>}
                </div>
            </Section>

            {(['shipped', 'done'].includes(o.status) || (o.issues ?? []).length > 0) && (
                <Section title="售后" action={<button type="button" className={text} onClick={() => setIssue('new')}>记一条</button>}>
                    {(o.issues ?? []).length === 0 ? <p className="text-[15px] leading-[22px] text-gray-600">少货、破损或发错，记在这里：补发、退款，或者从下一单抵扣。</p> : (
                        <ul className="divide-y divide-gray-200 border-t border-gray-200">
                            {o.issues!.map(i => {
                                const l = o.items.find(x => x.code === i.code);
                                return (
                                    <li key={i.id}><button type="button" onClick={() => setIssue(i)} className="flex w-full items-center justify-between gap-3 rounded-xl py-3 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                        <span className="min-w-0"><span className="block text-[15px] font-semibold">{KINDS[i.kind]}{l && <span data-no-translate>：{lang === 'es' ? l.title_es : l.title_zh || l.title_es}</span>}{i.pieces > 0 && <> × <span>{i.pieces}</span></>}</span><span className="block text-[13px] text-gray-500">{i.solution ? SOLVES[i.solution] : '还没定怎么解决'}{i.amount > 0 && <> · {pesos(i.amount)}</>}{i.note && <span data-no-translate> · {i.note}</span>}</span></span>
                                        <Chip tone={i.solved_at ? 'success' : 'warning'}>{i.solved_at ? '已解决' : '处理中'}</Chip>
                                    </button></li>
                                );
                            })}
                        </ul>
                    )}
                </Section>
            )}

            <Section title="进度"><ul className="space-y-1 text-sm text-gray-600">{o.history.map((h, i) => <li key={i}>{STATUS[h.status]?.name} · {when(h.at)}</li>)}</ul></Section>

            <div className="mt-4 flex flex-wrap gap-2">
                {o.status !== 'new' && o.status !== 'replaced' && !o.payout && <Button variant="ghost" onClick={() => void save({ status: o.status === 'cancelled' ? 'new' : (['new', 'confirmed', 'paid', 'shipped', 'done'] as const)[Math.max(0, ['new', 'confirmed', 'paid', 'shipped', 'done'].indexOf(o.status) - 1)] })}>{o.status === 'cancelled' ? '退回到新订单' : '退回上一步'}</Button>}
                {working && <Button variant="ghost" className="!text-red-700" onClick={() => setOpen('cancel')}>取消订单</Button>}
                {['cancelled', 'replaced'].includes(o.status) && (o.payments ?? []).length === 0 && <Button variant="ghost" className="!text-red-700" onClick={() => setOpen('delete')}>删除记录</Button>}
            </div>

            {open === 'lines' && <LinesSheet order={o} products={products} busy={busy} onSave={lines => save({ lines })} onClose={() => setOpen(null)} />}
            {open === 'payment' && <PaymentSheet due={now.due} busy={busy} onSave={pay} onClose={() => setOpen(null)} />}
            {issue && <IssueSheet order={o} issue={issue === 'new' ? null : issue} busy={busy} onSave={i => save({ issues: [...(o.issues ?? []).filter(x => x.id !== i.id), i] })} onClose={() => setIssue(null)} />}
            <ConfirmSheet open={open === 'unpaid'} onClose={() => setOpen(null)} onConfirm={() => go(true)} busy={busy} title={`还差 ${pesos(s.due)}，确定收齐了？`} description="如果收到了但没记，先记一笔收款，账才对得上。" confirmLabel="确定，去发货" cancelLabel="返回" />
            <ConfirmSheet open={open === 'cancel'} onClose={() => setOpen(null)} onConfirm={async () => { await save({ status: 'cancelled' }); setOpen(null); }} busy={busy} destructive title="取消这个订单？" description={s.paid > 0 ? '客户已经付过款，请自己把钱退给他。记录会留着，之后还能退回到新订单。' : '记录会留着，之后还能退回到新订单。请自己告诉客户。'} confirmLabel="取消订单" cancelLabel="返回" />
            <ConfirmSheet open={open === 'delete'} onClose={() => setOpen(null)} onConfirm={async () => { try { await adminApi.deleteWholesaleOrder(o.id); onDeleted(o.id); } catch (err) { toast.error(getAdminErrorMessage(err, '删除失败')); setOpen(null); } }} destructive title="删除这条记录？" description="删除后不能恢复。" confirmLabel="删除" cancelLabel="返回" />
        </div>
    );
};

const Line: React.FC<{ line: OrderLine; product?: WholesaleProduct; working: boolean; busy: boolean; onHas: (code: string, there: boolean) => void }> = ({ line: l, product: p, working, busy, onHas }) => {
    const lang = getAdminLang(), sku = l.sku || p?.supplier_sku, cost = l.cost ?? p?.cost;
    return (
        <li className="flex gap-3.5 py-3.5">
            <span className={`block h-[72px] w-[72px] flex-shrink-0 overflow-hidden rounded-2xl bg-gray-100 ${l.missing ? 'opacity-40' : ''}`}>{p?.images[0] && <SmallPicture src={p.images[0]} className="h-full w-full object-cover" />}</span>
            <div className="min-w-0 flex-1">
                <p data-no-translate className={`text-[15px] font-bold leading-5 ${l.missing ? 'text-gray-500 line-through' : ''}`}>{lang === 'es' ? l.title_es : l.title_zh || l.title_es}</p>
                <p className="mt-0.5 text-sm font-semibold">{packs(l.pieces, p?.step ?? 1)} × <span>{pesos(l.unit_price)}</span> = <span>{pesos(l.total)}</span></p>
                <p className="mt-0.5 break-words text-[13px] text-gray-500"><span data-no-translate>{[l.code, sku].filter(Boolean).join(' · ')}</span>{cost ? <span>{` · 进价 ${pesos(Number(cost))}`}</span> : null}{!sku && p?.note_zh && <span data-no-translate> · {p.note_zh}</span>}</p>
            </div>
            {working && <span className="flex w-14 flex-shrink-0 flex-col items-center gap-1"><Switch on={!l.missing} disabled={busy} onChange={on => onHas(l.code, on)} label="有货" /><span className="text-center text-[12px] leading-4 text-gray-500">{l.missing ? '缺货' : '有货'}</span></span>}
        </li>
    );
};
