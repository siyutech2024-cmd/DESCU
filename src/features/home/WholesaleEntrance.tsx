import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, LayoutGrid } from 'lucide-react';
import { api } from '@/lib/api/client';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { buttonClass } from '@/components/ui/primitives';
import { SmallPicture } from '@/features/mayoreo/ProductPicture';
import { wholesaleCategoryPath } from '../../../api/_lib/seo/site';

type Name = Record<'es' | 'en' | 'zh', string>;
interface Front { products: number; from: number | null; categories: { id: string; name: Name; picture: string | null }[]; wanted: { slug: string; name: Name }[] }

/** Two rows on a phone, two on a wide screen. */
const ON_A_PHONE = 8, AT_MOST = 14;

/** Mayoreo on the home page, before everything second-hand: how much there is, from what price, its categories and what shops ask for most. */
export const WholesaleEntrance: React.FC<{ className?: string }> = ({ className = '' }) => {
    const c = useCopy(), { language } = useLanguage();
    const { region, formatCurrency } = useRegion();
    const { data } = useQuery({
        queryKey: ['mayoreo', 'front'],
        // The number marks what the answer holds: a kept one of before had no names in it.
        queryFn: ({ signal }) => api.get<Front>('/api/mayoreo/front', { params: { v: 2 }, signal }),
        staleTime: 10 * 60_000,
        enabled: region === 'MX',
    });
    // It ships within Mexico only. With nothing on sale the door would open on an empty room.
    if (region !== 'MX' || data?.products === 0) return null;
    const from = data?.from ? formatCurrency(data.from, 'MXN') : null, count = (n: number) => n.toLocaleString(language === 'en' ? 'en-US' : 'es-MX');
    const tiles = data ? data.categories.filter(x => x.id !== 'otros').slice(0, AT_MOST) : Array.from({ length: AT_MOST }, (_, i) => ({ id: String(i), name: null, picture: null }));
    const all = c('Ver todo el mayoreo', 'See all wholesale goods', '看全部批发商品');
    return (
        <section aria-labelledby="mayoreo" className={className}>
            <div className="flex items-end justify-between gap-4">
                <div className="min-w-0">
                    <h2 id="mayoreo" className="text-[22px] font-bold leading-7 tracking-[-0.01em] md:text-[28px] md:leading-9">{c('Mayoreo para tu tienda', 'Wholesale for your shop', '小店批发进货')}</h2>
                    <p className="mt-0.5 text-[15px] leading-[21px] text-gray-600">
                        {data && from ? c(`${count(data.products)} productos nuevos, desde ${from} por pieza`, `${count(data.products)} new products, from ${from} each`, `${count(data.products)} 款新品，每件 ${from} 起`)
                            : c('Productos nuevos a precio de mayoreo', 'New products at wholesale prices', '全新商品，批发价')}
                    </p>
                </div>
                <Link to="/mayoreo" className="group hidden min-h-11 flex-shrink-0 items-center gap-1.5 rounded-lg text-[15px] font-bold text-brand-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 md:flex">{all}<ArrowRight size={18} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5" /></Link>
            </div>
            <ul className="mt-4 grid grid-cols-4 gap-x-3 gap-y-4 md:mt-5 md:grid-cols-7 md:gap-x-4 md:gap-y-6">
                {tiles.map((x, i) => {
                    const name = x.name?.[language], picture = <span className="grid aspect-square place-items-center overflow-hidden rounded-[18px] bg-gray-100 text-gray-400 md:rounded-[22px]">{x.picture ? <SmallPicture eager src={x.picture} className="h-full w-full object-cover mix-blend-multiply transition-transform duration-300 group-hover:scale-[1.03]" /> : name ? <LayoutGrid size={26} /> : null}</span>;
                    return (
                        <li key={x.id} className={`min-w-0 ${i >= ON_A_PHONE ? 'hidden md:block' : ''}`}>
                            {name ? <Link to={wholesaleCategoryPath(x.id)} className="group block rounded-[18px] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 md:rounded-[22px]">{picture}<span className="mt-1.5 line-clamp-2 block break-words text-center text-[12.5px] font-semibold leading-4 md:mt-2 md:text-sm md:leading-[18px]">{name}</span></Link>
                                : <span aria-hidden="true" className="block animate-pulse">{picture}<span className="mx-auto mt-2 block h-3 w-3/4 rounded-full bg-gray-100" /></span>}
                        </li>
                    );
                })}
            </ul>
            {data && <ul aria-label={c('Lo más buscado', 'Asked for most', '大家常找')} className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
                {data.wanted.map(x => <li key={x.slug} className="flex-shrink-0"><Link to={`/mayoreo/de/${x.slug}`} className="flex h-11 items-center rounded-full border-[1.5px] border-gray-300 px-4 text-sm font-semibold transition-colors hover:border-gray-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">{x.name[language]}</Link></li>)}
            </ul>}
            <Link to="/mayoreo" className={buttonClass('secondary', 'lg', 'mt-4 w-full md:!hidden')}>{all}</Link>
        </section>
    );
};
