import { supabase } from '../db/supabase.js';
import { isNotInstalled, lookAt, orNothing } from './wholesaleCatalogue.js';

/**
 * Hot words: what Google says Mexico searches today (its public feed), compared with what we have, and what our own visitors
 * looked for and did not find. News and football are most of it; the ones we have goods for come first in the back office.
 */
const FEED = 'https://trends.google.com/trending/rss?geo=MX';
export interface HotWord { word: string; traffic: number | null; news: string | null; since: string; goods: number; listings: number }
export interface MissingWord { q: string; side: string; searches: number; empty: number }

const plain = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
/** "<item><title>…</title><ht:approx_traffic>2000+</ht:approx_traffic>…" */
export const readTrends = (xml: string): { word: string; traffic: number | null; news: string | null }[] =>
    [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(([, item]) => {
        const of = (tag: string) => { const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(item); return m ? plain(m[1]) : ''; };
        const word = of('title').toLowerCase().slice(0, 80), traffic = Number(of('ht:approx_traffic').replace(/\D/g, ''));
        return word ? [{ word, traffic: traffic || null, news: of('ht:news_item_title').slice(0, 200) || null }] : [];
    });

const like = (word: string) => `%${word.replace(/[%_\\]/g, ' ').trim()}%`;
/** Goods are looked for the way customers do it: people type "munecas" and mean "muñecas". What only comes close does not count. */
const having = async (word: string): Promise<{ goods: number; listings: number }> => {
    if (word.length < 4) return { goods: 0, listings: 0 };
    const [shelf, listings] = await Promise.all([
        orNothing(lookAt({ q: word }, { per: 1 }), null).catch(() => null),
        supabase.from('products').select('id', { count: 'exact', head: true }).eq('status', 'active').is('deleted_at', null).ilike('title', like(word)),
    ]);
    return { goods: !shelf || shelf.near ? 0 : shelf.exact ?? shelf.designs, listings: listings.count ?? 0 };
};
/** The day in Mexico City. */
const today = () => new Date(Date.now() - 6 * 3_600_000).toISOString().slice(0, 10);

/** A few times a day: keeps what is searched now. Returns how many words. */
export const collectHotWords = async (fetchImpl: typeof fetch = fetch): Promise<number> => {
    const res = await fetchImpl(FEED, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'DESCU/1.0 (+https://descu.ai)' } });
    if (!res.ok) throw new Error(`Google Trends answered ${res.status}`);
    const words = readTrends(await res.text());
    if (words.length === 0) return 0;
    // One after the other: customers search at the same time.
    const rows: (Omit<HotWord, 'since'> & { day: string })[] = [];
    for (const w of words.slice(0, 40)) rows.push({ day: today(), ...w, ...await having(w.word) });
    const { error } = await supabase.from('hot_words').upsert(rows, { onConflict: 'day,word' });
    if (error) { if (isNotInstalled(error)) return 0; throw error; }
    return rows.length;
};

const DAYS = 10;
export const hotWords = async (): Promise<{ ready: boolean; google: HotWord[]; missing: MissingWord[] }> => {
    const since = new Date(Date.now() - DAYS * 86_400_000).toISOString().slice(0, 10);
    const [hot, searched] = await Promise.all([
        supabase.from('hot_words').select('*').gte('day', since).order('day', { ascending: false }).limit(1000),
        supabase.from('search_days').select('side, q, searches, empty, near').gte('day', since).limit(5000),
    ]);
    if (hot.error && !isNotInstalled(hot.error)) throw hot.error;
    const words = new Map<string, HotWord>();
    for (const r of hot.data ?? []) {
        const w = words.get(r.word);
        words.set(r.word, w ? { ...w, since: r.day, traffic: Math.max(w.traffic ?? 0, r.traffic ?? 0) || null } : { word: r.word, traffic: r.traffic, news: r.news, since: r.day, goods: r.goods, listings: r.listings });
    }
    const missing = new Map<string, MissingWord>();
    for (const r of searched.data ?? []) {
        const nothing = (r.empty ?? 0) + (r.near ?? 0);
        if (nothing === 0) continue;
        const key = `${r.side} ${r.q}`, m = missing.get(key) ?? { q: r.q, side: r.side, searches: 0, empty: 0 };
        missing.set(key, { ...m, searches: m.searches + r.searches, empty: m.empty + nothing });
    }
    return {
        ready: !hot.error,
        google: [...words.values()].sort((a, b) => Number(b.goods + b.listings > 0) - Number(a.goods + a.listings > 0) || (b.traffic ?? 0) - (a.traffic ?? 0)),
        missing: [...missing.values()].sort((a, b) => b.empty - a.empty).slice(0, 60),
    };
};
