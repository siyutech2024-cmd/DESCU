/**
 * The team can send a link that opens a conversation on any phone: /mayoreo?chat=<link>. It is a key, so it leaves the address
 * before anybody else reads that, the statistics of Google above all, and waits here until the conversation is open.
 */
const KEPT = 'descu.mayoreo.link';
const LINK = /^[\w-]{22}\.[0-9a-z]{3,6}\.[\w-]{20}$/;
export const isChatLink = (said: string | null): said is string => !!said && LINK.test(said);
let waiting: string | null | undefined;

/** Call once when the page opens. */
export const takeChatLink = (): void => {
    try {
        const { pathname, search, hash } = window.location, said = new URLSearchParams(search), link = said.get('chat');
        if (!isChatLink(link)) return;
        waiting = link;
        said.set('chat', '1');
        window.history.replaceState(window.history.state, '', `${pathname}?${said}${hash}`);
        sessionStorage.setItem(KEPT, link);
    } catch { /* then it lasts as long as the page */ }
};
export const chatLink = (): string | null => {
    if (waiting === undefined) { try { const kept = sessionStorage.getItem(KEPT); waiting = isChatLink(kept) ? kept : null; } catch { waiting = null; } }
    return waiting;
};
/** The conversation is open: from now on the browser has a key of its own. */
export const chatLinkUsed = (): void => {
    waiting = null;
    try { sessionStorage.removeItem(KEPT); } catch { /* it was never there */ }
};
