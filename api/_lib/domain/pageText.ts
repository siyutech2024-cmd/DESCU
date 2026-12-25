import { SHOP_TYPES, type ShopType } from './shops.js';

/**
 * The text of guides, wanted pages and themes, as it is written in the back office: a small part of Markdown (## ### - 1. | **bold** [words](/page))
 * and lines of their own in {{…}} that stand for goods, prices and sums of the day the page is read:
 *
 *   {{mayoreo: peluches, 8}}  {{mayoreo: "termo acero", 8}}   wholesale goods of a category, or found with words
 *   {{codigos: M-0001 M-0002}}                                 these wholesale goods
 *   {{codigos: M-0001 M-0002, calcetines}}                     these, and the way on to a category or to a search
 *   {{usado: "iphone 13", 6}}                                  second-hand listings
 *   {{cuenta: M-0001, 35}}                                     what is left when a pack is sold at 35 pesos each
 *   {{lista: papeleria, 3000}}                                 a first order for a kind of shop and a budget
 *   {{surtido: M-0001.12 M-0002.24}}                           a first order put together by hand, as in ?lista=…; without a number, the smallest there is
 *   {{busco: iphone-13-usado}}                                 the way to a wanted page
 *
 * Shared by the page people see, the one for search engines and the editor. No dependencies on either.
 */
export type Inline = { t: 'text' | 'bold'; text: string } | { t: 'link'; text: string; href: string };
export type Ask =
    | { do: 'mayoreo'; what: string; many: number }
    | { do: 'codigos'; codes: string[]; more?: string }
    | { do: 'usado'; what: string; many: number }
    | { do: 'cuenta'; code: string; price: number }
    | { do: 'lista'; shop: ShopType; budget: number }
    | { do: 'surtido'; items: { code: string; pieces: number }[] }
    | { do: 'busco'; slug: string };
export type Block =
    | { b: 'h2' | 'h3' | 'p'; text: Inline[] }
    | { b: 'ul' | 'ol'; items: Inline[][] }
    | { b: 'table'; head: Inline[][]; rows: Inline[][][] }
    | { b: 'ask'; ask: Ask };

/** Only pages of DESCU and secure addresses elsewhere become links. */
const HREF = /^(?:\/(?!\/)[^\s]*|https:\/\/[^\s]+)$/;
export const readInline = (text: string): Inline[] =>
    text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g).filter(Boolean).map((part): Inline => {
        if (/^\*\*[^*]+\*\*$/.test(part)) return { t: 'bold', text: part.slice(2, -2) };
        const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
        return link ? (HREF.test(link[2]) ? { t: 'link', text: link[1], href: link[2] } : { t: 'text', text: link[1] }) : { t: 'text', text: part };
    });
export const plainOf = (text: Inline[]): string => text.map(x => x.text).join('');

const CODE = /^[A-Za-z]{1,3}-\d{1,8}$/, MOST = 24;
const bare = (s: string) => s.trim().replace(/^["“”']+|["“”']+$/g, '').trim();
const number = (s: string | undefined) => Number(String(s ?? '').replace(/[^\d.]/g, ''));
/** What a line in {{…}} asks for; null when it makes no sense, and then nothing is shown in its place. */
export const readAsk = (line: string): Ask | null => {
    const m = /^\{\{\s*([a-zá]+)\s*:\s*(.+?)\s*\}\}$/i.exec(line.trim());
    if (!m) return null;
    const what = m[1].toLowerCase(), parts = m[2].split(','), first = bare(parts[0]), many = Math.min(MOST, Math.max(1, Math.round(number(parts[1])) || 8));
    switch (what) {
        case 'mayoreo': return first ? { do: 'mayoreo', what: first.slice(0, 80), many } : null;
        case 'usado': return first ? { do: 'usado', what: first.slice(0, 80), many } : null;
        case 'codigos': {
            const codes = [...new Set(m[2].split(/[\s,]+/).filter(c => CODE.test(c)).map(c => c.toUpperCase()))].slice(0, MOST), last = bare(parts[parts.length - 1]);
            const more = parts.length > 1 && last && !last.split(/\s+/).some(c => CODE.test(c)) ? last.slice(0, 80) : null;
            return codes.length > 0 ? { do: 'codigos', codes, ...(more && { more }) } : null;
        }
        case 'cuenta': return CODE.test(first) && number(parts[1]) > 0 ? { do: 'cuenta', code: first.toUpperCase(), price: number(parts[1]) } : null;
        case 'lista': { const shop = SHOP_TYPES.find(s => s === first), budget = number(parts[1]); return shop && budget >= 100 ? { do: 'lista', shop, budget } : null; }
        case 'surtido': {
            const items = new Map<string, number>();
            for (const word of m[2].split(/[\s,_]+/)) { const [code, pieces] = word.toUpperCase().split('.'); if (CODE.test(code) && !items.has(code) && items.size < MOST) items.set(code, Math.max(1, Math.round(number(pieces)) || 1)); }
            return items.size > 0 ? { do: 'surtido', items: [...items].map(([code, pieces]) => ({ code, pieces })) } : null;
        }
        case 'busco': return /^[a-z0-9-]{1,80}$/.test(first) ? { do: 'busco', slug: first } : null;
        default: return null;
    }
};

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map(c => readInline(c.trim()));
export const readText = (body: string): Block[] => {
    const lines = body.replace(/\r/g, '').split('\n'), out: Block[] = [];
    for (let i = 0; i < lines.length;) {
        const line = lines[i].trim();
        if (!line) { i++; continue; }
        if (/^\{\{.*\}\}$/.test(line)) { const ask = readAsk(line); if (ask) out.push({ b: 'ask', ask }); i++; continue; }
        const head = /^(#{1,4})\s+(.+)$/.exec(line);
        if (head) { out.push({ b: head[1].length < 3 ? 'h2' : 'h3', text: readInline(head[2]) }); i++; continue; }
        if (line.startsWith('|') && /^\|?[\s:|-]+\|?$/.test(lines[i + 1]?.trim() ?? '') && lines[i + 1].includes('-')) {
            const rows: Inline[][][] = [];
            let n = i + 2;
            for (; lines[n]?.trim().startsWith('|'); n++) rows.push(cells(lines[n]));
            out.push({ b: 'table', head: cells(line), rows });
            i = n;
            continue;
        }
        const listed = /^(?:([-*])|\d{1,2}[.)])\s+/;
        if (listed.test(line)) {
            const b = listed.exec(line)![1] ? 'ul' : 'ol', items: Inline[][] = [];
            for (; i < lines.length; i++) { const at = listed.exec(lines[i].trim()); if (!at || (at[1] ? 'ul' : 'ol') !== b) break; items.push(readInline(lines[i].trim().slice(at[0].length))); }
            out.push({ b, items });
            continue;
        }
        const said: string[] = [];
        for (; i < lines.length && lines[i].trim() && !/^(?:#{1,4}\s|\{\{|\||[-*]\s|\d{1,2}[.)]\s)/.test(lines[i].trim()); i++) said.push(lines[i].trim());
        if (said.length === 0) said.push(lines[i++].trim());
        out.push({ b: 'p', text: readInline(said.join(' ')) });
    }
    return out;
};
export const asksOf = (blocks: Block[]): Ask[] => blocks.flatMap(b => (b.b === 'ask' ? [b.ask] : []));

/** "Qué vender el 14 de febrero" → que-vender-el-14-de-febrero */
export const slugOf = (title: string): string =>
    title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
