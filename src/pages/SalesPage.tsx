import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, MoreHorizontal, Search, X, Zap } from 'lucide-react';
import { DeliveryType, type User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useRegion } from '@/contexts/RegionContext';
import { notify } from '@/lib/toast';
import { timeAgo } from '@/lib/timeAgo';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import type { useConversations } from '@/features/chat';
import { chatState } from '@/features/chat/chatState';
import { SoldSheet } from '@/features/chat/components/AnswerSheets';
import { useOrders } from '@/features/orders';
import { PromoteSheet } from '@/features/growth';
import { useAssistants } from '@/features/assistant/useAssistants';
import { AssistantSheet } from '@/features/assistant/AssistantSheet';
import { EditListingSheet } from '@/features/products/components/EditListingSheet';
import { ShareSheet } from '@/features/products/components/ShareSheet';
import { BulkSheet } from '@/features/sales/BulkSheet';
import { useMyListings, type BulkAction, type MyListing, type OwnStatus } from '@/features/sales/useMyListings';
import { needsAnswer, saleNote, type SaleNote } from '@/features/sales/saleNote';
import { SignedOutPlaceholder } from '@/components/SignedOutPlaceholder';
import { ConfirmSheet, Sheet } from '@/components/ui/Sheet';
import { AgentLine, Button, EmptyState, IconButton, LinkRow, Segmented, buttonClass } from '@/components/ui/primitives';
import { listingPicturePath } from '../../api/_lib/domain/pictureNames';
import { REVIEW_REASONS, type ReviewReason } from '../../api/_lib/domain/reviewReasons';
import type { Parcel } from '../../api/_lib/domain/shippingPrices';

type Tab = 'live' | 'paused' | 'sold';
type Panel = 'manage' | 'edit' | 'assistant' | 'promote' | 'share' | 'delete' | 'relist' | 'sold';
const PAGE = 20;
/** With fewer than this one sees them all at a glance. */
const SEARCHABLE = 8;
const HINT = 'descu_ship_hint';
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const Tick: React.FC<{ on: boolean }> = ({ on }) => (
    <span aria-hidden="true" className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 ${on ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-400 bg-white'}`}>{on && <Check size={14} strokeWidth={3.5} />}</span>
);

const tabOf = (p: MyListing): Tab => (p.status === 'sold' ? 'sold' : p.paused ? 'paused' : 'live');

/** /ventas: what the seller has on sale, what is waiting for them, and one step for each listing. */
export const SalesPage: React.FC<{ user: User | null; chat: ReturnType<typeof useConversations>; onSell: () => void }> = ({ user, chat, onSell }) => {
    const { conversations } = chat;
    const c = useCopy();
    const { t, language } = useLanguage();
    const { formatCurrency } = useRegion();
    const navigate = useNavigate();
    const goBack = useBackNavigation('/');
    const [params, setParams] = useSearchParams();
    const { listings, isLoading, isError, refetch, setStatus, setPrice, remove, bulk, edit } = useMyListings(user);
    const { orders } = useOrders();
    const { available: canDelegate, assistants, remember } = useAssistants(user?.id);
    useSEO({ title: `${c('Mis ventas', 'My listings', '我在卖的')} | DESCU`, noindex: true });

    const asked = params.get('id');
    const [tab, setTab] = useState<Tab | null>(null);
    const [shown, setShown] = useState(PAGE);
    const [chosen, setChosen] = useState<{ id: string; panel: Panel } | null>(asked ? { id: asked, panel: 'manage' } : null);
    const [find, setFind] = useState('');
    /** The chosen ones; null while nobody is choosing. */
    const [picked, setPicked] = useState<Set<string> | null>(null);
    const [many, setMany] = useState<{ ids: string[]; start?: 'ship' } | null>(null);
    const [hinted, setHinted] = useState(() => { try { return localStorage.getItem(HINT) === '1'; } catch { return true; } });
    /** Prices lowered on this visit, to be able to put them back. */
    const [lowered, setLowered] = useState<Record<string, number>>({});

    const rows = useMemo(() => listings.map(p => ({
        p, tab: tabOf(p),
        note: saleNote(p, { userId: user?.id ?? '', orders, conversations, assistant: assistants[p.id] }),
    })), [listings, orders, conversations, assistants, user?.id]);

    if (!user) return <SignedOutPlaceholder title={c('Entra para ver tus ventas', 'Sign in to see your listings', '登录后查看你在卖的')} />;

    const count = (k: Tab) => rows.filter(r => r.tab === k).length;
    const waiting = rows.filter(r => needsAnswer(r.note)).length;
    // Turned down in review: they sit among the ones on sale, but nobody can see them until they are fixed.
    const hidden = rows.filter(r => r.tab === 'live' && r.p.status !== 'active' && r.p.status !== 'pending_review').length;
    const onSale = count('live') - hidden;
    const view: Tab = tab ?? (count('live') === 0 && count('paused') > 0 ? 'paused' : 'live');
    // What waits for an answer goes first, then what needs fixing; the rest keeps its order (newest first).
    const urgency = (n: SaleNote) => (needsAnswer(n) ? 0 : n?.kind === 'rejected' ? 1 : 2);
    const words = plain(find).split(/\s+/).filter(Boolean);
    const found = (p: MyListing) => { const all = plain([p.title, p.title_es, p.title_en, p.title_zh].filter(Boolean).join(' ')); return words.every(w => all.includes(w)); };
    const list = rows.filter(r => r.tab === view && (words.length === 0 || found(r.p))).sort((a, b) => urgency(a.note) - urgency(b.note));
    // Looked for under the wrong tab: say where it is.
    const elsewhere = words.length === 0 ? [] : (['live', 'paused', 'sold'] as const).map(k => ({ tab: k, n: rows.filter(r => r.tab === k && found(r.p)).length })).filter(o => o.tab !== view && o.n > 0);
    // Handed over in person only: nobody from another city can buy these.
    const near = rows.filter(r => r.p.status === 'active' && (r.p.currency || 'MXN') === 'MXN' && r.p.deliveryType === DeliveryType.Meetup).map(r => r.p.id);
    const choose = (ids: string[], on: boolean) => setPicked(p => { const next = new Set(p); for (const id of ids) { if (on) next.add(id); else next.delete(id); } return next; });
    const runMany = (action: BulkAction, parcel?: Parcel) => bulk.mutate({ ids: many!.ids, action, parcel }, {
        onSuccess: ({ done, skipped }) => {
            const busy = skipped.filter(s => s.why === 'order').length, n = done.length;
            const what = n === 1 ? c('Listo, 1 artículo.', 'Done, 1 item.', '好了，1 件。') : c(`Listo, ${n} artículos.`, `Done, ${n} items.`, `好了，${n} 件。`);
            const left = busy > 0 ? c(` ${busy} no, porque tienen un pedido en curso.`, ` Not ${busy}: they have an order under way.`, `有 ${busy} 件因为有进行中的订单没有改。`) : skipped.length > 0 ? c(` ${skipped.length} se quedaron igual.`, ` ${skipped.length} stayed as they were.`, `${skipped.length} 件没有变化。`) : '';
            notify.success(what + left);
            setMany(null);
            setPicked(null);
        },
        onError: err => notify.fromError(err, t('toast.action_failed')),
    });
    const current = chosen ? listings.find(p => p.id === chosen.id) : undefined;
    const close = () => { setChosen(null); if (asked) setParams({}, { replace: true }); };
    const open = (p: MyListing, panel: Panel) => setChosen({ id: p.id, panel });
    const money = (p: MyListing, n = Number(p.price)) => formatCurrency(n, p.currency || 'MXN');

    const change = (p: MyListing, status: OwnStatus) => {
        close();
        setStatus.mutate({ id: p.id, status }, {
            onSuccess: () => notify.success(status === 'paused' ? c('En pausa: nadie lo ve', 'Paused: nobody sees it', '已暂停，别人看不到')
                : p.paused ? c('Otra vez en venta', 'On sale again', '已重新上架') : c('Lo reviso y vuelve a salir', 'I check it and it goes live again', '审核后重新上架')),
            onError: err => notify.fromError(err, t('toast.action_failed')),
        });
    };
    const reprice = (p: MyListing, price: number) => {
        const before = Number(p.price);
        setPrice.mutate({ id: p.id, price }, {
            onSuccess: () => setLowered(l => (l[p.id] === price ? Object.fromEntries(Object.entries(l).filter(([k]) => k !== p.id)) : { ...l, [p.id]: before })),
            onError: err => notify.fromError(err, t('toast.action_failed')),
        });
    };
    const busy = (p: MyListing) => (setStatus.isPending && setStatus.variables?.id === p.id) || (setPrice.isPending && setPrice.variables?.id === p.id);

    const wrong = (r: ReviewReason): string => { const [es, en, zh] = REVIEW_REASONS[r]; return c(es, en, zh); };
    const say = (p: MyListing, note: SaleNote): string => {
        if (lowered[p.id]) return c(`Listo, bajó de ${money(p, lowered[p.id])}.`, `Done, down from ${money(p, lowered[p.id])}.`, `好了，已从 ${money(p, lowered[p.id])} 降价。`);
        switch (note?.kind) {
            case 'order': return note.step === null ? c('Tiene un pedido en curso', 'It has an order under way', '有进行中的订单')
                : note.step === 'ship' ? c('Ya está pagado: toca enviarlo', 'Paid: time to ship it', '已付款，该发货了')
                : note.step === 'arrange' ? c('Alguien lo quiere: acuerden lugar y hora', 'Somebody wants it: agree on a place and time', '有人要买：约个时间地点')
                : note.step === 'proposal' ? c('Te proponen lugar y hora', 'They suggest a time and place', '对方提了见面时间和地点')
                : note.step === 'cancel' ? c('El comprador quiere cancelar', 'The buyer wants to cancel', '买家想取消')
                : c('Falta confirmar la entrega', 'The handover needs confirming', '等待确认交货');
            case 'offer': return c(`${note.name} espera tu respuesta`, `${note.name} is waiting for your answer`, `${note.name} 在等你回复`);
            case 'messages': return note.count === 1 ? c('Tienes un mensaje', 'You have a message', '你有 1 条消息') : c(`Tienes ${note.count} mensajes`, `You have ${note.count} messages`, `你有 ${note.count} 条消息`);
            case 'review': return c('Lo estoy revisando, suele tardar unos minutos', 'I am checking it, usually a few minutes', '正在审核，一般几分钟');
            case 'rejected': return note.reason ? wrong(note.reason) : c('No está a la vista. Corrígelo y lo reviso otra vez', "Buyers can't see it. Fix it and I check it again", '买家现在看不到。改一下，我再审一次');
            case 'stale': return note.months === 1 ? c('Lleva un mes sin venderse', 'A month without selling', '一个月没卖出去') : c(`Lleva ${note.months} meses sin venderse`, `${note.months} months without selling`, `${note.months} 个月没卖出去`);
            case 'assistant': return note.floor ? c(`Contesto por ti, nunca abajo de ${money(p, note.floor)}`, `I answer for you, never below ${money(p, note.floor)}`, `我在帮你回复，最低 ${money(p, note.floor)}`) : c('Contesto las preguntas por ti', 'I answer questions for you', '我在帮你回答问题');
            default: return '';
        }
    };

    const step = (p: MyListing, note: SaleNote): React.ReactNode => {
        const go = (to: string, label: string) => <Link to={to} className={buttonClass('primary', 'sm', 'flex-[1.5]')}>{label}</Link>;
        const act = (label: string, onClick: () => void) => <Button size="sm" variant="secondary" className="flex-[1.5]" loading={busy(p)} onClick={onClick}>{label}</Button>;
        if (lowered[p.id]) return act(c('Deshacer', 'Undo', '撤销'), () => reprice(p, lowered[p.id]));
        if (note?.kind === 'order') return <Link to={note.to} className={buttonClass(note.step ? 'primary' : 'secondary', 'sm', 'flex-[1.5]')}>{c('Ver pedido', 'View order', '查看订单')}</Link>;
        if (p.status === 'sold') return act(c('Volver a vender', 'Sell again', '重新上架'), () => open(p, 'relist'));
        if (p.paused) return act(c('Reactivar', 'Put back on sale', '重新上架'), () => change(p, 'active'));
        switch (note?.kind) {
            case 'offer': return go(note.to, c('Ver oferta', 'View offer', '查看出价'));
            case 'messages': return go(note.to, c('Contestar', 'Answer', '回复'));
            case 'stale': return act(c(`Bajar a ${money(p, note.price)}`, `Lower to ${money(p, note.price)}`, `降到 ${money(p, note.price)}`), () => reprice(p, note.price));
            default: return act(t('edit.short'), () => open(p, 'edit'));
        }
    };

    const headline = waiting > 0
        ? waiting === 1 ? c('Una venta espera tu respuesta.', 'One listing is waiting for you.', '有 1 件在等你回复。') : c(`${waiting} ventas esperan tu respuesta.`, `${waiting} listings are waiting for you.`, `有 ${waiting} 件在等你回复。`)
        : view === 'sold' ? c(count('sold') === 1 ? 'Has vendido un artículo.' : `Has vendido ${count('sold')} artículos.`, count('sold') === 1 ? 'You have sold one item.' : `You have sold ${count('sold')} items.`, `已卖出 ${count('sold')} 件。`)
        : view === 'paused' ? c('En pausa, nadie los ve.', 'Paused, nobody sees them.', '已暂停，别人看不到。')
        : hidden > 0 && onSale === 0 ? c(hidden === 1 ? 'Un anuncio no está a la vista.' : `${hidden} anuncios no están a la vista.`, hidden === 1 ? "One listing can't be seen." : `${hidden} listings can't be seen.`, `有 ${hidden} 件买家看不到。`)
        : hidden > 0 ? c(`${onSale} en venta y ${hidden} por corregir.`, `${onSale} on sale and ${hidden} to fix.`, `${onSale} 件在卖，${hidden} 件要修改。`)
        : onSale === 1 ? c('Tienes un artículo en venta.', 'You have one item on sale.', '你有 1 件在卖。') : c(`Tienes ${onSale} artículos en venta.`, `You have ${onSale} items on sale.`, `你有 ${onSale} 件在卖。`);

    return (
        <main className={`mx-auto w-full min-w-0 max-w-3xl px-4 pt-1 md:px-6 md:pt-8 ${picked ? 'pb-32' : 'pb-16'}`}>
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            {isLoading ? (
                <div className="mt-4 animate-pulse space-y-4" role="status" aria-label={t('common.loading')}>
                    <div className="h-8 w-3/4 rounded-full bg-gray-100" />
                    {[0, 1, 2].map(i => <div key={i} className="flex gap-3.5"><div className="h-[92px] w-[92px] rounded-[18px] bg-gray-100" /><div className="flex-1 space-y-2 pt-2"><div className="h-4 w-3/4 rounded-full bg-gray-100" /><div className="h-5 w-1/3 rounded-full bg-gray-100" /></div></div>)}
                </div>
            ) : isError ? (
                <EmptyState title={c('No pude cargar tus ventas.', "I couldn't load your listings.", '没加载出来。')} action={<Button onClick={() => refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>} />
            ) : listings.length === 0 ? (
                <EmptyState
                    className="!pt-6"
                    title={c('Todavía no vendes nada.', "You aren't selling anything yet.", '你还没有在卖的东西。')}
                    hint={c('Tómale foto a algo que ya no uses. Yo escribo el anuncio y te digo en cuánto se vende usado.', "Take a photo of something you no longer use. I write the listing and tell you what it sells for used.", '拍一张闲置物品的照片，我来写介绍，并告诉你二手能卖多少。')}
                    action={<Button size="lg" onClick={onSell}>{c('Empezar con una foto', 'Start with a photo', '拍张照开始')}</Button>}
                />
            ) : (
                <>
                    <h1 className="mt-1 text-[27px] font-semibold leading-9 tracking-[-0.015em] md:text-[34px] md:leading-[44px]">{headline}</h1>
                    <Segmented<Tab>
                        className="mt-5"
                        label={c('Estado', 'Status', '状态')}
                        value={view}
                        onChange={v => { setTab(v); setShown(PAGE); }}
                        options={[
                            { value: 'live', label: `${c('En venta', 'On sale', '在卖')} ${onSale}` },
                            { value: 'paused', label: `${c('En pausa', 'Paused', '暂停')} ${count('paused')}` },
                            { value: 'sold', label: `${c('Vendido', 'Sold', '已售')} ${count('sold')}` },
                        ]}
                    />
                    {(listings.length > SEARCHABLE || picked) && (
                        <div className="mt-3 flex items-center gap-1">
                            <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full bg-gray-100 pl-4 pr-1 focus-within:ring-2 focus-within:ring-brand-300">
                                <Search size={18} aria-hidden="true" className="flex-shrink-0 text-gray-600" />
                                <input type="search" value={find} onChange={e => { setFind(e.target.value); setShown(PAGE); }} aria-label={c('Buscar en mis artículos', 'Search my items', '在我的商品里找')} placeholder={c('Buscar en mis artículos', 'Search my items', '在我的商品里找')} className="h-full min-w-0 flex-1 bg-transparent text-base text-gray-900 placeholder-gray-600 outline-none [&::-webkit-search-cancel-button]:hidden" />
                                {find && <IconButton size="sm" onClick={() => setFind('')} aria-label={c('Borrar búsqueda', 'Clear search', '清除')}><X size={17} /></IconButton>}
                            </label>
                            <Button variant="ghost" size="sm" className="-mr-3 !px-3 !text-brand-700" onClick={() => setPicked(picked ? null : new Set())}>{picked ? t('chat.cancel') : c('Elegir', 'Select', '选择')}</Button>
                        </div>
                    )}
                    {picked && list.length > 0 && (
                        <button type="button" role="checkbox" aria-checked={list.every(r => picked.has(r.p.id)) ? true : list.some(r => picked.has(r.p.id)) ? 'mixed' : false} onClick={() => choose(list.map(r => r.p.id), !list.every(r => picked.has(r.p.id)))} className="mt-2 flex min-h-12 items-center gap-3 text-[15px] font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                            <Tick on={list.every(r => picked.has(r.p.id))} />{c(`Todos (${list.length})`, `All (${list.length})`, `全选（${list.length}）`)}
                        </button>
                    )}
                    {!picked && !hinted && view === 'live' && near.length > 0 && !find && (
                        <div className="mt-4 rounded-3xl bg-blush p-4">
                            <AgentLine>{near.length === 1 ? c('Tienes un artículo que solo se entrega en persona. Con envío también te compran de otras ciudades.', 'One of your items is in person only. With shipping, other cities can buy too.', '有 1 件只能当面交易。开通快递，外地也能买。') : c(`${near.length} de tus artículos solo se entregan en persona. Con envío también te compran de otras ciudades.`, `${near.length} of your items are in person only. With shipping, other cities can buy too.`, `有 ${near.length} 件只能当面交易。开通快递，外地也能买。`)}</AgentLine>
                            <div className="mt-3 flex flex-wrap gap-2">
                                <Button size="sm" onClick={() => setMany({ ids: near, start: 'ship' })}>{c('Ofrecer envío', 'Offer shipping', '开通快递')}</Button>
                                <Button size="sm" variant="ghost" onClick={() => { setHinted(true); try { localStorage.setItem(HINT, '1'); } catch { /* storage blocked */ } }}>{c('Ahora no', 'Not now', '以后再说')}</Button>
                            </div>
                        </div>
                    )}
                    {list.length === 0 && (
                        <div className="py-8">
                        <p className="text-[15px] text-gray-600">{find ? c('No encuentro nada con eso.', 'Nothing found for that.', '没找到。') : view === 'paused' ? c('No tienes nada en pausa.', 'Nothing is paused.', '没有暂停的商品。') : view === 'sold' ? c('Aquí verás lo que vendas.', 'What you sell shows up here.', '卖出的会显示在这里。') : c('No tienes nada en venta ahora.', 'Nothing on sale right now.', '现在没有在卖的。')}</p>
                        {find && elsewhere.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-2">
                                {elsewhere.map(o => <Button key={o.tab} size="sm" variant="secondary" onClick={() => { setTab(o.tab); setShown(PAGE); }}>{o.tab === 'live' ? c(`En venta: ${o.n}`, `On sale: ${o.n}`, `在卖：${o.n}`) : o.tab === 'paused' ? c(`En pausa: ${o.n}`, `Paused: ${o.n}`, `暂停：${o.n}`) : c(`Vendido: ${o.n}`, `Sold: ${o.n}`, `已售：${o.n}`)}</Button>)}
                            </div>
                        )}
                        </div>
                    )}
                    <ul className="mt-5 border-b border-gray-200">
                        {list.slice(0, shown).map(({ p, note }) => {
                            const line = say(p, note);
                            const meta = [p.views > 0 ? (p.views === 1 ? c('1 vista', '1 view', '1 次浏览') : c(`${p.views} vistas`, `${p.views} views`, `${p.views} 次浏览`)) : '', timeAgo(p.createdAt, language)].filter(Boolean).join(' · ');
                            return (
                                <li key={p.id} className="border-t border-gray-200 py-4">
                                    <div className="flex items-start gap-3.5">
                                        {picked && <button type="button" role="checkbox" aria-checked={picked.has(p.id)} aria-label={p.title} onClick={() => choose([p.id], !picked.has(p.id))} className="-ml-2 -mr-2 flex h-[92px] w-11 flex-shrink-0 items-center justify-center focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><Tick on={picked.has(p.id)} /></button>}
                                        <Link to={`/product/${p.id}`} onClick={picked ? e => { e.preventDefault(); choose([p.id], !picked.has(p.id)); } : undefined} className="flex min-w-0 flex-1 gap-3.5 rounded-[18px] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                            <img src={p.images[0] ? getOptimizedImageUrl(p.images[0], 'thumbnail') : undefined} alt="" loading="lazy" className={`h-[92px] w-[92px] flex-shrink-0 rounded-[18px] bg-gray-100 object-cover ${view === 'live' ? '' : 'opacity-60'}`} />
                                            <span className="min-w-0 flex-1 pt-0.5">
                                                <span className="line-clamp-2 break-words text-[15px] font-semibold leading-5">{p.title}</span>
                                                <span className="mt-0.5 block text-lg font-bold">{money(p)}</span>
                                                <span className="flex items-center gap-1 text-[13px] text-gray-500">{p.isPromoted && <Zap size={12} aria-label={t('card.promoted')} />}{meta}</span>
                                            </span>
                                        </Link>
                                        {!picked && <IconButton onClick={() => open(p, 'manage')} aria-label={c(`Más opciones para ${p.title}`, `More options for ${p.title}`, `${p.title} 的更多操作`)} className="-mr-2.5 -mt-1.5"><MoreHorizontal size={20} /></IconButton>}
                                    </div>
                                    {line && !picked && <AgentLine className="mt-3">{line}</AgentLine>}
                                    {!picked && <div className="mt-3 flex gap-2">
                                        {step(p, note)}
                                        {p.status === 'active' && <Button size="sm" variant="secondary" className="flex-1" disabled={busy(p)} onClick={() => change(p, 'paused')}>{c('Pausar', 'Pause', '暂停')}</Button>}
                                    </div>}
                                </li>
                            );
                        })}
                    </ul>
                    {list.length > shown && <Button block variant="secondary" className="mt-4" onClick={() => setShown(n => n + PAGE)}>{c(`Ver más (${list.length - shown})`, `Show more (${list.length - shown})`, `查看更多（${list.length - shown}）`)}</Button>}
                </>
            )}

            {picked && (
                <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-gray-200 bg-white px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-3 md:pb-4">
                    <Button block size="lg" className="mx-auto max-w-xl" disabled={picked.size === 0} onClick={() => setMany({ ids: [...picked] })}>{picked.size === 0 ? c('Elige uno o varios', 'Choose one or more', '选一件或多件') : picked.size === 1 ? c('Qué hacer con 1 artículo', 'What to do with 1 item', '处理这 1 件') : c(`Qué hacer con ${picked.size} artículos`, `What to do with ${picked.size} items`, `处理这 ${picked.size} 件`)}</Button>
                </div>
            )}
            {many && <BulkSheet chosen={listings.filter(p => many.ids.includes(p.id))} start={many.start} busy={bulk.isPending} onRun={runMany} onClose={() => setMany(null)} />}

            {current && chosen?.panel === 'manage' && (
                <Sheet open onClose={close} variant="bottom" size="sm" title={<span className="line-clamp-1">{current.title}</span>} closeLabel={t('modal.close')}>
                    <LinkRow onClick={() => navigate(`/product/${current.id}`)}>{c('Ver como comprador', 'See it as a buyer', '以买家视角查看')}</LinkRow>
                    {current.status !== 'sold' && <LinkRow onClick={() => open(current, 'edit')} detail={c('Precio, entrega, fotos y texto', 'Price, delivery, photos and text', '价格、交货方式、照片和文字')}>{t('edit.short')}</LinkRow>}
                    {canDelegate && ['active', 'pending_review'].includes(current.status ?? '') && <LinkRow onClick={() => open(current, 'assistant')} detail={assistants[current.id]?.enabled ? c('Contesta por ti', 'Answers for you', '正在帮你回复') : c('Contestas tú', 'You answer', '由你自己回复')}>{c('Asistente', 'Assistant', '助理')}</LinkRow>}
                    {current.status === 'active' && <LinkRow onClick={() => open(current, 'promote')} detail={c('Sale primero en Inicio y búsquedas', 'Shows first on Home and in searches', '在首页和搜索里排前面')}>{current.isPromoted ? t('promo.extend') : t('profile.boost')}</LinkRow>}
                    {current.status === 'active' && <LinkRow onClick={() => open(current, 'share')}>{t('product.share')}</LinkRow>}
                    {['active', 'pending_review'].includes(current.status ?? '') || current.paused ? <LinkRow onClick={() => open(current, 'sold')}>{t('product.mark_sold')}</LinkRow> : null}
                    {current.paused && <LinkRow onClick={() => change(current, 'active')}>{c('Reactivar', 'Put back on sale', '重新上架')}</LinkRow>}
                    {current.status === 'active' && <LinkRow onClick={() => change(current, 'paused')}>{c('Pausar', 'Pause', '暂停')}</LinkRow>}
                    <LinkRow onClick={() => open(current, 'delete')} className="[&_span]:!text-red-700">{t('edit.delete')}</LinkRow>
                </Sheet>
            )}
            {current && chosen?.panel === 'edit' && <EditListingSheet id={current.id} paused={current.paused} wanted={current.reason && !current.paused ? wrong(current.reason) : undefined} onClose={close} onSaved={(id, change) => edit(id, { ...change, paused: change.status === 'inactive' || !change.status ? current.paused : false, ...(change.status === 'pending_review' ? { reason: undefined } : {}) })} />}
            {current && chosen?.panel === 'sold' && (
                <SoldSheet
                    productId={current.id}
                    title={current.title}
                    chats={conversations.filter(x => x.productId === current.id && x.sellerId === user.id).map(x => { const order = orders.find(o => o.id === x.orderId); return { chat: x, order, ...chatState(x, order, user.id) }; })}
                    userId={user.id}
                    onSend={chat.sendMany}
                    onClose={close}
                    onDone={() => edit(current.id, { status: 'sold', paused: false })}
                />
            )}
            {current && chosen?.panel === 'assistant' && <AssistantSheet product={current} settings={assistants[current.id]} onClose={close} onSaved={s => remember(current.id, s)} />}
            <PromoteSheet product={chosen?.panel === 'promote' ? current ?? null : null} onClose={close} onPromoted={id => edit(id, { is_promoted: true })} />
            {current && <ShareSheet open={chosen?.panel === 'share'} onClose={close} path={`/product/${current.id}`} text={`${current.title} · ${money(current)}`} picture={listingPicturePath({ id: current.id, price: current.price, currency: current.currency, status: current.status, title: current.title, title_es: current.title_es, images: current.images, city: current.city, delivery_type: current.deliveryType }, 'card')} />}
            <ConfirmSheet
                open={!!current && chosen?.panel === 'delete'}
                onClose={close}
                busy={remove.isPending}
                onConfirm={() => current && remove.mutate(current.id, { onSuccess: () => { notify.success(t('edit.deleted')); close(); }, onError: err => { notify.fromError(err, t('toast.action_failed')); close(); } })}
                destructive
                title={c('¿Eliminar este anuncio?', 'Delete this listing?', '删除这件商品？')}
                description={t('edit.delete_confirm')}
                confirmLabel={t('edit.delete_short')}
                cancelLabel={t('chat.cancel')}
            />
            <ConfirmSheet
                open={!!current && chosen?.panel === 'relist'}
                onClose={close}
                onConfirm={() => current && change(current, 'active')}
                title={c('¿Lo vendes otra vez?', 'Sell it again?', '重新上架？')}
                description={c('Lo reviso y vuelve a salir en unos minutos.', 'I check it and it is live again in a few minutes.', '审核后几分钟内重新上架。')}
                confirmLabel={c('Volver a vender', 'Sell again', '重新上架')}
                cancelLabel={t('chat.cancel')}
            />
        </main>
    );
};
