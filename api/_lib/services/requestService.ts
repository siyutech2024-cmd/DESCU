import { supabase } from '../db/supabase.js';
import { isThing } from '../domain/headWord.js';
import { isAiConfigured } from '../lib/gemini.js';
import { withTimeout } from '../lib/limits.js';
import { createNotifications } from './notificationService.js';
import { understand, type SpokenLanguage } from './searchUnderstanding.js';
import { isNotInstalled } from './wholesaleCatalogue.js';

/** What sellers may call it: "una lap para la escuela" → laptop, computadora portátil. Without the model: the words as they were typed, and those of its `kind`. */
export const namesFor = async (q: string, language: SpokenLanguage, kind: string[] = []): Promise<string[]> => {
    const typed = q.toLowerCase(), meaning = isAiConfigured() ? await withTimeout(understand(q, language), 5000, 'Reading a request').catch(() => null) : null;
    return [...new Set([typed, ...(meaning?.words.length ? meaning.words : kind).map(w => w.toLowerCase())])];
};

interface Open { id: string; q: string; words: string[]; max_price: number | null; user_id: string | null; checked_at: string }
interface Fresh { id: string; title: string | null; title_es: string | null; price: number; currency: string | null; seller_id: string | null; listed_at: string }
const MANY = 1000, EACH = 20, KEPT_DAYS = 30;
const suits = (r: Open, p: Fresh): boolean =>
    Date.parse(p.listed_at) > Date.parse(r.checked_at) && (!r.user_id || p.seller_id !== r.user_id)
    && (r.max_price === null || ((p.currency || 'MXN') === 'MXN' && Number(p.price) <= Number(r.max_price))) && isThing(p.title_es || p.title || '', r.words);

/**
 * Every hour: what went on sale since the last look, for every open request. Members hear of it in DESCU; for the others it stands in
 * the back office. Returns for how many something came up.
 */
export const matchRequests = async (now = new Date()): Promise<number> => {
    const old = new Date(now.getTime() - KEPT_DAYS * 86_400_000).toISOString();
    const { data: open, error } = await supabase.from('buy_requests').select('id, q, words, max_price, user_id, checked_at').eq('status', 'open').gt('expires_at', now.toISOString()).order('checked_at').limit(MANY);
    if (error) { if (isNotInstalled(error)) return 0; throw error; }
    // Numbers and addresses of people without account do not outlive their request by more than a month.
    await supabase.from('buy_requests').delete().is('user_id', null).or(`closed_at.lt.${old},and(closed_at.is.null,expires_at.lt.${old})`);
    const requests = (open ?? []) as Open[];
    if (requests.length === 0) return 0;
    const { data: listed, error: failed } = await supabase.from('products').select('id, title, title_es, price, currency, seller_id, listed_at').eq('status', 'active').is('deleted_at', null)
        .gt('listed_at', requests[0].checked_at).order('listed_at', { ascending: false }).limit(MANY);
    if (failed) throw failed;
    const fresh = (listed ?? []) as Fresh[], finds = requests.map(r => ({ r, ids: fresh.filter(p => suits(r, p)).slice(0, EACH).map(p => p.id) })).filter(f => f.ids.length > 0);
    if (finds.length > 0) {
        const { data: noted, error: refused } = await supabase.from('buy_request_finds')
            .upsert(finds.flatMap(({ r, ids }) => ids.map(id => ({ request_id: r.id, product_id: id, told_at: r.user_id ? now.toISOString() : null }))), { onConflict: 'request_id,product_id', ignoreDuplicates: true }).select('request_id, product_id');
        if (refused) throw refused;
        const isNew = new Set((noted ?? []).map(n => `${n.request_id} ${n.product_id}`)), members = finds.filter(f => f.r.user_id);
        // Somebody whose own alert says the same hears of it from that one.
        const { data: alerts } = members.length > 0 ? await supabase.from('saved_searches').select('user_id, q').in('user_id', [...new Set(members.map(f => f.r.user_id!))]).eq('paused', false).gt('expires_at', now.toISOString()) : { data: [] };
        const alerted = new Set((alerts ?? []).map(a => `${a.user_id} ${(a.q ?? '').toLowerCase()}`));
        await createNotifications(members.filter(f => !alerted.has(`${f.r.user_id} ${f.r.q.toLowerCase()}`)).flatMap(({ r, ids }) => {
            const told = ids.filter(id => isNew.has(`${r.id} ${id}`));
            return told.length > 0 ? [{ userId: r.user_id!, type: 'search_match' as const, title: 'Novedades para tu búsqueda', body: r.q, data: { requestId: r.id, count: told.length, ids: told }, productId: told[0] }] : [];
        }));
    }
    const { error: unmarked } = await supabase.from('buy_requests').update({ checked_at: now.toISOString() }).eq('status', 'open').lte('checked_at', requests[requests.length - 1].checked_at);
    if (unmarked) throw unmarked;
    return finds.length;
};
