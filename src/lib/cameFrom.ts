/**
 * Where somebody came from: the link of a post says so (utm_source, utm_medium, utm_campaign, utm_content; the back office makes them),
 * or else the site the link was on. The last one counts, for thirty days. An order says it, so the sales team sees which
 * post brings customers. It names a place, never a person.
 */
const KEY = 'descu.from.v1';
const DAYS = 30;
const clean = (s: string | null) => (s ?? '').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').trim().slice(0, 40);
/** The server takes 130 letters. */
const MOST = 125;

/** Call once when the page opens. */
export const noteSource = (address: URL = new URL(window.location.href), referrer: string = document.referrer): void => {
    try {
        const said = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].map(k => clean(address.searchParams.get(k))).filter(Boolean);
        let from = said.join(' / ').slice(0, MOST).trim();
        if (!address.searchParams.get('utm_source')) {
            const host = referrer ? new URL(referrer).hostname.replace(/^(www|m|l|lm)\./, '') : '';
            if (!host || host === address.hostname || host.endsWith('descu.ai')) return;
            from = clean(host);
        }
        localStorage.setItem(KEY, JSON.stringify({ from, at: Date.now() }));
    } catch { /* then nobody knows, and nothing else changes */ }
};
export const cameFrom = (): string | null => {
    try {
        const { from, at } = JSON.parse(localStorage.getItem(KEY) || 'null') ?? {};
        return typeof from === 'string' && from && Date.now() - at < DAYS * 86_400_000 ? from : null;
    } catch {
        return null;
    }
};
