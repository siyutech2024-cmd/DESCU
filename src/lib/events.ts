import type { EventName, Side, SiteEvent } from '../../api/_lib/schemas/events';
import { API_BASE_URL } from '@/services/apiConfig';
import { Capacitor } from '@capacitor/core';
import { cameFrom } from './cameFrom';

/**
 * What people look for, see, press and order. The order of the goods follows from it, and the back office shows it (数据).
 * It says nothing about who somebody is: `visitor` is a number this browser made up, and whoever asks browsers not to follow
 * them (Global Privacy Control) gets a new one every visit. The team's own browsers send nothing (`dontCount`).
 */
const VISITOR = 'descu.visitor.v1', VISIT = 'descu.visit.v1', TEAM = 'descu.team.v1', TOUCHED = 'descu.touched.v1';
const HALF_HOUR = 30 * 60_000, EVERY = 6_000, MOST = 50;

const uuid = (): string => {
    if (typeof (crypto as { randomUUID?: unknown }).randomUUID === 'function') return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
const isUuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f-]{36}$/.test(s);
const get = (store: () => Storage, key: string): string | null => { try { return store().getItem(key); } catch { return null; } };
const put = (store: () => Storage, key: string, value: string) => { try { store().setItem(key, value); } catch { /* then it is only for this page */ } };
const lasting = () => localStorage, passing = () => sessionStorage;

let visitor: string | undefined;
const whoever = (): string => {
    if (visitor) return visitor;
    const alone = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true, store = alone ? passing : lasting, kept = get(store, VISITOR);
    visitor = isUuid(kept) ? kept : uuid();
    put(store, VISITOR, visitor);
    return visitor;
};
let visit: { id: string; at: number } | undefined;
const thisVisit = (): string => {
    const now = Date.now();
    if (!visit) { const [id, at] = (get(passing, VISIT) ?? '').split(' '); if (isUuid(id)) visit = { id, at: Number(at) || 0 }; }
    visit = visit && now - visit.at < HALF_HOUR ? { ...visit, at: now } : { id: uuid(), at: now };
    put(passing, VISIT, `${visit.id} ${now}`);
    return visit.id;
};
const device = (): 'phone' | 'tablet' | 'computer' | 'app' => Capacitor.isNativePlatform() ? 'app' : matchMedia('(pointer: coarse)').matches ? (Math.min(screen.width, screen.height) < 700 ? 'phone' : 'tablet') : 'computer';

/** The team looks at goods all day; that says nothing about customers. Set when somebody opens the back office. */
export const dontCount = () => put(lasting, TEAM, '1');
const isTeam = () => get(lasting, TEAM) === '1' || (/^(localhost|127\.)/.test(location.hostname) || navigator.webdriver) && !(window as { countMe?: boolean }).countMe;

type Waiting = Omit<SiteEvent, 'ago'> & { at: number };
let waiting: Waiting[] = [], timer: ReturnType<typeof setTimeout> | undefined;

const send = (last = false) => {
    clearTimeout(timer);
    timer = undefined;
    while (waiting.length > 0) {
        const now = Date.now(), some = waiting.splice(0, MOST);
        const body = JSON.stringify({ visitor: whoever(), visit: thisVisit(), lang: document.documentElement.lang.slice(0, 2) || undefined, device: device(), source: cameFrom() ?? undefined, events: some.map(({ at, ...e }) => ({ ...e, ago: Math.max(0, now - at) })) });
        const to = `${API_BASE_URL}/api/e`;
        try {
            // When the page goes away only a beacon still arrives.
            if (last && navigator.sendBeacon?.(to, new Blob([body], { type: 'application/json' }))) continue;
            void fetch(to, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: body.length < 60_000 }).catch(() => undefined);
        } catch { /* never in the way */ }
    }
};

const pathNow = () => location.pathname.replace(/^\/(chat|user|orders)\/.+/, '/$1/…').slice(0, 120);
/** One thing that happened. Never fails and never waits. */
export const tell = (name: EventName, what: Omit<SiteEvent, 'name' | 'ago'> = {}): void => {
    try {
        if (isTeam()) return;
        waiting.push({ path: pathNow(), ...what, name, at: Date.now() });
        if (waiting.length >= MOST) send(); else timer ??= setTimeout(send, EVERY);
    } catch { /* never in the way */ }
};

// ---------- where a product was found ----------

export interface Found { surface: string; q?: string; grp?: string; pos?: number }
/** Read once per page, written on every press: what is put on the list later is known to come from that search. */
let touched: Record<string, Found> | undefined;
const found = (): Record<string, Found> => touched ??= (() => { try { return JSON.parse(get(passing, TOUCHED) ?? '{}') as Record<string, Found>; } catch { return {}; } })();
const isItem = (id: string) => /^([A-Z]{1,3}-\d{1,9}|[0-9a-f]{8}-[0-9a-f-]{27})$/.test(id);

/** Somebody opened a product from a place on the page. */
export const pressed = (side: Side, item: string, from: Found): void => {
    if (!isItem(item)) return;
    const all = found();
    delete all[item];
    all[item] = from;
    const keys = Object.keys(all);
    for (const old of keys.slice(0, Math.max(0, keys.length - 200))) delete all[old];
    put(passing, TOUCHED, JSON.stringify(all));
    tell('click', { side, items: [item], ...(from.pos ? { pos: [from.pos] } : {}), surface: from.surface, q: from.q, grp: from.grp });
};
/** What happens to a product afterwards, together with the search or place it came from. */
export const about = (name: EventName, side: Side, item: string, more: Omit<SiteEvent, 'name' | 'side' | 'items' | 'ago'> = {}): void => {
    if (!isItem(item)) return;
    const from = found()[item];
    tell(name, { side, items: [item], ...(from ? { surface: from.surface, q: from.q, grp: from.grp, ...(from.pos ? { pos: [from.pos] } : {}) } : {}), ...more });
};
/** A list that goes out, one event per search its goods came from, so that every search gets what it brought. */
export const sentList = (side: Side, items: string[], value: number, pieces: number): void => {
    const by = new Map<string, string[]>();
    for (const i of items.filter(isItem)) { const q = found()[i]?.q ?? ''; by.set(q, [...(by.get(q) ?? []), i]); }
    let first = true;
    for (const [q, some] of by.size > 0 ? by : [['', []] as [string, string[]]]) {
        for (let i = 0; i === 0 || i < some.length; i += 100) { tell(first ? 'lead' : 'list', { side, items: some.slice(i, i + 100), q: q || undefined, ...(first ? { value, n: pieces } : {}), extra: { products: items.length } }); first = false; }
    }
};

// ---------- what was in sight ----------

interface Sight { side: Side; item: string; from: Found }
const watched = new WeakMap<Element, Sight>(), since = new WeakMap<Element, ReturnType<typeof setTimeout>>();
let eye: IntersectionObserver | undefined, sights: Sight[] = [], sightTimer: ReturnType<typeof setTimeout> | undefined;
const already = new Set<string>();
const tellSights = () => {
    clearTimeout(sightTimer);
    sightTimer = undefined;
    const by = new Map<string, Sight[]>();
    for (const s of sights) { const k = JSON.stringify([s.side, s.from.surface, s.from.q, s.from.grp]); by.set(k, [...(by.get(k) ?? []), s]); }
    sights = [];
    for (const some of by.values()) tell('seen', { side: some[0].side, items: some.map(s => s.item), pos: some.map(s => s.from.pos ?? 0), surface: some[0].from.surface, q: some[0].from.q, grp: some[0].from.grp });
};
const noteSight = (el: Element) => {
    const s = watched.get(el);
    eye?.unobserve(el);
    if (!s) return;
    // Once per place and visit to the page.
    const key = `${location.pathname}|${s.from.surface}|${s.from.q ?? ''}|${s.item}`;
    if (already.has(key)) return;
    if (already.size > 5000) already.clear();
    already.add(key);
    sights.push(s);
    if (sights.length >= 80) tellSights(); else sightTimer ??= setTimeout(tellSights, 4000);
};
/** Counts as seen when half of it was in sight for more than half a second. For `ref`; returns how to stop. */
export const watch = (el: Element, sight: Sight): (() => void) => {
    if (typeof IntersectionObserver === 'undefined' || !isItem(sight.item)) return () => undefined;
    eye ??= new IntersectionObserver(entries => {
        for (const e of entries) {
            clearTimeout(since.get(e.target));
            if (e.intersectionRatio >= 0.5) since.set(e.target, setTimeout(noteSight, 600, e.target));
        }
    }, { threshold: [0, 0.5] });
    watched.set(el, sight);
    eye.observe(el);
    return () => { clearTimeout(since.get(el)); eye?.unobserve(el); };
};

// ---------- pages and presses ----------

/** Pages where what is written on a button or link can be about people. */
const PRIVATE = /^\/(chat|orders|profile|notifications|ventas|user|saved|payment-success|eliminar-cuenta|admin)/;
/** What stands on it, unless it could name somebody or be long. */
const labelOf = (el: Element): string => {
    const said = (el.getAttribute('data-say') ?? el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
    return said.length > 48 || /\d{6,}|@/.test(said) ? '' : said;
};
let page: { path: string; at: number; away: number; hidden: number; depth: number } | undefined;
const depthNow = () => { const h = document.documentElement.scrollHeight; return h > 0 ? Math.min(100, Math.round((scrollY + innerHeight) / h * 100)) : 0; };
const leave = () => {
    if (!page) return;
    const seconds = Math.round((Date.now() - page.at - page.away - (page.hidden ? Date.now() - page.hidden : 0)) / 1000);
    tellSights();
    if (seconds > 0) tell('leave', { path: page.path, n: Math.min(seconds, 3600), extra: { depth: page.depth } });
    page = undefined;
};
/** Another address: one page ends, the next begins. */
export const turnPage = (path: string): void => {
    if (page?.path === path) return;
    leave();
    page = { path: path.slice(0, 120), at: Date.now(), away: 0, hidden: 0, depth: 0 };
    tell('page', { path: page.path });
};

/** Once, when the app starts. */
export const startCounting = (): void => {
    addEventListener('scroll', () => { if (page) page.depth = Math.max(page.depth, depthNow()); }, { passive: true });
    document.addEventListener('click', e => {
        const el = (e.target as Element | null)?.closest?.('a, button, [role=button], [role=tab], [role=radio], summary');
        if (!el || PRIVATE.test(location.pathname)) return;
        // Cards say more than this themselves.
        if (el.closest('[data-card]')) return;
        const label = labelOf(el), to = el.getAttribute('href')?.replace(/^https?:\/\/(www\.)?descu\.ai/, '').split('?')[0].slice(0, 60);
        if (label || to) tell('tap', { extra: { ...(label ? { label } : {}), ...(to ? { to } : {}) } });
    }, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') { if (page) page.hidden = Date.now(); tellSights(); send(true); } else if (page?.hidden) { page.away += Date.now() - page.hidden; page.hidden = 0; }
    });
    addEventListener('pagehide', () => { leave(); send(true); });
};
/** For tests. */
export const waitingNow = () => waiting;
export const forgetAll = () => { waiting = []; sights = []; already.clear(); touched = undefined; visitor = undefined; visit = undefined; page = undefined; clearTimeout(timer); timer = undefined; };
