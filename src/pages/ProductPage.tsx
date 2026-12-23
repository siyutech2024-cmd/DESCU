import React from 'react';
import { localTitle } from '@/lib/localTitle';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { MeasurePoint, Product, User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useRegion } from '@/contexts/RegionContext';
import { ApiError } from '@/lib/api/client';
import { queryKeys } from '@/lib/queryClient';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { Button, EmptyState } from '@/components/ui/primitives';
import { getProduct } from '@/features/products/productsApi';
import { mapApiProduct, type ApiProduct } from '@/features/products/productMapper';
import { ProductDetails } from '@/features/products/components/ProductDetails';

interface ProductPageProps {
    origin: MeasurePoint | null;
    /** Measures from the person's own position, or lets them choose an area. */
    locate: () => void;
    onContactSeller: (product: Product, intent?: 'offer' | 'ask', draft?: string) => void;
    onRequireLogin: () => void;
    user: User | null;
}

/** The listing if any list on this device already has it, so opening one from a feed is instant. */
const useListedProduct = (id: string | undefined): ApiProduct | undefined => {
    const client = useQueryClient();
    return React.useMemo(() => {
        for (const [, data] of client.getQueriesData<InfiniteData<ApiProduct[]>>({ queryKey: ['products', 'list'] })) {
            const row = data?.pages?.flat().find(p => p.id === id);
            if (row) return row;
        }
        return undefined;
    }, [client, id]);
};

export const ProductPage: React.FC<ProductPageProps> = ({ origin, locate, onContactSeller, onRequireLogin, user }) => {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const goBack = useBackNavigation('/');
    const c = useCopy();
    const { language, t } = useLanguage();
    const { formatCurrency } = useRegion();
    const listed = useListedProduct(id);

    const { data: row, isLoading, error, refetch } = useQuery({
        queryKey: queryKeys.products.detail(id ?? '', language),
        queryFn: ({ signal }) => getProduct(id!, language, signal),
        enabled: !!id,
        placeholderData: listed,
        retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 1,
    });
    const product = React.useMemo(() => (row && row.id === id ? mapApiProduct(row, origin) : null), [row, id, origin]);
    const missing = !isLoading && !product;
    const gone = missing && (!error || (error instanceof ApiError && [400, 404, 410].includes(error.status)));

    const name = localTitle(product, language);
    const price = product ? formatCurrency(product.price, product.currency || 'MXN') : '';
    const about = product ? (product[`description_${language}`] || product.description || '').slice(0, 120) : '';

    useSEO({
        title: product ? `${name} - ${price} | DESCU` : 'DESCU',
        description: product ? c(`${name} por ${price} en DESCU. ${about} Compra artículos de segunda mano cerca de ti en México.`, `${name} for ${price} on DESCU. ${about} Buy second-hand items near you in Mexico.`, `${name}，${price}。${about} 在 DESCU 买身边的二手好物。`) : undefined,
        image: product?.images[0],
        product,
        noindex: gone,
    });

    if (product) {
        return <ProductDetails key={product.id} product={product} locate={origin && !origin.rough ? undefined : locate} onBack={goBack} onContactSeller={onContactSeller} onRequireLogin={onRequireLogin} user={user} />;
    }
    if (isLoading) {
        return (
            <div className="mx-auto w-full max-w-6xl animate-pulse px-4 md:grid md:grid-cols-2 md:gap-12 md:px-6 md:pt-16" role="status" aria-label={t('common.loading')}>
                <div className="-mx-4 h-[min(100vw,54dvh)] bg-gray-100 md:mx-0 md:h-[520px] md:rounded-[28px]" />
                <div className="space-y-3 pt-6"><div className="h-9 w-40 rounded-full bg-gray-100" /><div className="h-5 w-3/4 rounded-full bg-gray-100" /><div className="h-5 w-1/2 rounded-full bg-gray-100" /></div>
            </div>
        );
    }
    return (
        <main className="mx-auto w-full max-w-6xl px-4 pt-[calc(2rem+env(safe-area-inset-top,0px))] md:px-6">
            {gone
                ? <EmptyState title={t('product.not_found_title')} hint={t('product.not_found_body')} action={<Button onClick={() => navigate('/')}>{t('product.not_found_back')}</Button>} />
                : <EmptyState title={c('No pude cargar este anuncio.', "I couldn't load this listing.", '这件商品没加载出来。')} hint={c('Revisa tu conexión e inténtalo otra vez.', 'Check your connection and try again.', '检查一下网络，再试一次。')} action={<Button onClick={() => refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>} />}
        </main>
    );
};
