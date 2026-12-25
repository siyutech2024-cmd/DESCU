import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { pagePath } from '../../../api/_lib/domain/pages';
import { usePages, type PageCard, type PageKind } from './usePages';

/** What was written about this: a few links, and nothing at all while there is nothing to read. */
export const PageLinks: React.FC<{ about?: string; kind?: PageKind; many?: number; title?: string; className?: string }> = ({ about, kind, many = 4, title, className = '' }) => {
    const c = useCopy(), { data } = usePages({ about, kind, many });
    if (!data?.length) return null;
    return (
        <section className={className}>
            <h2 className="text-base font-bold md:text-xl">{title ?? c('Para leer', 'Worth reading', '可以看看')}</h2>
            <ul className="mt-2 max-w-3xl border-b border-gray-200">
                {data.map(p => <li key={p.slug} className="border-t border-gray-200"><Link to={pagePath(p)} className="flex min-h-[52px] items-center justify-between gap-3 rounded-lg py-3 text-[15px] font-semibold leading-[21px] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><span className="min-w-0">{p.title}</span><ChevronRight size={18} aria-hidden="true" className="flex-shrink-0 text-gray-400" /></Link></li>)}
            </ul>
        </section>
    );
};
/** Things people look for, by their names. */
export const WantedNames: React.FC<{ pages: PageCard[]; className?: string }> = ({ pages, className = '' }) => (
    <ul className={`flex gap-2 ${className}`}>
        {pages.map(p => <li key={p.slug} className="flex-shrink-0"><Link to={pagePath(p)} className="flex h-11 items-center rounded-full border-[1.5px] border-gray-300 px-4 text-sm font-semibold transition-colors hover:border-gray-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">{p.q ?? p.title}</Link></li>)}
    </ul>
);
/** The same on the front page, in one row on a phone. */
export const WantedChips: React.FC<{ className?: string; many?: number }> = ({ className = '', many = 12 }) => {
    const c = useCopy(), { data } = usePages({ kind: 'busco', many });
    if (!data?.length) return null;
    return (
        <section className={className}>
            <h2 className="text-base font-bold md:text-xl"><Link to="/busco" className="hover:underline">{c('Se busca', 'Wanted', '大家在求购')}</Link></h2>
            <WantedNames pages={data} className="no-scrollbar -mx-4 mt-3 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0" />
        </section>
    );
};
