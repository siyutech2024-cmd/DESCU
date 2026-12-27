import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { api } from '@/lib/api/client';
import { pressed } from '@/lib/events';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import type { Shelf } from '../../../api/_lib/domain/wholesaleShelf';
import { WHOLESALE_PATH, wholesalePath } from '../../../api/_lib/seo/site';
import { SmallPicture } from './ProductPicture';

const AT_MOST = 10;

/** The same thing new and in quantity, above what people sell used. Nothing at all where only something like it is found. */
export const WholesaleFound: React.FC<{ q: string; className?: string }> = ({ q, className = '' }) => {
    const c = useCopy(), { language } = useLanguage();
    const { region, formatCurrency } = useRegion();
    const { data } = useQuery({
        queryKey: ['mayoreo', 'found', q],
        queryFn: ({ signal }) => api.get<Shelf>('/api/mayoreo/shelf', { params: { q }, signal }),
        enabled: region === 'MX' && q.length > 1, staleTime: 5 * 60_000,
    });
    const many = data && !data.near ? data.exact ?? data.designs : 0, cards = data?.cards.slice(0, Math.min(many, AT_MOST)) ?? [];
    if (cards.length === 0) return null;
    const all = `${WHOLESALE_PATH}?q=${encodeURIComponent(q)}`, count = many.toLocaleString(language === 'en' ? 'en-US' : 'es-MX');
    return (
        <section aria-labelledby="nuevo-mayoreo" className={className}>
            <div className="flex items-center justify-between gap-4">
                <h2 id="nuevo-mayoreo" className="text-base font-bold md:text-xl">{c('Nuevo, al mayoreo', 'New, at wholesale prices', '全新，批发价')}</h2>
                <Link to={all} className="group flex min-h-11 items-center gap-1 rounded-lg text-sm font-bold text-brand-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">{c(`Ver ${many === 1 ? 'el modelo' : `los ${count}`}`, `See ${many === 1 ? 'it' : `all ${count}`}`, `看全部 ${count} 款`)}<ArrowRight size={16} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5" /></Link>
            </div>
            <ul className="no-scrollbar -mx-4 mt-1.5 flex gap-3 overflow-x-auto px-4 md:mx-0 md:px-0">
                {cards.map(([p], i) => (
                    <li key={p.id} className="w-[124px] flex-shrink-0 md:w-[148px]">
                        <Link to={wholesalePath(p.code)} onClick={() => pressed('mayoreo', p.code, { surface: 'search', q, pos: i + 1 })} className="block rounded-[18px] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                            <span className="block aspect-square overflow-hidden rounded-[18px] bg-gray-100">{p.images[0] && <SmallPicture eager src={p.images[0]} className="h-full w-full object-cover mix-blend-multiply" />}</span>
                            <span className="mt-1.5 block text-[15px] font-bold leading-5">{formatCurrency(p.tiers[0].price, 'MXN')}</span>
                            <span className="line-clamp-2 text-[13px] leading-[17px]">{(language === 'zh' && p.title_zh) || p.title_es}</span>
                            <span className="block text-[12.5px] text-gray-500">{c(`Desde ${p.tiers[0].min}`, `From ${p.tiers[0].min}`, `${p.tiers[0].min} 起订`)}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
};
