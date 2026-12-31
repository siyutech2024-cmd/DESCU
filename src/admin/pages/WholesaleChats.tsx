import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Volume2, VolumeX } from 'lucide-react';
import { Button, ChoiceChip, EmptyState, IconButton, inputClass } from '@/components/ui/primitives';
import { timeAgo } from '@/lib/timeAgo';
import { amount } from '../../../api/_lib/domain/wholesaleOrder';
import { isHere, nameOf, type DeskChat } from '../../../api/_lib/domain/wholesaleChat';
import { ChatDeskThread } from '../components/ChatDeskThread';
import { ChatNotices } from '../components/ChatNotices';
import { WAITING_CHATS } from '../components/AdminSidebar';
import { adminApi, getAdminErrorMessage } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import type { ChatDesk } from '../types/admin';

const EVERY = 10_000;
const MUTE = 'descu.desk.mute.v1';
/** Two short notes: somebody wrote. Browsers only play it once the page was touched. */
const ring = () => {
    try {
        const on = new AudioContext(), out = on.createGain();
        out.gain.value = 0.12;
        out.connect(on.destination);
        [880, 1174].forEach((pitch, i) => { const o = on.createOscillator(); o.frequency.value = pitch; o.connect(out); o.start(on.currentTime + i * 0.16); o.stop(on.currentTime + i * 0.16 + 0.13); });
        setTimeout(() => void on.close(), 1000);
    } catch { /* then it is quiet */ }
};

/** 批发客服: who wrote from the pages of Mayoreo, and the conversation with them. Opens at /admin/mayoreo-chats/:id, or ?order=… for the one about an order. */
export const WholesaleChats: React.FC = () => {
    const { id } = useParams();
    const [params] = useSearchParams(), order = params.get('order');
    const navigate = useNavigate();
    const lang = getAdminLang();
    const [desk, setDesk] = useState<ChatDesk | null>(null), [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
    const [show, setShow] = useState<'open' | 'closed'>('open'), [query, setQuery] = useState(''), [older, setOlder] = useState<DeskChat[]>([]), [more, setMore] = useState(false), [loading, setLoading] = useState(false);
    const [mute, setMute] = useState(() => { try { return localStorage.getItem(MUTE) === '1'; } catch { return false; } });
    const heard = useRef<Map<string, string> | null>(null), quiet = useRef(mute);
    quiet.current = mute;

    const load = useCallback(async () => {
        try {
            const { data } = await adminApi.getWholesaleChats({ show, q: query.trim() || undefined });
            if (!data) return;
            setState(data.ready ? 'ready' : 'missing');
            setDesk(data);
            if (older.length === 0) setMore(data.more);
            // Somebody waits who did not the last time, or has written again.
            const waits = new Map(data.chats.filter(c => c.waiting_since).map(c => [c.id, c.last_at]));
            if (heard.current && !quiet.current && [...waits].some(([who, at]) => (heard.current!.get(who) ?? '') < at)) ring();
            if (!query.trim() && show === 'open') heard.current = waits;
        } catch (err) { setState(s => { if (s === 'loading') { toast.error(getAdminErrorMessage(err, '加载失败')); return 'failed'; } return s; }); }
        // Older ones only say whether there are more.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [show, query]);
    useEffect(() => {
        const wait = setTimeout(() => void load(), query ? 300 : 0);
        const again = () => { if (document.visibilityState === 'visible') void load(); };
        const timer = setInterval(() => void load(), EVERY);
        document.addEventListener('visibilitychange', again);
        return () => { clearTimeout(wait); clearInterval(timer); document.removeEventListener('visibilitychange', again); };
    }, [load, query]);
    useEffect(() => { setOlder([]); }, [show, query]);

    // How many wait stands in the tab, for whoever works in another one, and in the menu.
    const waiting = desk?.waiting ?? 0;
    useEffect(() => { if (desk) window.dispatchEvent(new CustomEvent(WAITING_CHATS, { detail: waiting })); }, [desk, waiting]);
    useEffect(() => { const was = document.title; document.title = `${waiting > 0 ? `(${waiting}) ` : ''}${lang === 'es' ? 'Atención de mayoreo' : '批发客服'} | DESCU`; return () => { document.title = was; }; }, [waiting, lang]);

    // From an order: its conversation, begun now when there is none.
    useEffect(() => {
        if (!order) return;
        adminApi.openWholesaleChat(order).then(({ data }) => { if (data) { navigate(`/admin/mayoreo-chats/${data.id}`, { replace: true }); void load(); } }, err => { toast.error(getAdminErrorMessage(err, '这个订单的对话没有打开')); navigate('/admin/mayoreo-chats', { replace: true }); });
        // Once for each order.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [order]);
    // A notice that was tapped while this page was open.
    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;
        const hear = (e: MessageEvent<{ type?: string; path?: string }>) => {
            if (e.data?.type === 'open' && e.data.path?.startsWith('/admin/')) navigate(e.data.path);
            if (e.data?.type === 'notice') void load();
        };
        navigator.serviceWorker.addEventListener('message', hear);
        return () => navigator.serviceWorker.removeEventListener('message', hear);
    }, [navigate, load]);

    /** A conversation as it is now, and with it how many still wait. */
    const put = useCallback((c: DeskChat) => setDesk(d => {
        const was = d?.chats.find(x => x.id === c.id);
        return d && was ? { ...d, chats: d.chats.map(x => (x.id === c.id ? c : x)), waiting: d.waiting + (c.waiting_since ? 1 : 0) - (was.waiting_since ? 1 : 0) } : d;
    }), []);
    const drop = (gone: string) => {
        setDesk(d => d && { ...d, chats: d.chats.filter(c => c.id !== gone), waiting: d.waiting - (d.chats.some(c => c.id === gone && c.waiting_since) ? 1 : 0) });
        setOlder(o => o.filter(c => c.id !== gone));
        back();
    };
    const moreOf = async () => {
        const all = [...(desk?.chats ?? []), ...older].filter(c => !c.waiting_since), last = all[all.length - 1];
        if (!last) return;
        setLoading(true);
        try { const { data } = await adminApi.getWholesaleChats({ show, before: last.last_at }); setOlder(o => [...o, ...(data?.chats ?? [])]); setMore(!!data?.more); } catch (err) { toast.error(getAdminErrorMessage(err, '加载失败')); } finally { setLoading(false); }
    };
    const chats = [...new Map([...(desk?.chats ?? []), ...older].map(c => [c.id, c])).values()];
    const back = () => navigate('/admin/mayoreo-chats');

    return (
        <div className="-m-3 flex h-[calc(100dvh-61px)] bg-white md:-m-6 md:h-[calc(100dvh-73px)]">
            <section aria-label="批发客服" className={`modern-scrollbar w-full flex-shrink-0 overflow-y-auto border-r border-gray-200 px-4 pb-6 pt-4 lg:block lg:w-[340px] ${id ? 'hidden' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                    <h1 className="text-2xl font-bold text-gray-900">批发客服</h1>
                    <IconButton aria-pressed={mute} aria-label={mute ? '打开声音' : '关掉声音'} onClick={() => { const next = !mute; setMute(next); try { localStorage.setItem(MUTE, next ? '1' : '0'); } catch { /* for this visit */ } if (!next) ring(); }}>{mute ? <VolumeX size={20} /> : <Volume2 size={20} />}</IconButton>
                </div>
                {state === 'loading' ? <div className="mt-4 animate-pulse space-y-3" role="status" aria-label="加载中">{[0, 1, 2].map(i => <div key={i} className="h-20 rounded-3xl bg-gray-100" />)}</div>
                    : state === 'missing' ? <p className="mt-4 rounded-3xl bg-amber-50 p-5 text-[15px] font-medium leading-6 text-amber-900">客服的数据表还没有建好，客人现在还不能在网站上写信。</p>
                        : state === 'failed' ? <Button variant="secondary" className="mt-4" onClick={() => { setState('loading'); void load(); }}>重试</Button> : (
                            <>
                                <div className="mt-2"><ChatNotices watching={!!desk?.watching} mail={!!desk?.mail} onChange={watching => setDesk(d => d && { ...d, watching })} /></div>
                                <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="搜名字、电话、订单号、城市" aria-label="搜名字、电话、订单号、城市" className={`${inputClass} mt-3`} />
                                {!query.trim() && <div className="mt-3 flex flex-wrap gap-2"><ChoiceChip selected={show === 'open'} onClick={() => setShow('open')}>进行中{waiting > 0 && <span className="ml-1.5 tabular-nums text-brand-400">{waiting}</span>}</ChoiceChip><ChoiceChip selected={show === 'closed'} onClick={() => setShow('closed')}>已结束</ChoiceChip></div>}
                                <ul className="mt-3">
                                    {chats.map(c => {
                                        const o = desk?.orders.find(x => x.number === c.order_number), here = isHere(c.seen_at), words = c.last_order ? null : lang === 'zh' ? c.last_zh || c.last_text : c.last_text;
                                        return (
                                            <li key={c.id}><button type="button" onClick={() => navigate(`/admin/mayoreo-chats/${c.id}`)} aria-current={c.id === id} className={`relative w-full rounded-2xl px-3 py-3 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${c.id === id ? 'bg-gray-100' : 'hover:bg-gray-50'}`}>
                                                <span className="flex items-center gap-2">
                                                    {here && <span className="h-2 w-2 flex-shrink-0 rounded-full bg-green-600" title="正在网站上" />}
                                                    <span data-no-translate className={`min-w-0 flex-1 truncate text-[15px] ${c.waiting_since ? 'font-bold' : 'font-semibold'}`}>{nameOf(c, lang === 'es' ? 'Cliente nuevo' : '新客人')}</span>
                                                    <span data-no-translate className="flex-shrink-0 text-xs text-gray-500">{timeAgo(c.last_at, lang)}</span>
                                                </span>
                                                <span className="mt-0.5 flex items-center gap-2">
                                                    <span className={`min-w-0 flex-1 truncate text-sm ${c.waiting_since ? 'text-gray-900' : 'text-gray-500'}`}>{c.last_side === 'team' && <span data-no-translate>{lang === 'es' ? 'Tú: ' : '已回复：'}</span>}{words !== null ? <span data-no-translate>{words}</span> : <span>下了单</span>}</span>
                                                    {c.waiting_since && <span className="flex-shrink-0 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-bold text-white">待回复</span>}
                                                </span>
                                                {(o || c.city) && <span data-no-translate className="mt-0.5 block truncate text-[13px] text-gray-500">{[o && `${o.number} · MX$${amount(o.shipping === null ? o.goods : o.total)}`, c.city].filter(Boolean).join(' · ')}</span>}
                                            </button></li>
                                        );
                                    })}
                                </ul>
                                {chats.length === 0 && (query.trim() ? <p className="py-8 text-center text-[15px] text-gray-500">没有找到</p> : show === 'closed' ? <p className="py-8 text-center text-[15px] text-gray-500">这里没有对话</p> : <EmptyState title="还没有客人写信" hint="客人在批发页面点右下角的聊天按钮写信，或者下了单，就会出现在这里。" />)}
                                {more && !query.trim() && <Button variant="secondary" size="sm" className="mt-3" loading={loading} onClick={() => void moreOf()}>看更早的</Button>}
                            </>
                        )}
            </section>
            <div className={`min-w-0 flex-1 ${id ? '' : 'hidden lg:block'}`}>
                {id ? <ChatDeskThread key={id} id={id} onChat={put} onBack={back} onDeleted={drop} />
                    : <div className="grid h-full place-items-center bg-gray-50 p-6 text-center text-[15px] text-gray-500">点左边的客人，在这里回复</div>}
            </div>
        </div>
    );
};
