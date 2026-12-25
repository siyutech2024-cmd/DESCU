import type { Plugin } from 'vite';
import { ACCOUNT_DELETION } from '../src/content/accountDeletion';
import { CONTACT } from '../src/content/contact';
import { PRIVACY } from '../src/content/privacyPolicy';
import { SHIPPING_RETURNS } from '../src/content/shippingReturns';
import { TERMS } from '../src/content/terms';
import type { TextPage } from '../src/content/textPage';
import type { Language } from '../src/types';

/**
 * Google Play and Google's shop checkers look for these pages, and not every reader (they, assistants, link previews) runs
 * JavaScript. The build gives each one an HTML file of its own with the text in <noscript>; people get the app as always.
 */

const safe = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rich = (text: string) => safe(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((\/[^)]+)\)/g, '<a href="https://descu.ai$2">$1</a>')
    .replace(/\[([^\]]+)\]\(((?:https|mailto):[^)]+)\)/g, '<a href="$2">$1</a>')
    .split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('\n');
const list = (items: string[]) => `<ul>${items.map(item => `<li>${safe(item)}</li>`).join('')}</ul>`;

const deletion = (lang: 'es' | 'en') => {
    const t = ACCOUNT_DELETION[lang];
    return `<h1>${safe(t.heading)}</h1>\n<p>${safe(t.steps)}</p>\n<h2>${safe(t.deletedTitle)}</h2>\n${list(t.deleted)}\n<h2>${safe(t.keptTitle)}</h2>\n${list(t.kept)}\n${rich(t.locked)}`;
};
const written = (path: string, text: Record<Language, TextPage>): ReadablePage => ({
    path, title: `${text.es.title} | DESCU`, description: text.es.desc,
    body: lang => `<h1>DESCU: ${safe(text[lang].title)}</h1>\n<p>${safe(text[lang].lastUpdated)}</p>\n${text[lang].sections.map(s => `<h2>${safe(s.title)}</h2>\n${rich(s.content)}`).join('\n')}`,
});

interface ReadablePage { path: string; title: string; description: string; body: (lang: 'es' | 'en') => string }

export const READABLE_PAGES: ReadablePage[] = [
    { path: '/eliminar-cuenta', title: `${ACCOUNT_DELETION.es.title} | DESCU`, description: `${ACCOUNT_DELETION.es.heading} ${ACCOUNT_DELETION.es.steps}`, body: deletion },
    written('/privacy-policy', PRIVACY), written('/envios-y-devoluciones', SHIPPING_RETURNS), written('/terminos', TERMS), written('/contacto', CONTACT),
];

/** The app's index.html with the page's own title, address and text. */
export const readablePage = (shell: string, page: ReadablePage): string => {
    const url = `https://descu.ai${page.path}`;
    const swap = (html: string, what: RegExp, by: string) => {
        if (!what.test(html)) throw new Error(`index.html changed: ${what} is not there`);
        return html.replace(what, () => by);
    };
    let html = shell;
    html = swap(html, /<title>[^<]*<\/title>/, `<title>${safe(page.title)}</title>`);
    html = swap(html, /<meta name="title"[^>]*>/, `<meta name="title" content="${safe(page.title)}" />`);
    html = swap(html, /<meta name="description"[^>]*>/, `<meta name="description" content="${safe(page.description)}" />`);
    html = swap(html, /<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}" />`);
    html = swap(html, /<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${url}" />`);
    html = swap(html, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${safe(page.title)}" />`);
    html = swap(html, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${safe(page.description)}" />`);
    html = html.replace(/\s*<link rel="alternate" hreflang="[^>]*>/g, '');
    return swap(html, /<div id="root"><\/div>/, `<div id="root"><noscript>\n<main lang="es">\n${page.body('es')}\n</main>\n<hr>\n<main lang="en">\n${page.body('en')}\n</main>\n</noscript></div>`);
};

export const readablePages = (): Plugin => ({
    name: 'readable-pages',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
        const shell = bundle['index.html'];
        if (shell?.type !== 'asset') return this.error('index.html is not in the build');
        for (const page of READABLE_PAGES) this.emitFile({ type: 'asset', fileName: `${page.path.slice(1)}/index.html`, source: readablePage(String(shell.source), page) });
    },
});
