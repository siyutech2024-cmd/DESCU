import { ADMIN_ES } from './es';

/**
 * Admin language (中文 / Español).
 *
 * The admin screens are written with Chinese literals. Rather than threading a t() call
 * through every page, Spanish is applied at the DOM boundary: text nodes and a few
 * attributes under the admin root (and toasts / native dialogs) are rewritten from the
 * phrase table in ./es.ts, longest phrase first. Switching language reloads the page.
 */
export type AdminLang = 'zh' | 'es';
const KEY = 'admin_lang';
const CJK = /[一-鿿]/;

export const getAdminLang = (): AdminLang => {
    try {
        const saved = localStorage.getItem(KEY);
        if (saved === 'zh' || saved === 'es') return saved;
    } catch { /* storage unavailable */ }
    return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'es';
};

export const setAdminLang = (lang: AdminLang) => {
    try { localStorage.setItem(KEY, lang); } catch { /* ignore */ }
    window.location.reload();
};

/** Translate one string (no-op when it has no Chinese). Single characters only apply to short labels. */
export const translateToSpanish = (text: string): string => {
    if (!text || !CJK.test(text)) return text;
    let out = text;
    const short = text.length <= 14;
    for (const [zh, es] of ADMIN_ES) {
        if (zh.length === 1 && !short) continue;
        if (out.includes(zh)) out = out.split(zh).join(es ? ` ${es} ` : ' ');
        if (!CJK.test(out)) break;
    }
    return out.replace(/\s{2,}/g, ' ').replace(/\s+([,.:;!?)）])/g, '$1').replace(/([(（¿¡])\s+/g, '$1').trim();
};

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'] as const;

const translateNode = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
        const v = node.nodeValue ?? '';
        if (CJK.test(v)) {
            const lead = v.match(/^\s*/)?.[0] ?? '';
            const trail = v.match(/\s*$/)?.[0] ?? '';
            const next = lead + translateToSpanish(v) + trail;
            // Writing the same text again would notify the observer again, forever.
            if (next !== v) node.nodeValue = next;
        }
        return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.closest('[data-no-translate]')) return;
    for (const a of ATTRS) {
        const v = el.getAttribute(a);
        const next = v && CJK.test(v) ? translateToSpanish(v) : v;
        if (next && next !== v) el.setAttribute(a, next);
    }
    if (el instanceof HTMLInputElement && (el.type === 'button' || el.type === 'submit') && CJK.test(el.value)) el.value = translateToSpanish(el.value);
    if (el.tagName !== 'TEXTAREA') el.childNodes.forEach(translateNode); // what somebody typed stays as typed
};

/** Start translating the page; returns a stop function (restores native dialogs). */
export const startSpanishAdmin = (): (() => void) => {
    translateNode(document.body);
    const observer = new MutationObserver(records => {
        for (const r of records) {
            if (r.type === 'characterData') translateNode(r.target);
            else if (r.type === 'attributes') translateNode(r.target);
            else r.addedNodes.forEach(translateNode);
        }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });

    const { alert, confirm, prompt } = window;
    window.alert = (msg?: unknown) => alert.call(window, translateToSpanish(String(msg ?? '')));
    window.confirm = (msg?: string) => confirm.call(window, translateToSpanish(String(msg ?? '')));
    window.prompt = (msg?: string, def?: string) => prompt.call(window, translateToSpanish(String(msg ?? '')), def);
    const htmlLang = document.documentElement.lang;
    document.documentElement.lang = 'es';

    return () => {
        observer.disconnect();
        Object.assign(window, { alert, confirm, prompt });
        document.documentElement.lang = htmlLang;
    };
};
