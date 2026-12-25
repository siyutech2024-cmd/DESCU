import React from 'react';
import { Link } from 'react-router-dom';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { buttonClass } from '@/components/ui/primitives';
import { unitOf, wholesaleCategoryPath, wholesalePath } from '@/features/mayoreo/order';
import { SmallPicture } from '@/features/mayoreo/ProductPicture';
import { pagePath, stockPath, type Part } from '../../../api/_lib/domain/pages';
import { readText, type Block, type Inline } from '../../../api/_lib/domain/pageText';
import { slugTitle } from '../../../api/_lib/seo/wholesaleText';
import { Goods, Listings } from './Cards';

const away = 'font-semibold text-brand-700 underline underline-offset-2';
const Words: React.FC<{ children: Inline[] }> = ({ children }) => (
    <>{children.map((x, i) => (x.t === 'bold' ? <strong key={i} className="font-semibold text-gray-900">{x.text}</strong> : x.t === 'link' ? (x.href.startsWith('/') ? <Link key={i} to={x.href} className={away}>{x.text}</Link> : <a key={i} href={x.href} rel="noopener noreferrer" target="_blank" className={away}>{x.text}</a>) : x.text))}</>
);
const wide = 'my-7';
const Filled: React.FC<{ part: Part; surface: string }> = ({ part: p, surface }) => {
    const c = useCopy(), { language } = useLanguage(), { formatCurrency } = useRegion(), money = (n: number) => formatCurrency(n, 'MXN');
    if (!p) return null;
    switch (p.is) {
        case 'goods': return (
            <div className={wide}>
                <Goods goods={p.goods} surface={surface} />
                {(p.slug || p.q) && <Link to={p.slug ? wholesaleCategoryPath(p.slug) : `/mayoreo?q=${encodeURIComponent(p.q!)}`} className={buttonClass('secondary', 'md', 'mt-5')}><span className="truncate">{p.slug ? c(`Ver todo: ${slugTitle(p.slug, 'es')}`, `See all: ${slugTitle(p.slug, 'en')}`, `看全部：${slugTitle(p.slug, 'zh')}`) : c(`Ver más: ${p.q}`, `See more: ${p.q}`, `看更多：${p.q}`)}</span></Link>}
            </div>
        );
        case 'listings': return <div className={wide}><Listings listings={p.listings} surface={surface} /><Link to={`/buscar?q=${encodeURIComponent(p.q)}`} className={buttonClass('secondary', 'md', 'mt-5')}>{c('Ver más', 'See more', '看更多')}</Link></div>;
        case 'sum': {
            const unit = unitOf(p.product, language);
            const lines: [string, string][] = [
                [c(`Compras ${p.pieces} ${unit.many(p.pieces)}`, `You buy ${p.pieces} ${unit.many(p.pieces)}`, `进 ${p.pieces} ${unit.many(p.pieces)}`), money(p.cost)],
                [c(`Vendes cada pieza en ${money(p.price)}`, `You sell each piece at ${money(p.price)}`, `每件卖 ${money(p.price)}`), money(p.income)],
                [c('Te quedan, antes de envío y otros gastos', 'Left for you, before shipping and other costs', '剩下（没算运费和其他开销）'), money(p.left)],
            ];
            return (
                <figure className={`${wide} max-w-3xl rounded-3xl bg-blush p-5`}>
                    <Link to={wholesalePath(p.product.code)} className="flex items-center gap-3.5 rounded-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                        {p.product.images[0] && <span className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-2xl bg-white"><SmallPicture src={p.product.images[0]} className="h-full w-full object-cover" /></span>}
                        <span className="min-w-0 text-[15px] font-semibold leading-[21px]">{p.product.title_es}</span>
                    </Link>
                    <dl className="mt-4 text-[15px]">{lines.map(([k, v], i) => <div key={i} className={`flex items-baseline justify-between gap-4 border-t border-brand-200/70 py-2.5 ${i === 2 ? 'font-bold' : ''}`}><dt>{k}</dt><dd className="flex-shrink-0 tabular-nums">{v}</dd></div>)}</dl>
                </figure>
            );
        }
        case 'stock': return (
            <div className={`${wide} max-w-3xl rounded-3xl bg-blush p-5`}>
                <div className="flex gap-2">{p.pictures.map(src => <span key={src} className="h-16 w-16 overflow-hidden rounded-2xl bg-white"><SmallPicture src={src} className="h-full w-full object-cover" /></span>)}</div>
                <p className="mt-3.5 text-[17px] font-bold leading-snug">{c(`Un surtido de ${p.products} productos por ${money(p.total)}`, `A stock of ${p.products} products for ${money(p.total)}`, `${p.products} 种商品，一共 ${money(p.total)}`)}</p>
                <p className="mt-1 text-[15px] leading-[22px] text-gray-700">{c(`Con ${money(p.shipping)} de envío, ${money(p.total + p.shipping)} en total`, `With ${money(p.shipping)} for shipping, ${money(p.total + p.shipping)} in all`, `加上运费 ${money(p.shipping)}，总共 ${money(p.total + p.shipping)}`)}</p>
                <Link to={stockPath(p)} className={buttonClass('primary', 'md', 'mt-3.5')}>{c('Ver y cambiar la lista', 'See and change the list', '看清单，可以改')}</Link>
            </div>
        );
        case 'page': return <p className="mt-4"><Link to={pagePath(p.page)} className={buttonClass('primary', 'md')}><span className="truncate">{p.page.q ? c(`Busco ${p.page.q}`, `I want ${p.page.q}`, `求购 ${p.page.q}`) : p.page.title}</span></Link></p>;
    }
};

/** A text of the back office (api/_lib/domain/pageText.ts) with the goods of today in their places. */
export const PageBody: React.FC<{ body: string; parts: Part[]; surface: string }> = ({ body, parts, surface }) => {
    let at = 0;
    const draw = (b: Block, i: number): React.ReactNode => {
        switch (b.b) {
            case 'h2': return <h2 key={i} className="mt-9 max-w-3xl text-[22px] font-bold leading-snug tracking-[-0.01em] md:text-[26px]"><Words>{b.text}</Words></h2>;
            case 'h3': return <h3 key={i} className="mt-6 max-w-3xl text-lg font-bold leading-snug"><Words>{b.text}</Words></h3>;
            case 'p': return <p key={i} className="mt-4 max-w-3xl text-[17px] leading-[27px] text-gray-700"><Words>{b.text}</Words></p>;
            case 'ul': return <ul key={i} className="mt-4 max-w-3xl list-disc space-y-2 pl-5 text-[17px] leading-[26px] text-gray-700 marker:text-gray-400">{b.items.map((x, n) => <li key={n}><Words>{x}</Words></li>)}</ul>;
            case 'ol': return <ol key={i} className="mt-4 max-w-3xl list-decimal space-y-2 pl-6 text-[17px] leading-[26px] text-gray-700 marker:font-semibold marker:text-gray-500">{b.items.map((x, n) => <li key={n}><Words>{x}</Words></li>)}</ol>;
            case 'table': return (
                <div key={i} className="mt-5 max-w-3xl overflow-x-auto">
                    <table className="w-full min-w-[420px] text-left text-[15px] leading-[21px]">
                        <thead><tr className="border-b border-gray-300">{b.head.map((h, n) => <th key={n} scope="col" className="py-2.5 pr-4 align-bottom font-bold last:pr-0"><Words>{h}</Words></th>)}</tr></thead>
                        <tbody>{b.rows.map((r, n) => <tr key={n} className="border-b border-gray-200">{r.map((x, m) => <td key={m} className="py-2.5 pr-4 align-top text-gray-700 last:pr-0"><Words>{x}</Words></td>)}</tr>)}</tbody>
                    </table>
                </div>
            );
            case 'ask': return <Filled key={i} part={parts[at++] ?? null} surface={surface} />;
        }
    };
    return <>{readText(body).map(draw)}</>;
};
