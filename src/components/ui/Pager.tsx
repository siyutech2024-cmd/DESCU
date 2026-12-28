import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { pagesAround } from '@/lib/pagesAround';

const place = 'grid h-11 w-11 flex-shrink-0 place-items-center rounded-full text-[15px] font-semibold';
const pressable = 'transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200';

/** The numbers under a list that goes on. Real links: search engines follow them, and every page can be shared. Fits a small phone. */
export const Pager: React.FC<{ page: number; pages: number; to: (page: number) => string; className?: string }> = ({ page, pages, to, className = '' }) => {
    const c = useCopy();
    if (pages < 2) return null;
    // At either end the arrow stays, without a link: the numbers do not move under the finger.
    const step = (n: number, label: string, icon: React.ReactNode) => (n < 1 || n > pages
        ? <span aria-hidden="true" className={`${place} text-gray-300`}>{icon}</span>
        : <Link to={to(n)} aria-label={label} className={`${place} ${pressable} text-gray-900 hover:bg-gray-100`}>{icon}</Link>);
    return (
        <nav aria-label={c('Páginas', 'Pages', '页码')} className={`flex items-center ${className}`}>
            {step(page - 1, c('Página anterior', 'Previous page', '上一页'), <ChevronLeft size={22} aria-hidden="true" />)}
            {pagesAround(page, pages).map((n, i) => (n === null
                ? <span key={`gap-${i}`} aria-hidden="true" className={`${place} text-gray-500`}>…</span>
                : <Link key={n} to={to(n)} aria-current={n === page ? 'page' : undefined} aria-label={c(`Página ${n}`, `Page ${n}`, `第 ${n} 页`)} className={`${place} ${pressable} ${n === page ? 'bg-gray-900 text-white' : 'text-gray-900 hover:bg-gray-100'}`}>{n}</Link>))}
            {step(page + 1, c('Página siguiente', 'Next page', '下一页'), <ChevronRight size={22} aria-hidden="true" />)}
        </nav>
    );
};
