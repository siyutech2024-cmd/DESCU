import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { api } from '@/lib/api/client';
import { useCopy } from '@/i18n/useCopy';
import { useRegion } from '@/contexts/RegionContext';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';

interface Front { products: number; from: number | null; pictures: string[] }

/** The way from the home page to Mayoreo: what it is, from what price, and a few of its goods. */
export const WholesaleEntrance: React.FC<{ className?: string }> = ({ className = '' }) => {
    const c = useCopy();
    const { region, formatCurrency } = useRegion();
    const { data } = useQuery({
        queryKey: ['mayoreo', 'front'],
        queryFn: ({ signal }) => api.get<Front>('/api/mayoreo/front', { signal }),
        staleTime: 10 * 60_000,
        enabled: region === 'MX',
    });
    // It ships within Mexico only. With nothing on sale the door would open on an empty room.
    if (region !== 'MX' || data?.products === 0) return null;
    const from = data?.from ? formatCurrency(data.from, 'MXN') : null;
    return (
        <Link to="/mayoreo" className={`group flex items-center gap-4 rounded-[28px] bg-gray-100 p-4 transition-colors hover:bg-gray-200/70 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 md:p-5 ${className}`}>
            <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[17px] font-bold leading-6 md:text-xl">{c('Mayoreo para tu tienda', 'Wholesale for your shop', '批发进货')}<ArrowRight size={18} aria-hidden="true" className="flex-shrink-0 transition-transform group-hover:translate-x-0.5" /></span>
                <span className="mt-0.5 block text-[15px] leading-[21px] text-gray-600">
                    {data && from ? c(`${data.products} productos nuevos, desde ${from} por pieza`, `${data.products} new products, from ${from} each`, `${data.products} 款新品，每件 ${from} 起`)
                        : c('Productos nuevos a precio de mayoreo', 'New products at wholesale prices', '全新商品，批发价')}
                </span>
            </span>
            <span className="flex flex-shrink-0 -space-x-3 md:space-x-2" aria-hidden="true">
                {(data?.pictures ?? ['', '', '']).slice(0, 6).map((src, i) => (
                    <span key={src || i} className={`h-[60px] w-[60px] overflow-hidden rounded-2xl bg-white ring-2 ring-gray-100 md:h-[72px] md:w-[72px] ${i > 2 ? 'hidden md:block' : ''}`}>
                        {src && <img src={getOptimizedImageUrl(src, 'thumbnail')} alt="" className="h-full w-full object-cover" />}
                    </span>
                ))}
            </span>
        </Link>
    );
};
