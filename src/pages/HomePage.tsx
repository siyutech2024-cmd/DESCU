import React from 'react';
import { Discovery, type DiscoveryProps } from '@/features/discovery/Discovery';
import { useCopy } from '@/i18n/useCopy';
import { ProductCard } from '@/features/products/components/ProductCard';
import { SearchX, Package } from 'lucide-react';
import { useLanguage } from '@/i18n';

import { Product } from '../types';
import { useNavigate, Link } from 'react-router-dom';
import { useSEO } from '../hooks/useSEO';
import { Button, EmptyState } from '@/components/ui/primitives';
import { DetailedLocationInfo } from '../services/locationService';
// Shared with the bot prerender so both render the same titles.
import { SITE_TEXT, categoryLabel } from '../../api/_lib/seo/site';

interface HomePageProps {
    sortedProducts: Product[];
    discovery?: DiscoveryProps;
    failed?: boolean;
    retry?: () => void;
    selectedCategory: string;
    setSelectedCategory: (category: string) => void;
    isLoadingLoc: boolean;
    isLoadingProducts: boolean;
    permissionDenied: boolean;
    searchQuery: string;
    onSellClick: () => void;
    // cart and onAddToCart removed - direct purchase model
    hasMore: boolean;
    isLoadingMore: boolean;
    onLoadMore: () => void;
    favorites: Set<string>;
    onToggleFavorite: (product: Product) => void;
    locationInfo?: DetailedLocationInfo | null;
}

export const HomePage: React.FC<HomePageProps> = ({
    sortedProducts,
    selectedCategory,
    discovery,
    failed,
    retry,
    isLoadingProducts,

    searchQuery,
    onSellClick,
    hasMore,
    isLoadingMore,
    onLoadMore,
    favorites,
    onToggleFavorite,
}) => {
    const { t, language } = useLanguage();
    const c = useCopy();
    const navigate = useNavigate();

    // Title/description follow the language and the active category (also used for /buy/{category}/in/{city}).
    const seoText = SITE_TEXT[language];
    const seoCategory = selectedCategory !== 'all' ? categoryLabel(selectedCategory, language) : null;
    useSEO({
        title: seoCategory
            ? language === 'en'
                ? `Used ${seoCategory} in Mexico | DESCU`
                : language === 'zh'
                  ? `墨西哥二手${seoCategory} | DESCU`
                  : `${seoCategory} de segunda mano en México | DESCU`
            : seoText.homeTitle,
        description: seoCategory
            ? language === 'en'
                ? `Pre-owned ${seoCategory.toLowerCase()} near you in Mexico. ${seoText.shortDesc}`
                : language === 'zh'
                  ? `墨西哥附近的二手${seoCategory}。${seoText.shortDesc}`
                  : `${seoCategory} de segunda mano cerca de ti en México. ${seoText.shortDesc}`
            : seoText.homeDesc,
    });

    const blocked = discovery?.value.radius_km && !discovery.near;
    React.useLayoutEffect(() => {
        if (isLoadingProducts) return;
        try {
            const y = Number(sessionStorage.getItem('descu-scroll') || 0);
            if (y) window.scrollTo(0, y);
            sessionStorage.removeItem('descu-scroll');
        } catch { /* storage blocked */ }
    }, [isLoadingProducts]);
    return (
        <main className="max-w-5xl mx-auto px-2.5 md:px-3.5 pt-1 md:pt-5 w-full min-w-0">
            {discovery && <Discovery {...discovery} />}
            {blocked ? null : failed ? (
                <Button onClick={retry} variant="secondary" block>
                    {c('Reintentar', 'Retry', '重新加载')}
                </Button>
            ) : isLoadingProducts ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-2.5 gap-y-4 md:gap-6">
                    {[...Array(6)].map((_, i) => (
                        <div
                            key={i}
                            className="animate-pulse rounded-2xl overflow-hidden bg-white"
                        >
                            <div className="aspect-square bg-gray-100 rounded-2xl" />
                            <div className="p-3 space-y-2">
                                <div className="h-4 bg-gray-200 rounded w-3/4" />
                                <div className="h-3 bg-gray-100 rounded w-1/2" />
                                <div className="h-5 bg-brand-100 rounded w-1/3" />
                            </div>
                        </div>
                    ))}
                </div>
            ) : sortedProducts.length === 0 ? (
                <EmptyState
                    icon={searchQuery ? <SearchX size={30} /> : <Package size={30} />}
                    title={searchQuery ? t('list.no_results') : t('list.empty')}
                    hint={searchQuery ? t('list.search_hint') : t('list.empty_hint')}
                    action={
                        discovery?.value.radius_km && discovery.value.radius_km < 10000 ? (
                            <Button
                                onClick={() =>
                                    discovery.apply({
                                        ...discovery.value,
                                        radius_km: discovery.value.radius_km! * 2,
                                    })
                                }
                            >
                                {c('Ampliar a', 'Expand to', '扩大至')} {discovery.value.radius_km * 2} km
                            </Button>
                        ) : !searchQuery ? (
                            <Button size="lg" onClick={onSellClick}>
                                {t('nav.sell')}
                            </Button>
                        ) : undefined
                    }
                    className="bg-white rounded-2xl border border-gray-100 shadow-sm py-20"
                />
            ) : (
                <div className="flex flex-col gap-8">
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-2.5 gap-y-4 md:gap-6">
                        {sortedProducts.map((product, index) => (
                            <ProductCard
                                key={product.id}
                                product={product}
                                isInCart={false}
                                onClick={(p) => {
                                    try { sessionStorage.setItem('descu-scroll', String(window.scrollY)); } catch { /* storage blocked */ }
                                    navigate('/product/' + p.id);
                                    window.scrollTo(0, 0);
                                }}
                                isFavorite={favorites.has(product.id)}
                                onToggleFavorite={onToggleFavorite}
                                priority={index < 4}
                            />
                        ))}
                    </div>

                    {hasMore && (
                        <div className="flex justify-center pt-4">
                            <Button
                                variant="secondary"
                                size="lg"
                                onClick={onLoadMore}
                                loading={isLoadingMore}
                                className="min-w-[200px]"
                            >
                                {isLoadingMore ? t('list.loading_more') : t('list.load_more')}
                            </Button>
                        </div>
                    )}
                </div>
            )}

            <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 py-10 text-xs font-medium text-gray-400">
                <span>© {new Date().getFullYear()} DESCU</span>
                <Link to="/como-funciona" className="hover:text-brand-600">
                    {t('footer.how_it_works')}
                </Link>
                <Link to="/privacy-policy" className="hover:text-brand-600">
                    {t('footer.privacy')}
                </Link>
            </footer>
        </main>
    );
};
