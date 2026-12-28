import type { WholesaleProduct } from './wholesaleOrder.js';

/**
 * /promo: promotions of other shops, one line each. The link goes straight to the shop; below them stand our own goods of the kind.
 * They are written down in the back office (促销页) and kept as one list in `system_settings`.
 */
export interface Promo {
    id: string; name: string; shop: string;
    /** The page of the shop itself, without what others added to count visits. */
    url: string;
    /** The picture the shop shows for it. */
    image: string | null;
    price: number; was: number | null;
    /** Its last day (YYYY-MM-DD), when the shop says one. */
    ends: string | null;
    /** The day somebody saw this price in the shop. */
    seen: string;
    /** Our goods of the kind, by code, and the words that find more of them. */
    goods: string[]; q: string | null;
    /** Ended by hand: sold out, or the price went up. `ends` is then the day somebody saw it. */
    over: boolean;
}
/** As everybody reads it. */
export interface PromoCard extends Pick<Promo, 'id' | 'name' | 'shop' | 'url' | 'image' | 'price' | 'was' | 'ends' | 'seen'> {
    /** Percent less than before. */
    off: number | null;
    /** The way to our goods of the kind, and what the cheapest costs per piece. */
    own: { from: number; path: string } | null;
}
/** Five a page, so that it stays short however many there are. */
export const PER_PAGE = 5;
/** One page of it. What has ended stands on the last one; the goods belong to the promotions of this page. */
export interface PromoView { today: string; page: number; pages: number; promos: PromoCard[]; over: PromoCard[]; goods: WholesaleProduct[] }

/** Without a last day a price is believed for a week after somebody saw it. */
export const BELIEVED_DAYS = 7;
/** What has ended stays on the page a little, and on the list of the back office longer. */
const SHOWN_DAYS = 14, KEPT_DAYS = 90;

export const dayInMexico = (now: Date = new Date()): string => now.toLocaleDateString('sv-SE', { timeZone: 'America/Mexico_City' });
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const lastDay = (p: Pick<Promo, 'ends' | 'seen'>): string => p.ends ?? addDays(p.seen, BELIEVED_DAYS);
export const isOver = (p: Pick<Promo, 'ends' | 'seen' | 'over'>, today: string): boolean => p.over || lastDay(p) < today;

/** What ends first stands first; what says no day comes after, the newest first. What has ended is apart, the latest first. */
export const inOrder = <T extends Promo>(promos: T[], today: string): { live: T[]; over: T[] } => ({
    live: promos.filter(p => !isOver(p, today)).sort((a, b) => (a.ends ?? '9').localeCompare(b.ends ?? '9') || b.seen.localeCompare(a.seen)),
    over: promos.filter(p => isOver(p, today)).sort((a, b) => lastDay(b).localeCompare(lastDay(a))),
});
export const stillShown = (p: Promo, today: string): boolean => lastDay(p) >= addDays(today, -SHOWN_DAYS);
export const stillKept = (p: Promo, today: string): boolean => lastDay(p) >= addDays(today, -KEPT_DAYS);

export const offOf = (p: Pick<Promo, 'price' | 'was'>): number | null => (p.was !== null && p.was > p.price ? Math.round((1 - p.price / p.was) * 100) || null : null);
/** What there is to say about its time. */
export const timeOf = (p: Pick<Promo, 'ends' | 'seen'>, today: string): { is: 'today' | 'tomorrow' | 'until' | 'seen'; day: string } =>
    (p.ends === null ? { is: 'seen', day: p.seen } : { is: p.ends === today ? 'today' : p.ends === addDays(today, 1) ? 'tomorrow' : 'until', day: p.ends });

/** Sites that collect the offers of others: neither their links nor their pictures belong here. */
const COLLECTORS = /(^|\.)(promodescuentos|pepper|cazaofertas|picodi|radarcupon|cuponation|cuponatic|soicos)\./i;
export const isCollector = (url: string): boolean => { try { return COLLECTORS.test(new URL(url).hostname); } catch { return false; } };
/** What only counts where somebody came from, or pays whoever sent them. */
const COUNTING = /^(utm_\w+|[gdwf]?clid|gbraid|wbraid|fbclid|msclkid|irclickid|irgwc|matt_\w+|tag|linkcode|linkid|ascsubtag|camp|creative|creativeasin|ref_?|aff\w*|sub_?id\w*|clickid|cjdata|cjevent|awc|ranmid|raneaid|ransiteid|srsltid)$/i;
export const cleanLink = (raw: string): string => {
    const url = new URL(raw);
    // Amazon writes the search somebody came from into the address; the article, its size and the seller are enough.
    const article = /(^|\.)amazon\.[a-z.]+$/i.test(url.hostname) ? /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?]|$)/i.exec(url.pathname) : null;
    if (article) {
        url.pathname = `/dp/${article[1].toUpperCase()}`;
        for (const key of [...url.searchParams.keys()]) if (!['smid', 'th', 'psc'].includes(key)) url.searchParams.delete(key);
    }
    for (const key of [...url.searchParams.keys()]) if (COUNTING.test(key)) url.searchParams.delete(key);
    url.hash = '';
    return url.toString();
};
