import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowLeft, ImagePlus, Languages, Send, UserRound, X } from 'lucide-react';
import { Button, IconButton, buttonClass } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { SmallPicture } from '@/features/mayoreo/ProductPicture';
import { customerReply, orderSum } from '@/features/mayoreo/reply';
import { answersAtOnce } from '@/features/mayoreo/chat/atOnce';
import { newMark, smallPhoto } from '@/features/mayoreo/chat/chatStore';
import { useFollow } from '@/lib/useFollow';
import { useKeyboard } from '@/lib/useKeyboard';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { timeAgo } from '@/lib/timeAgo';
import { amount } from '../../../api/_lib/domain/wholesaleOrder';
import { wholesalePath } from '../../../api/_lib/seo/site';
import { MAX_TEXT, hasChinese, nameOf, saysNothing, type DeskChat, type DeskMessage } from '../../../api/_lib/domain/wholesaleChat';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import type { ChatOpened, WholesaleOrder, WholesaleProduct } from '../types/admin';
import { ChatDeskFacts, ContactWays, counted, whereabouts } from './ChatDeskFacts';
import { GoodsSheet, ReadySheet, type Draft } from './ChatDeskSheets';
import { STATUS } from './WholesaleOrderDetail';

const EVERY = 4_000;
/** The server translates what comes in; this long after it nobody waits for that any more, and it is asked for. */
const PATIENCE = 9_000;
const needsChinese = (m: DeskMessage) => m.side === 'customer' && !m.zh && !!m.text && !hasChinese(m.text) && !saysNothing(m.text);
const joined = (a: DeskMessage[], b: DeskMessage[]) => [...new Map([...a, ...b].map(m => [m.id, m])).values()].sort((x, y) => x.id - y.id);

const SAY = { es: { write: '写中文，看过西语再发', shown: '客人看到的西语，可以改', make: '翻成西语' }, en: { write: '写中文，看过英语再发', shown: '客人看到的英语，可以改', make: '翻成英语' } } as const;
/** What is written before it goes out: Chinese first, then the same in the customer's words, to be looked over. */
const Composer: React.FC<{ chat: DeskChat; order?: WholesaleOrder; onSend: (said: { text: string; zh: string | null; about: string | null; photo?: string }) => Promise<boolean> }> = ({ chat, order, onSend }) => {
    const [typed, setTyped] = useState(''), [said, setSaid] = useState<string | null>(null), [from, setFrom] = useState(''), [sure, setSure] = useState(true), [about, setAbout] = useState<string | null>(null);
    const [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState<'words' | 'send' | null>(null), [sheet, setSheet] = useState<'ready' | 'goods' | null>(null);
    const photos = useRef<HTMLInputElement>(null), field = useRef<HTMLTextAreaElement>(null), result = useRef<HTMLTextAreaElement>(null);
    const preview = useMemo(() => (file ? URL.createObjectURL(file) : ''), [file]);
    useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
    const foreign = chat.language !== 'zh', stale = said !== null && from !== typed.trim();
    /** Chinese that nobody has put into the customer's language yet. */
    const toTranslate = foreign && hasChinese(typed) && (said === null || stale);
    const say = SAY[chat.language === 'en' ? 'en' : 'es'];

    const translate = async () => {
        const words = typed.trim();
        setBusy('words');
        try {
            const { data } = await adminApi.translateChat(words, chat.language);
            setSaid(data!.text); setFrom(words); setSure(data!.sure);
            setTimeout(() => result.current?.focus(), 0);
        } catch { toast.error('现在翻不了，请再试一次'); } finally { setBusy(null); }
    };
    const take = (d: Draft) => { setTyped(d.zh); setFrom(d.zh.trim()); setSaid(foreign ? d.said : null); setSure(true); if (d.about) setAbout(d.about); };
    const clear = () => { setTyped(''); setSaid(null); setFrom(''); setSure(true); setAbout(null); setFile(null); };
    const send = async () => {
        const text = (said ?? typed).trim();
        if (!text && !file) return;
        setBusy('send');
        try {
            const photo = file ? await smallPhoto(file) : undefined;
            if (await onSend({ text, zh: said !== null ? typed.trim() : null, about, photo })) { clear(); field.current?.focus(); }
        } catch { toast.error('照片打不开，换一张试试'); } finally { setBusy(null); }
    };
    const go = () => { if (busy) return; if (toTranslate) void translate(); else void send(); };
    const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); go(); } };
    const quick = buttonClass('subtle', 'sm', '!h-10 flex-shrink-0 !px-3.5');
    const box = 'modern-scrollbar block w-full resize-none rounded-2xl border-[1.5px] bg-white px-3.5 py-2.5 text-[15px] leading-[22px] [field-sizing:content] focus:border-gray-900 focus:outline-none focus:ring-4 focus:ring-brand-100';
    return (
        <div className="flex-shrink-0 border-t border-gray-200 bg-white px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-2.5 md:px-4">
            <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-2.5">
                {order && <button type="button" className={quick} onClick={() => take({ zh: customerReply({ ...order, language: 'zh' }), said: customerReply({ ...order, language: chat.language }) })}>订单回复</button>}
                <button type="button" className={quick} onClick={() => setSheet('ready')}>常用语</button>
                <button type="button" className={quick} onClick={() => setSheet('goods')}>发商品</button>
                <button type="button" className={quick} onClick={() => photos.current?.click()}><ImagePlus size={16} />照片</button>
                <input ref={photos} type="file" accept="image/*" hidden onChange={e => { setFile(e.target.files?.[0] ?? null); e.target.value = ''; }} />
            </div>
            {file && <div className="relative mb-2.5 w-fit"><img src={preview} alt="" className="h-24 rounded-2xl object-cover" /><button type="button" onClick={() => setFile(null)} aria-label="去掉照片" className="absolute -right-2 -top-2 grid h-8 w-8 place-items-center rounded-full bg-gray-900 text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><X size={16} /></button></div>}
            <textarea ref={field} rows={1} value={typed} maxLength={MAX_TEXT} onChange={e => setTyped(e.target.value)} onKeyDown={enter} placeholder={foreign ? say.write : '写给客人'} aria-label="写给客人" className={`${box} max-h-40 min-h-[46px] border-gray-300`} />
            {said !== null && (
                <div className={`mt-2 ${stale ? 'opacity-50' : ''}`}>
                    <p className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold text-gray-600"><Languages size={14} aria-hidden="true" />{say.shown}</p>
                    <textarea ref={result} rows={2} data-no-translate value={said} maxLength={MAX_TEXT} onChange={e => setSaid(e.target.value)} onKeyDown={enter} aria-label={say.shown} className={`${box} max-h-44 border-brand-300`} />
                    {!sure && <p role="alert" className="mt-1 text-[13px] font-semibold text-red-700">译文里的数字和你写的对不上，改好再发。</p>}
                </div>
            )}
            <div className="mt-2.5 flex gap-2">
                {(typed || said !== null || file) && <Button variant="ghost" size="md" className="!px-3" onClick={clear}>清空</Button>}
                <Button size="md" className="flex-1" loading={busy !== null} disabled={!typed.trim() && !(said ?? '').trim() && !file} icon={toTranslate ? <Languages size={17} /> : <Send size={17} />} onClick={go}>{toTranslate ? say.make : '发送'}</Button>
            </div>
            {sheet === 'ready' && <ReadySheet language={chat.language} onPick={take} onClose={() => setSheet(null)} />}
            {sheet === 'goods' && <GoodsSheet language={chat.language} onPick={take} onClose={() => setSheet(null)} />}
        </div>
    );
};

const Goods: React.FC<{ code: string; product?: WholesaleProduct }> = ({ code, product: p }) => {
    const lang = getAdminLang();
    return (
        <a href={wholesalePath(code)} target="_blank" rel="noreferrer" className="flex w-[280px] max-w-full items-center gap-3 rounded-2xl border border-gray-200 bg-white p-2 pr-3 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
            <span className="block h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl bg-gray-100">{p?.images[0] && <SmallPicture src={p.images[0]} className="h-full w-full object-cover" />}</span>
            <span className="min-w-0 flex-1">
                <span data-no-translate className="block truncate text-sm font-semibold">{p ? (lang === 'es' ? p.title_es : p.title_zh || p.title_es) : code}</span>
                {p && <span className="block text-[13px] text-gray-500"><span data-no-translate>{code} · {p.tiers[0]?.min}+ MX${amount(p.tiers[0]?.price ?? 0)}</span>{p.cost ? <span>{` · 进价 MX$${amount(Number(p.cost))}`}</span> : null}{!p.in_stock && <span className="font-semibold text-red-700"> · 缺货</span>}</span>}
                {p?.supplier && <span data-no-translate className="block truncate text-[13px] text-gray-500">{p.depot} · {p.supplier}</span>}
            </span>
        </a>
    );
};

const OrderCard: React.FC<{ number: string; order?: WholesaleOrder }> = ({ number, order: o }) => (
    <a href={o ? `/admin/mayoreo-orders/${o.id}` : undefined} className="block w-[280px] max-w-full rounded-2xl border border-gray-200 bg-white p-3 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
        <span className="block text-[13px] font-semibold text-gray-600">客人下的单</span>
        <span className="flex items-center justify-between gap-2"><span data-no-translate className="text-[15px] font-bold">{number}</span>{o && <span className="text-[13px] font-semibold text-gray-600">{STATUS[o.status].name}</span>}</span>
        {o && <span data-no-translate className="block text-[13px] text-gray-600">{`${counted(o, getAdminLang())} · MX$${amount(orderSum(o).goods)}`}</span>}
    </a>
);

/** One conversation at the desk. */
export const ChatDeskThread: React.FC<{ id: string; onChat: (c: DeskChat) => void; onBack: () => void; onDeleted: (id: string) => void }> = ({ id, onChat, onBack, onDeleted }) => {
    const lang = getAdminLang(), wide = useMediaQuery('(min-width: 1280px)'), covered = useKeyboard();
    const [opened, setOpened] = useState<ChatOpened | null>(null), [failed, setFailed] = useState(false), [facts, setFacts] = useState(false);
    const [products, setProducts] = useState<Map<string, WholesaleProduct>>(new Map());
    const now = useRef<ChatOpened | null>(null), tell = useRef(onChat), scroller = useRef<HTMLDivElement>(null), all = useRef<HTMLDivElement>(null);
    now.current = opened;
    tell.current = onChat;

    const put = useCallback((next: Partial<ChatOpened>) => {
        setOpened(o => (o ? { ...o, ...next, messages: joined(o.messages, next.messages ?? []), orders: next.orders ? [...new Map([...o.orders, ...next.orders].map(x => [x.id, x])).values()] : o.orders } : o));
        if (next.chat) tell.current(next.chat);
    }, []);
    const load = useCallback(async () => {
        const had = now.current?.messages ?? [], waits = had.find(needsChinese);
        try {
            const { data } = await adminApi.getWholesaleChat(id, now.current ? (waits ? waits.id - 1 : had[had.length - 1]?.id ?? 0) : 0);
            if (!data) return;
            setFailed(false);
            if (now.current) put(data); else { setOpened(data); tell.current(data.chat); }
        } catch (err) { if (!now.current) { setFailed(true); toast.error(getAdminErrorMessage(err, '加载失败')); } }
    }, [id, put]);
    useEffect(() => {
        void load();
        const again = () => { if (document.visibilityState === 'visible') void load(); };
        const timer = setInterval(again, EVERY);
        document.addEventListener('visibilitychange', again);
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange', again); };
    }, [load]);

    // What the server could not translate when it came in.
    const asked = useRef(new Set<number>());
    const messages = opened?.messages;
    useEffect(() => {
        const m = messages?.find(x => needsChinese(x) && !asked.current.has(x.id));
        if (!m) return;
        const wait = setTimeout(() => {
            asked.current.add(m.id);
            adminApi.translateChat(m.text, 'zh', m.id).then(({ data }) => { if (data) put({ messages: [{ ...m, zh: data.text }] }); }, () => undefined);
        }, Math.max(0, PATIENCE - (Date.now() - Date.parse(m.at))));
        return () => clearTimeout(wait);
    }, [messages, put]);

    const codes = [...new Set((messages ?? []).flatMap(m => m.about ?? []))].join();
    useEffect(() => {
        if (!codes) return;
        adminApi.getWholesaleByCode(codes.split(',')).then(({ data }) => setProducts(p => new Map([...p, ...(data?.products ?? []).map(x => [x.code, x] as const)])), () => undefined);
    }, [codes]);

    useFollow(scroller, all, messages?.length ?? 0);

    if (!opened) return <div className="grid h-full place-items-center p-6 text-center">{failed ? <div><p className="text-[15px]">这个对话打不开，可能已经删掉了。</p><Button variant="secondary" className="mt-3" onClick={onBack}>返回</Button></div> : <p role="status" className="text-[15px] text-gray-500">加载中...</p>}</div>;
    const { chat, orders, link } = opened, at = whereabouts(chat);
    const change = async (what: Parameters<typeof adminApi.changeWholesaleChat>[1]) => { try { const { data } = await adminApi.changeWholesaleChat(id, what); if (data) put({ chat: data }); } catch (err) { toast.error(getAdminErrorMessage(err, '没有改成功')); } };
    const send = async (said: { text: string; zh: string | null; about: string | null; photo?: string }): Promise<boolean> => {
        try {
            const { data } = await adminApi.answerWholesaleChat(id, { mark: newMark(), ...said });
            if (data) put({ chat: data.chat, messages: [data.message] });
            return true;
        } catch (err) { toast.error(getAdminErrorMessage(err, '没有发出去，请再试一次')); return false; }
    };
    const current = orders.find(o => o.number === chat.order_number && !['cancelled', 'replaced'].includes(o.status)) ?? [...orders].reverse().find(o => !['cancelled', 'replaced'].includes(o.status));
    const day = (iso: string) => new Date(iso).toDateString(), locale = lang === 'es' ? 'es-MX' : 'zh-CN';
    const lastOurs = [...opened.messages].reverse().find(m => m.side === 'team')?.id, atOnce = answersAtOnce(opened.messages, code => products.get(code), lang);
    /** An answer that nobody will see for now: the page is closed there, and nothing tells the customer. */
    const away = chat.status === 'open' && !at.here && (!chat.opened || (!chat.notices && !!lastOurs && chat.read_to < lastOurs));
    const about = <ChatDeskFacts key={id} chat={chat} orders={orders} link={link} onChanged={c => put({ chat: c })} onDeleted={onDeleted} />;

    return (
        <div className="flex h-full min-h-0 min-w-0">
            <div className="flex min-w-0 flex-1 flex-col" style={{ paddingBottom: covered }}>
                <header className="flex min-h-[60px] flex-shrink-0 items-center gap-1 border-b border-gray-200 bg-white px-2 md:px-4">
                    <IconButton onClick={onBack} aria-label="返回" className="lg:hidden"><ArrowLeft size={22} /></IconButton>
                    <button type="button" disabled={wide} onClick={() => setFacts(true)} className="min-w-0 flex-1 rounded-xl px-1 py-1 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                        <span data-no-translate className="block truncate text-base font-bold leading-5">{nameOf(chat, lang === 'es' ? 'Cliente nuevo' : '新客人')}</span>
                        <span data-no-translate className={`block truncate text-[13px] ${at.here ? 'font-semibold text-green-700' : 'text-gray-500'}`}>{at.text}</span>
                    </button>
                    {chat.waiting_since && <Button variant="ghost" size="sm" className="!px-2.5" onClick={() => void change({ waiting: false })}>不用回</Button>}
                    <Button variant="ghost" size="sm" className="!px-2.5" onClick={() => void change({ status: chat.status === 'open' ? 'closed' : 'open' })}>{chat.status === 'open' ? '结束' : '重新打开'}</Button>
                    {!wide && <IconButton onClick={() => setFacts(true)} aria-label="客人资料"><UserRound size={20} /></IconButton>}
                </header>
                <div ref={scroller} className="modern-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain bg-gray-50"><div ref={all} className="space-y-3 px-3 py-4 md:px-5">
                    {opened.messages.map((m, i) => {
                        const ours = m.side === 'team', before = opened.messages[i - 1], told = atOnce.get(m.id);
                        return (
                            <React.Fragment key={m.id}>
                                {(!before || day(before.at) !== day(m.at)) && <p data-no-translate className="py-1 text-center text-[13px] text-gray-500">{new Date(m.at).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'short' })}</p>}
                                <div className={`flex flex-col gap-1.5 ${ours ? 'items-end' : 'items-start'}`}>
                                    {m.order && <OrderCard number={m.order} order={orders.find(o => o.number === m.order)} />}
                                    {m.about && <Goods code={m.about} product={products.get(m.about)} />}
                                    {m.photo && <a href={m.photo} target="_blank" rel="noreferrer" aria-label="看大图" className="block overflow-hidden rounded-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><img src={m.photo} alt="" className="max-h-72 w-auto max-w-[260px] object-cover" /></a>}
                                    {m.text && (
                                        <div className={`max-w-[86%] rounded-[20px] px-4 py-2.5 text-[15px] leading-[22px] md:max-w-[75%] ${ours ? 'bg-gray-900 text-white' : 'border border-gray-200 bg-white'}`}>
                                            <p data-no-translate className={`whitespace-pre-wrap break-words ${lang === 'zh' && m.zh ? (ours ? 'text-gray-300' : 'text-gray-500') : ''}`}>{m.text}</p>
                                            {lang === 'zh' && m.zh && <p data-no-translate className={`mt-1.5 whitespace-pre-wrap break-words border-t pt-1.5 font-medium ${ours ? 'border-gray-700' : 'border-gray-200'}`}>{m.zh}</p>}
                                            {lang === 'zh' && needsChinese(m) && <p className="mt-1.5 border-t border-gray-200 pt-1.5 text-[13px] text-gray-500">正在翻译…</p>}
                                        </div>
                                    )}
                                    <span className="px-1 text-xs text-gray-500"><span data-no-translate>{new Date(m.at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</span>{m.id === lastOurs && <span>{chat.read_to >= m.id ? ' · 客人看到了' : ' · 客人还没看到'}</span>}</span>
                                    {told && <p data-no-translate className="max-w-[86%] px-1 text-[13px] leading-[19px] text-gray-500 md:max-w-[75%]">{lang === 'es' ? 'La página ya le contestó: ' : '网页已经自动回了他：'}{told}</p>}
                                </div>
                            </React.Fragment>
                        );
                    })}
                    {chat.waiting_since && <p data-no-translate className="text-center text-[13px] font-semibold text-red-700">{lang === 'es' ? 'Espera respuesta: ' : '客人在等回复：'}{timeAgo(chat.waiting_since, lang)}</p>}
                    {away && (
                        <div className="space-y-2.5 rounded-3xl bg-amber-50 p-4">
                            <p className="text-[13px] leading-[19px] text-amber-900">{!chat.opened ? '客人下单后还没有回到网站。你先写好，他再打开我们的批发页面就会看到。' : '客人现在不在网站上，也没有打开提醒，要等他再来才会看到。'}{chat.contact && <>{lang === 'es' && ' '}<span>想让他马上看到，就请他点链接回来。</span></>}</p>
                            <ContactWays chat={chat} link={link} />
                        </div>
                    )}
                </div></div>
                <Composer key={id} chat={chat} order={current} onSend={send} />
            </div>
            {wide && <aside aria-label="客人资料" className="modern-scrollbar w-[320px] flex-shrink-0 overflow-y-auto border-l border-gray-200 bg-white p-5">{about}</aside>}
            {!wide && <Sheet open={facts} variant="bottom" size="md" onClose={() => setFacts(false)} title="客人资料" closeLabel="关闭"><div className="pb-4">{about}</div></Sheet>}
        </div>
    );
};
