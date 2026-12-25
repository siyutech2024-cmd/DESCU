import React, { useEffect, useMemo, useRef } from 'react';
import type { Product } from '@/types';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useCopy } from '@/i18n/useCopy';
import { Button } from '@/components/ui/primitives';
import { photoRatio, splitColumns } from '../photoRatio';
import type { Found } from '@/lib/events';
import { ProductCard } from './ProductCard';

interface FeedProps {
    products: Product[];
    favorites?: Set<string>;
    onToggleFavorite?: (p: Product) => void;
    onOpen?: (p: Product) => void;
    hasMore?: boolean;
    isLoadingMore?: boolean;
    onLoadMore?: () => void;
    /** What the feed is of, for the numbers; `pos` of its first card when others stand before it. */
    from?: Found;
}

const useColumnCount = () => {
    const md = useMediaQuery('(min-width: 768px)');
    const lg = useMediaQuery('(min-width: 1024px)');
    return lg ? 4 : md ? 3 : 2;
};

/** Listings in columns of their own rhythm; the next page loads as the end comes into view. */
export const Feed: React.FC<FeedProps> = ({ products, favorites, onToggleFavorite, onOpen, hasMore = false, isLoadingMore = false, onLoadMore, from }) => {
    const c = useCopy();
    const count = useColumnCount();
    // Text under a photo takes about 0.55 of the column's width; only the proportion matters here.
    const columns = useMemo(() => splitColumns(products, count, p => 1 / photoRatio(p.images[0]) + 0.55), [products, count]);
    const order = useMemo(() => new Map(products.map((p, i) => [p.id, i])), [products]);

    const end = useRef<HTMLDivElement>(null);
    const load = useRef(onLoadMore);
    load.current = onLoadMore;
    useEffect(() => {
        if (!hasMore || !end.current || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) load.current?.(); }, { rootMargin: '600px' });
        observer.observe(end.current);
        return () => observer.disconnect();
    }, [hasMore, products.length]);

    return (
        <>
            <div className="grid grid-cols-2 items-start gap-3 md:grid-cols-3 md:gap-5 lg:grid-cols-4">
                {columns.map((column, i) => (
                    <div key={i} className="flex min-w-0 flex-col gap-5 md:gap-7">
                        {column.map(p => (
                            <ProductCard
                                key={p.id}
                                product={p}
                                onClick={onOpen}
                                isFavorite={favorites?.has(p.id)}
                                onToggleFavorite={onToggleFavorite}
                                from={from && { ...from, pos: (from.pos ?? 1) + (order.get(p.id) ?? 0) }}
                                priority={(order.get(p.id) ?? 99) < 4}
                            />
                        ))}
                    </div>
                ))}
            </div>
            {hasMore && (
                <div ref={end} className="flex justify-center py-8">
                    <Button variant="secondary" onClick={onLoadMore} loading={isLoadingMore}>{c('Ver más', 'Show more', '查看更多')}</Button>
                </div>
            )}
        </>
    );
};

/** Same rhythm while the first page loads. */
export const FeedSkeleton: React.FC = () => (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5 lg:grid-cols-4" aria-hidden="true">
        {[1, 0.8, 0.8, 1, 1.2, 1, 1, 1.2].map((ratio, i) => (
            <div key={i} className={`animate-pulse ${i > 3 ? 'hidden md:block' : ''}`}>
                <div className="rounded-[20px] bg-gray-100" style={{ aspectRatio: String(ratio) }} />
                <div className="mt-2.5 h-4 w-1/2 rounded-full bg-gray-100" />
                <div className="mt-2 h-3.5 w-4/5 rounded-full bg-gray-100" />
            </div>
        ))}
    </div>
);
