import { useCallback, useEffect, useRef, useState } from 'react';
import { useLanguage } from '@/i18n';
import { cameFrom } from '@/lib/cameFrom';
import { track } from '@/lib/track';
import { keyBytes, pushState } from '@/features/notifications/push';
import { list } from '../listStore';
import { savedPhone } from '../phone';
import { lastSent } from '../sentOrder';
import type { ChatMessage, ChatNews, ChatOrder } from '../../../../api/_lib/domain/wholesaleChat';
import { chatLink, chatLinkUsed } from './chatLink';
import { joined, keep, newMark, now, post, smallPhoto, spare, type Sent } from './chatStore';

/** On its way, or not gone: with what it takes to try again. */
export interface Pending { mark: string; text: string; about: string | null; file?: File; preview?: string; /** `photo`: that file is no picture, and trying again does not help. */ failed: false | 'sending' | 'photo'; at: string }
interface Known { messages: ChatMessage[]; orders: ChatOrder[]; unread: number; contact: string; notices: boolean; publicKey: string | null }
const NOTHING: Known = { messages: [], orders: [], unread: 0, contact: '', notices: false, publicKey: null };

/** How often it asks for news, in ms: while they talk, when it has gone quiet, and with the conversation put away. */
const TALKING = 5_000, QUIET = 15_000, ASLEEP = 40_000, AWAY = 30_000, COLD = 120_000;
const MINUTE = 60_000, DAY = 86_400_000;
/** An order that nobody finds is not asked about forever. */
const TRIES = 3;

/**
 * The conversation of this browser with the wholesale team. It asks the server for news while the page is in sight and there is
 * something to hear of: a conversation, or an order that was sent from here. Until then nothing is asked and nothing is kept.
 */
export const useWholesaleChat = (open: boolean, town: string) => {
    const { language } = useLanguage();
    const [known, setKnown] = useState<Known>(NOTHING);
    const [pending, setPending] = useState<Pending[]>([]);
    const [has, setHas] = useState(() => !!now().key);
    /** null: nothing was asked yet. */
    const [works, setWorks] = useState<boolean | null>(null);
    const last = useRef(0), read = useRef(0), heard = useRef(Date.now()), tried = useRef(new Map<string, number>()), linked = useRef(chatLink()), latest = useRef(Date.now());

    const about = useCallback(() => ({ language, source: cameFrom(), city: list().city ?? town, shop: list().shop, contact: savedPhone() }), [language, town]);
    const take = useCallback((news: ChatNews) => {
        const { messages, orders, unread, contact, notices, publicKey } = news;
        if (news.key) { keep({ key: news.key, spare: undefined }); last.current = 0; }
        if (news.gone && !news.key) { keep({ key: undefined, order: undefined }); last.current = 0; setKnown({ ...NOTHING, publicKey }); setHas(false); return; }
        if (messages.some(m => m.id > last.current)) heard.current = Date.now();
        last.current = Math.max(last.current, ...messages.map(m => m.id));
        if (messages.length > 0) latest.current = Date.parse(messages[messages.length - 1].at);
        setHas(!!now().key);
        setKnown(k => ({ messages: news.key ? messages : joined(k.messages, messages), orders: orders.length > 0 ? [...new Map([...k.orders, ...orders].map(o => [o.number, o])).values()] : k.orders, unread, contact, notices, publicKey }));
    }, []);

    // One question after the other: the first answer brings the key that the next one needs.
    const turn = useRef<Promise<unknown>>(Promise.resolve());
    const next = useCallback(<T,>(work: () => Promise<T>): Promise<T> => { const mine = turn.current.catch(() => undefined).then(work); turn.current = mine; return mine; }, []);

    /** An order that was sent from here and is not in the conversation yet. */
    const newOrder = useCallback(() => { const sent = lastSent(); return sent && sent.number !== now().order && (tried.current.get(sent.number) ?? 0) < TRIES ? sent : null; }, []);
    const look = useCallback((how: { force?: boolean } = {}) => next(async () => {
        const order = newOrder(), { key } = now();
        if (!key && !order && !linked.current && !how.force) return;
        if (order) tried.current.set(order.number, (tried.current.get(order.number) ?? 0) + 1);
        try {
            const news = await post<ChatNews>('', { key, spare: spare(), link: linked.current, after: last.current, read: read.current || undefined, ...(order ? { order: { number: order.number, list: order.list } } : {}), ...about() });
            if (linked.current) { linked.current = null; chatLinkUsed(); }
            if (order && news.known) keep({ order: order.number });
            take(news);
            setWorks(true);
        } catch { setWorks(w => w ?? false); }
    }), [next, newOrder, take, about]);

    /** A link that was opened while the page was there already. */
    const follow = useCallback((link: string) => { linked.current = link; void look({ force: true }); }, [look]);

    // While somebody looks: often while they talk, now and then otherwise.
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined, alive = true;
        const wait = () => { const quiet = Date.now() - heard.current; return !open ? (Date.now() - latest.current < 2 * DAY ? AWAY : COLD) : quiet < 3 * MINUTE ? TALKING : quiet < 15 * MINUTE ? QUIET : ASLEEP; };
        const again = async (force = false) => {
            clearTimeout(timer);
            if (document.visibilityState === 'visible') await look({ force });
            if (alive) { clearTimeout(timer); timer = setTimeout(() => void again(), wait()); }
        };
        if (open) heard.current = Date.now();
        void again(open);
        // An order goes out by WhatsApp, which takes the page away at the same moment: it is said on the way out.
        const seen = () => {
            if (document.visibilityState === 'visible') { void again(); return; }
            const order = newOrder(), { key } = now();
            if (!key && !order) return;
            if (order) tried.current.set(order.number, (tried.current.get(order.number) ?? 0) + 1);
            post<ChatNews>('', { key, spare: spare(), after: last.current, left: true, ...(order ? { order: { number: order.number, list: order.list } } : {}), ...about() }, true)
                .then(news => { if (order && news.known) keep({ order: order.number }); take(news); setWorks(true); }, () => undefined);
        };
        document.addEventListener('visibilitychange', seen);
        // On a computer WhatsApp opens beside the page: then it stays in sight.
        const watch = setInterval(() => { if (document.visibilityState === 'visible' && newOrder()) void look(); }, 3_000);
        return () => { alive = false; clearTimeout(timer); clearInterval(watch); document.removeEventListener('visibilitychange', seen); };
    }, [open, look, newOrder, take, about]);

    // What is in sight has been read.
    const newest = known.messages.reduce((n, m) => (m.side === 'team' ? Math.max(n, m.id) : n), 0);
    useEffect(() => {
        if (!open || newest <= read.current) return;
        read.current = newest;
        setKnown(k => ({ ...k, unread: 0 }));
        void look();
    }, [open, newest, look]);
    const send = useCallback((p: Pending) => next(async () => {
        let photo: string | undefined;
        try {
            photo = p.file && await smallPhoto(p.file);
        } catch {
            setPending(all => all.map(x => (x.mark === p.mark ? { ...x, failed: 'photo' } : x)));
            return;
        }
        try {
            const { message, key } = await post<Sent>('/messages', { key: now().key, spare: spare(), mark: p.mark, text: p.text, about: p.about, photo, ...about() });
            if (key) keep({ key, spare: undefined });
            setHas(true);
            heard.current = Date.now();
            setKnown(k => ({ ...k, messages: joined(k.messages, [message]) }));
            setPending(all => all.filter(x => x.mark !== p.mark));
            if (p.preview) setTimeout(() => URL.revokeObjectURL(p.preview!), 10_000);
            setWorks(true);
        } catch {
            setPending(all => all.map(x => (x.mark === p.mark ? { ...x, failed: 'sending' } : x)));
        }
    }), [next, about]);
    const say = useCallback((said: { text?: string; about?: string | null; file?: File }) => {
        if (!now().key) track('mayoreo_chat_started');
        const p: Pending = { mark: newMark(), text: said.text?.trim() ?? '', about: said.about ?? null, file: said.file, preview: said.file && URL.createObjectURL(said.file), failed: false, at: new Date().toISOString() };
        setPending(all => [...all, p]);
        return send(p);
    }, [send]);
    const again = useCallback((mark: string) => {
        const p = pending.find(x => x.mark === mark);
        if (!p) return;
        setPending(all => all.map(x => (x.mark === mark ? { ...x, failed: false } : x)));
        void send(p);
    }, [pending, send]);
    /** Something that cannot be sent goes away. */
    const drop = useCallback((mark: string) => setPending(all => all.filter(x => { if (x.mark === mark && x.preview) URL.revokeObjectURL(x.preview); return x.mark !== mark; })), []);

    /** Rejects when it is no telephone and no e-mail address. */
    const leaveContact = useCallback((contact: string) => next(async () => {
        const said = await post<{ contact: string; notices: boolean }>('/reach', { key: now().key, contact });
        setKnown(k => ({ ...k, ...said }));
        track('mayoreo_chat_contact');
    }), [next]);
    /** Answers come to this browser with the page closed. From a tap: browsers only ask then. false: it said no. */
    const takeNotices = useCallback(async (): Promise<boolean> => {
        if (!known.publicKey || await pushState() === 'none') return false;
        if (Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') return false;
        await navigator.serviceWorker.register('/sw.js');
        const worker = await navigator.serviceWorker.ready;
        const sub = await worker.pushManager.getSubscription() ?? await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(known.publicKey) }), { endpoint, keys } = sub.toJSON();
        const said = await next(() => post<{ contact: string; notices: boolean }>('/reach', { key: now().key, push: { address: endpoint, keys } }));
        setKnown(k => ({ ...k, ...said }));
        track('mayoreo_chat_notices');
        return said.notices;
    }, [known.publicKey, next]);

    return { ...known, pending, has, works, say, again, drop, look, follow, leaveContact, takeNotices };
};
export type WholesaleChatState = ReturnType<typeof useWholesaleChat>;
