import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, BellRing, CheckCheck, ChevronRight, ImagePlus, Loader2, RotateCcw, X } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage, useLocale } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { AgentLine, Button, Chip, IconButton, inputClass, type ChipTone } from '@/components/ui/primitives';
import { ImagesMessage } from '@/features/chat/components/ImagesMessage';
import { pushState } from '@/features/notifications/push';
import { sentList } from '@/lib/events';
import { track } from '@/lib/track';
import { useFollow } from '@/lib/useFollow';
import { nameOf } from '../catalogue';
import { findGoods, goodsOf, useGoods } from '../goods';
import { WHATSAPP, whatsappLink, wholesalePath } from '../order';
import { phoneShown, savedPhone } from '../phone';
import { usePer } from '../ProductFacts';
import { SmallPicture } from '../ProductPicture';
import { lastSent, numberFor, sendOrder } from '../sentOrder';
import { useWholesaleList } from '../useWholesaleList';
import { MAX_TEXT, type ChatMessage, type ChatOrder } from '../../../../api/_lib/domain/wholesaleChat';
import { CALL, QUESTIONS, answersAtOnce } from './atOnce';
import { keep, now } from './chatStore';
import type { Pending, WholesaleChatState } from './useWholesaleChat';

const LINK = /https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]/g, OURS = /^https:\/\/(?:www\.)?descu\.ai(\/[^\s]*)?$/, PRODUCT = /^\/mayoreo\/([A-Za-z]{1,3}-\d{1,9})(?:[?#].*)?$/;
const link = 'font-semibold underline underline-offset-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200';

/** What somebody wrote, with its links; ours stay on the page. */
const Words: React.FC<{ text: string; onLeave: () => void }> = ({ text, onLeave }) => {
    const parts: React.ReactNode[] = [];
    let at = 0;
    for (const m of text.matchAll(LINK)) {
        parts.push(text.slice(at, m.index));
        const inside = OURS.exec(m[0]), path = inside?.[1] ?? '/';
        parts.push(inside && path.startsWith('/mayoreo') ? <Link key={m.index} to={path} onClick={onLeave} className={`${link} break-all`}>{m[0].replace('https://', '')}</Link>
            : <a key={m.index} href={m[0]} target="_blank" rel="noopener noreferrer nofollow" className={`${link} break-all`}>{m[0].replace('https://', '')}</a>);
        at = m.index! + m[0].length;
    }
    return <>{parts}{text.slice(at)}</>;
};
/** What the page itself answers; our number in it opens WhatsApp. */
const Facts: React.FC<{ text: string; about: string | null }> = ({ text, about }) => {
    const c = useCopy(), at = text.indexOf(CALL), of = about ? ` ${about}` : '';
    if (at < 0) return <>{text}</>;
    return <>{text.slice(0, at)}<a href={whatsappLink(c(`Hola, DESCU Mayoreo. Quiero saber de los descuentos y el envío${of && ` de${of}`}.`, `Hi, DESCU Mayoreo. I want to know about discounts and shipping${of && ` for${of}`}.`, `你好，DESCU 批发。我想问问${of && `${of} 的`}优惠和运费。`))} target="_blank" rel="noopener noreferrer" className={`${link} whitespace-nowrap`}>{CALL}</a>{text.slice(at + CALL.length)}</>;
};
/** Products somebody wrote the address of. */
const linkedGoods = (text: string): string[] => [...text.matchAll(LINK)].flatMap(m => PRODUCT.exec(OURS.exec(m[0])?.[1] ?? '')?.[1].toUpperCase() ?? []).slice(0, 4);

const Product: React.FC<{ code: string; onLeave: () => void }> = ({ code, onLeave }) => {
    const { language } = useLanguage();
    const { formatCurrency } = useRegion();
    const per = usePer(), known = useGoods(), p = useMemo(() => goodsOf(code), [code, known]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { findGoods([code]).catch(() => undefined); }, [code]);
    if (!p) return null;
    return (
        <Link to={wholesalePath(p.code)} onClick={onLeave} className="flex w-[260px] max-w-full items-center gap-3 rounded-[20px] border border-gray-200 bg-white p-2 pr-3 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
            <span className="block h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl bg-gray-100">{p.images[0] && <SmallPicture src={p.images[0]} className="h-full w-full object-cover mix-blend-multiply" />}</span>
            <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-[13px] leading-[17px]">{nameOf(p, language)}</span>
                <span className="block text-sm font-bold">{formatCurrency(p.tiers[0].price, 'MXN')} <span className="font-medium text-gray-500">{per(p)}</span></span>
            </span>
            <ChevronRight size={16} className="flex-shrink-0 text-gray-400" aria-hidden="true" />
        </Link>
    );
};

/** An order in the conversation, as it stands now. */
const Order: React.FC<{ number: string; order?: ChatOrder }> = ({ number, order: o }) => {
    const c = useCopy();
    const { formatCurrency } = useRegion();
    const money = (n: number) => formatCurrency(n, 'MXN');
    const [tone, chip, line]: [ChipTone, string, string] = !o ? ['neutral', c('Enviando', 'Sending', '发送中'), '']
        : o.status === 'new' ? ['brand', c('Recibido', 'Received', '已收到'), c('Aquí te confirmamos existencia, envío y total antes de que pagues.', 'We confirm stock, shipping and total here before you pay.', '我们会在这里确认库存、运费和总价，之后你再付款。')]
            : o.status === 'confirmed' ? ['warning', c('Confirmado', 'Confirmed', '已确认'), c('Ya está confirmado. Acordamos el pago aquí mismo.', 'It is confirmed. We agree on the payment right here.', '已经确认，在这里商定付款。')]
                : o.status === 'paid' ? ['info', c('Pagado', 'Paid', '已付款'), c('Lo estamos preparando. Te mandamos la guía por aquí.', 'We are preparing it. The tracking number comes here.', '正在备货，单号会发在这里。')]
                    : o.status === 'shipped' ? ['info', c('En camino', 'On its way', '已发货'), '']
                        : o.status === 'done' ? ['success', c('Entregado', 'Delivered', '已完成'), '']
                            : o.status === 'replaced' ? ['neutral', c('Cambiado', 'Changed', '已改单'), o.replaced_by ? c(`Mandaste otra lista: ahora es el ${o.replaced_by}.`, `You sent another list: it is ${o.replaced_by} now.`, `你改了清单，现在以 ${o.replaced_by} 为准。`) : '']
                                : ['neutral', c('Cancelado', 'Cancelled', '已取消'), ''];
    return (
        <div className="w-[300px] max-w-full rounded-[20px] border border-gray-200 bg-white p-4 text-left">
            <div className="flex items-center justify-between gap-2"><p className="text-[15px] font-bold">{c('Pedido', 'Order', '订单')} {number}</p><Chip tone={tone}>{chip}</Chip></div>
            {o && <p className="mt-1 text-sm text-gray-600">{c(`${o.products} ${o.products === 1 ? 'producto' : 'productos'}, ${o.pieces} ${o.pieces === 1 ? 'pieza' : 'piezas'}`, `${o.products} ${o.products === 1 ? 'product' : 'products'}, ${o.pieces} ${o.pieces === 1 ? 'piece' : 'pieces'}`, `${o.products} 种商品，${o.pieces} 件`)}</p>}
            {o && <p className="mt-0.5 text-lg font-bold leading-6">{o.shipping === null ? money(o.goods) : money(o.total)} <span className="text-[13px] font-medium text-gray-500">{o.shipping === null ? c('+ envío', '+ shipping', '，运费另算') : c('con envío', 'with shipping', '，含运费')}</span></p>}
            {o?.parcels.map(p => <p key={p.tracking} className="mt-1 break-words text-sm">{c('Guía', 'Tracking', '单号')}: <span className="font-semibold">{[p.carrier, p.tracking].filter(Boolean).join(' ')}</span></p>)}
            {line && <p className="mt-2 text-[13px] leading-[19px] text-gray-600">{line}</p>}
        </div>
    );
};

/** Whether this browser can show notices with the page closed, as long as nobody has said no to it. */
const useAble = (): [boolean, (able: boolean) => void] => {
    const [able, setAble] = useState(false);
    useEffect(() => { let alive = true; pushState().then(s => { if (alive) setAble(s !== 'none' && s !== 'blocked'); }, () => undefined); return () => { alive = false; }; }, []);
    return [able, setAble];
};
/** Where the customer hears of an answer once the page is closed. Asked after the first message, once. */
const Reach: React.FC<{ chat: WholesaleChatState; able: boolean; setAble: (able: boolean) => void; onDone: () => void }> = ({ chat, able, setAble, onDone }) => {
    const c = useCopy();
    const [typed, setTyped] = useState(''), [wrong, setWrong] = useState(false), [busy, setBusy] = useState<'push' | 'contact' | null>(null);
    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!typed.trim()) return;
        setBusy('contact');
        try { await chat.leaveContact(typed.trim()); } catch { setWrong(true); } finally { setBusy(null); }
    };
    const push = async () => {
        setBusy('push');
        try { if (!await chat.takeNotices()) setAble(false); } catch { setAble(false); } finally { setBusy(null); }
    };
    const phone = window.matchMedia('(pointer: coarse)').matches;
    return (
        <section className="rounded-[24px] bg-blush p-4">
            <div className="flex items-start justify-between gap-2">
                <p className="text-[15px] font-bold leading-5">{chat.contact ? c('¿Te avisamos cuando contestemos?', 'Shall we tell you when we answer?', '我们回复时通知你？') : c('¿Dónde te avisamos si cierras la página?', 'Where do we tell you once you close the page?', '你关掉页面以后，我们怎么通知你？')}</p>
                <button type="button" onClick={() => { keep({ asked: true }); onDone(); }} aria-label={c('Ahora no', 'Not now', '先不用')} className="-m-2 grid h-10 w-10 flex-shrink-0 place-items-center rounded-full text-gray-600 hover:bg-white/70 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><X size={18} /></button>
            </div>
            {able && <Button block size="sm" className="mt-3" loading={busy === 'push'} icon={<BellRing size={16} />} onClick={() => void push()}>{phone ? c('Avisarme en este teléfono', 'Tell me on this phone', '在这台手机上通知我') : c('Avisarme en este navegador', 'Tell me in this browser', '在这个浏览器里通知我')}</Button>}
            {!chat.contact && (
                <form onSubmit={save} noValidate className="mt-2.5">
                    <div className="flex gap-2">
                        <input value={typed} onChange={e => { setTyped(e.target.value); setWrong(false); }} maxLength={120} autoComplete="tel" aria-invalid={wrong} aria-label={c('Tu WhatsApp o correo', 'Your WhatsApp or e-mail', '你的 WhatsApp 或邮箱')} placeholder={c('Tu WhatsApp o correo', 'Your WhatsApp or e-mail', '你的 WhatsApp 或邮箱')} className={`${inputClass} !py-2.5`} />
                        <Button type="submit" variant="secondary" size="md" className="flex-shrink-0" loading={busy === 'contact'}>{c('Guardar', 'Save', '保存')}</Button>
                    </div>
                    {wrong && <p role="alert" className="mt-1.5 text-[13px] font-medium text-red-700">{c('Escribe los 10 dígitos o tu correo completo.', 'Write the 10 digits or your whole e-mail address.', '请填 10 位号码，或完整的邮箱。')}</p>}
                </form>
            )}
            <p className="mt-2 text-[12px] leading-[17px] text-gray-600">{c('Solo para contestarte. ', 'Only to answer you. ', '只用来回复你。')}<Link to="/privacy-policy" className="underline underline-offset-2">{c('Privacidad', 'Privacy', '隐私')}</Link></p>
        </section>
    );
};

const day = (iso: string) => new Date(iso).toDateString();

/** The conversation from its first word to the field below. `about`: the product in sight. */
export const ChatPanel: React.FC<{ chat: WholesaleChatState; about: string | null; /** Pixels the keyboard covers. */ covered: number; onLeave: () => void }> = ({ chat, about, covered, onLeave }) => {
    const c = useCopy();
    const { language } = useLanguage();
    const locale = useLocale();
    const { formatCurrency } = useRegion();
    const [text, setText] = useState('');
    /** The product goes along with the next message, unless it is taken off. */
    const [without, setWithout] = useState<string | null>(null);
    const [asked, setAsked] = useState(() => !!now().asked), [able, setAble] = useAble();
    const [ordering, setOrdering] = useState<string | null>(null);
    const [sent, setSent] = useState(() => lastSent()?.list ?? null);
    const field = useRef<HTMLTextAreaElement>(null), photos = useRef<HTMLInputElement>(null), scroller = useRef<HTMLDivElement>(null), all = useRef<HTMLDivElement>(null);
    const list = useWholesaleList();
    const { messages, pending, orders, contact, notices, works } = chat;
    const topic = about && about !== without && !messages.some(m => m.side === 'customer' && m.about === about) ? about : null;

    const many = messages.length + pending.length;
    useFollow(scroller, all, many);
    // With a real keyboard one starts to type at once; on phones it would cover half of the conversation.
    useEffect(() => { if (window.matchMedia('(pointer: fine)').matches) field.current?.focus({ preventScroll: true }); }, []);

    const say = (words: string, file?: File) => { void chat.say({ text: words, about: topic, file }); };
    const submit = (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!text.trim()) return;
        say(text);
        setText('');
        field.current?.focus();
    };
    /** The list goes to the sales team the same way as with the button below, only that the conversation stays here. */
    const order = () => {
        const phone = savedPhone(), number = numberFor(list.list, phone);
        track('generate_lead', { method: 'chat', currency: 'MXN', value: list.total, products: list.lines.length });
        sentList('mayoreo', list.lines.map(p => p.code), list.total, list.lines.reduce((n, p) => n + list.order[p.id], 0));
        sendOrder({ number, list: list.list, shop: list.shop, city: list.city ?? '', phone, language });
        setSent(list.list);
        setOrdering(number);
        void chat.look().finally(() => setOrdering(null));
    };
    const canOrder = list.lines.length > 0 && !list.reading && list.list !== sent;
    const mine = messages.some(m => m.side === 'customer') || pending.some(p => !p.failed), answered = messages.some(m => m.side === 'team');
    const waitsFor = mine && messages[messages.length - 1]?.side !== 'team';
    /** Without a number we ask for one; with one, only for notices, while an answer is on its way. */
    const asks = mine && !asked && !notices && !!works && !ordering && pending.length === 0 && (!contact || (able && waitsFor));
    const first = [
        ...(about ? [QUESTIONS.stock(about)] : []), QUESTIONS.shipping(''), QUESTIONS.find(''), ...(orders.length > 0 || sent ? [QUESTIONS.order('')] : []),
    ].map(q => c(q.es, q.en, q.zh));
    useGoods();
    /** What the page itself says to one of these, or to the same in own words. */
    const atOnce = answersAtOnce(messages, goodsOf);
    const last = messages[messages.length - 1];
    const time = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    const bubble = (own: boolean) => `max-w-[84%] whitespace-pre-wrap break-words rounded-[20px] px-4 py-2.5 text-left text-[15px] leading-[21px] ${own ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-900'}`;
    const goods = (m: Pick<ChatMessage | Pending, 'text' | 'about'>) => [...new Set([...(m.about ? [m.about] : []), ...linkedGoods(m.text)])];
    /** How far the team's answers and one's own words go together: the time stands under the last of a row. */
    const ends = (i: number) => messages[i + 1]?.side !== messages[i].side || day(messages[i + 1].at) !== day(messages[i].at);

    return (
        <div className="flex h-full min-h-0 flex-col" style={{ paddingBottom: covered }}>
            <div ref={scroller} className="modern-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain"><div ref={all} className="space-y-2.5 px-4 py-4">
                {many === 0 && (
                    <>
                        <p className={bubble(false)}>{c('¡Hola! ¿Qué buscas para tu tienda? Escríbenos aquí: precios, existencia, envío o un pedido.', 'Hi! What are you looking for? Write to us here about prices, stock, shipping or an order.', '你好！想给店里进什么货？价格、库存、运费、下单，都可以在这里问。')}</p>
                        <div className="flex flex-col items-end gap-2 pt-2">{first.map(q => <button key={q} type="button" onClick={() => say(q)} className="min-h-11 max-w-[84%] rounded-[20px] border-[1.5px] border-gray-300 px-4 py-2 text-left text-[15px] font-semibold leading-[21px] hover:border-gray-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">{q}</button>)}</div>
                    </>
                )}
                {messages.map((m, i) => {
                    const own = m.side === 'customer', facts = atOnce.get(m.id), of = messages.slice(0, i + 1).reverse().find(x => x.about)?.about ?? null;
                    return (
                        <React.Fragment key={m.id}>
                            {(i === 0 || day(messages[i - 1].at) !== day(m.at)) && <p className="py-1 text-center text-[13px] text-gray-500 first-letter:uppercase">{new Date(m.at).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'short' })}</p>}
                            <div className={`flex flex-col gap-1.5 ${own ? 'items-end' : 'items-start'}`}>
                                {m.order && <Order number={m.order} order={orders.find(o => o.number === m.order)} />}
                                {goods(m).map(code => <Product key={code} code={code} onLeave={onLeave} />)}
                                {m.photo && <div className="w-[240px] max-w-full"><ImagesMessage content={{ images: [m.photo] }} /></div>}
                                {m.text && <p className={bubble(own)}><Words text={m.text} onLeave={onLeave} /></p>}
                                {ends(i) && <span className="flex items-center gap-1 px-1 text-xs text-gray-500">{!own && 'DESCU · '}{time(m.at)}{own && <CheckCheck size={14} className="text-gray-400" aria-label={c('Enviado', 'Sent', '已发送')} />}</span>}
                            </div>
                            {facts && <div className="flex flex-col items-start gap-1.5"><p className={bubble(false)}><Facts text={facts} about={of} /></p><span className="px-1 text-xs text-gray-500">{c('Respuesta automática', 'Automatic answer', '自动回复')}</span></div>}
                        </React.Fragment>
                    );
                })}
                {pending.map(p => (
                    <div key={p.mark} className="flex flex-col items-end gap-1.5">
                        {goods(p).map(code => <Product key={code} code={code} onLeave={onLeave} />)}
                        {p.preview && p.failed !== 'photo' && <img src={p.preview} alt="" className={`max-h-72 w-[240px] max-w-full rounded-[20px] object-cover ${p.failed ? 'opacity-60' : 'animate-pulse'}`} />}
                        {p.text && <p className={`${bubble(true)} ${p.failed ? 'opacity-60' : ''}`}>{p.text}</p>}
                        {p.failed === 'photo' ? <button type="button" onClick={() => chat.drop(p.mark)} className="flex min-h-9 items-center gap-1.5 rounded-full px-2 text-[13px] font-bold text-red-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><X size={14} />{c('No pude abrir esa foto. Manda otra.', "I couldn't open that photo. Send another one.", '这张照片打不开，换一张。')}</button>
                            : p.failed ? <button type="button" onClick={() => chat.again(p.mark)} className="flex min-h-9 items-center gap-1.5 rounded-full px-2 text-[13px] font-bold text-red-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><RotateCcw size={14} />{c('No se envió. Reintentar', 'Not sent. Try again', '没发出去，点这里重试')}</button>
                            : <span className="px-1 text-xs text-gray-500">{c('Enviando…', 'Sending…', '发送中…')}</span>}
                    </div>
                ))}
                {ordering && !messages.some(m => m.order === ordering) && <div className="flex flex-col items-end"><Order number={ordering} /></div>}
                {waitsFor && !answered && pending.length === 0 && !ordering && <AgentLine className="pt-1">{last && atOnce.has(last.id) ? c('Una persona de ventas también te contesta aquí. Si cierras la página, tu conversación no se pierde.', 'Somebody from sales answers you here too. If you close the page, your conversation is kept.', '销售也会在这里回复你。关掉页面，对话也不会丢。')
                    : c('Recibido. Te contestamos aquí; si cierras la página, tu conversación no se pierde.', 'Received. We answer here; if you close the page, your conversation is kept.', '收到了，我们会在这里回复。关掉页面，对话也不会丢。')}</AgentLine>}
                {mine && contact && !answered && pending.length === 0 && !ordering && <p className="px-1 text-[13px] text-gray-600">{c(`También te buscamos en ${/@/.test(contact) ? contact : phoneShown(contact)}.`, `We can also reach you at ${/@/.test(contact) ? contact : phoneShown(contact)}.`, `我们也可以用 ${/@/.test(contact) ? contact : phoneShown(contact)} 联系你。`)}</p>}
                {asks && <Reach chat={chat} able={able} setAble={setAble} onDone={() => setAsked(true)} />}
                {works === false && (
                    <div className="rounded-3xl bg-gray-100 p-4">
                        <p className="text-[15px] leading-[21px]">{c('No pude abrir el chat. Inténtalo otra vez o escríbenos por WhatsApp.', "I couldn't open the chat. Try again or write to us on WhatsApp.", '聊天没有打开。请再试一次，或者用 WhatsApp 联系我们。')}</p>
                        <div className="mt-2.5 flex flex-wrap gap-2"><Button size="sm" variant="secondary" onClick={() => void chat.look({ force: true })}>{c('Reintentar', 'Retry', '重试')}</Button><a href={whatsappLink('Hola, DESCU Mayoreo.')} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center px-2 text-sm font-bold text-whatsapp">WhatsApp {phoneShown(WHATSAPP)}</a></div>
                    </div>
                )}
            </div></div>

            <div className="flex-shrink-0 border-t border-gray-200 bg-white px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-2.5 md:pb-3">
                {canOrder && <Button block size="sm" variant="agent" className="mb-2" onClick={order}>{c(`Pedir mi lista aquí: ${list.lines.length} ${list.lines.length === 1 ? 'producto' : 'productos'}, ${formatCurrency(list.total, 'MXN')}`, `Order my list here: ${list.lines.length} ${list.lines.length === 1 ? 'product' : 'products'}, ${formatCurrency(list.total, 'MXN')}`, `在这里下单：${list.lines.length} 种商品，${formatCurrency(list.total, 'MXN')}`)}</Button>}
                {topic && many > 0 && (
                    <p className="mb-1.5 flex items-center gap-1 px-2 text-[13px] text-gray-600">{c('Sobre', 'About', '关于')} <span className="font-semibold text-gray-900">{topic}</span>
                        <button type="button" onClick={() => setWithout(topic)} aria-label={c('Quitar el producto', 'Take the product off', '去掉商品')} className="grid h-7 w-7 place-items-center rounded-full hover:bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><X size={14} /></button>
                    </p>
                )}
                <form onSubmit={submit} className="flex items-end rounded-[28px] bg-gray-100 p-1.5 focus-within:ring-2 focus-within:ring-brand-300">
                    <IconButton onClick={() => photos.current?.click()} aria-label={c('Mandar una foto', 'Send a photo', '发照片')}><ImagePlus size={21} /></IconButton>
                    <input ref={photos} type="file" accept="image/*" multiple hidden onChange={e => { const files = [...(e.target.files ?? [])].slice(0, 5); e.target.value = ''; files.forEach(f => say('', f)); }} />
                    <textarea
                        ref={field} rows={1} value={text} maxLength={MAX_TEXT} onChange={e => setText(e.target.value)}
                        onKeyDown={e => {
                            // Enter sends with a real keyboard; on phones it writes a new line and the button sends.
                            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); submit(); }
                        }}
                        placeholder={c('Escribe tu mensaje', 'Write your message', '写消息')} aria-label={c('Escribe tu mensaje', 'Write your message', '写消息')}
                        className="modern-scrollbar max-h-28 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-[10px] text-base leading-6 text-gray-900 placeholder-gray-600 outline-none [field-sizing:content]"
                    />
                    <button type="submit" disabled={!text.trim()} aria-label={c('Enviar', 'Send', '发送')} className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-full bg-gray-900 text-white transition-colors hover:bg-gray-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 disabled:bg-gray-300">{pending.some(p => !p.failed) ? <Loader2 size={20} className="animate-spin" /> : <ArrowUp size={20} strokeWidth={2.5} />}</button>
                </form>
            </div>
        </div>
    );
};
