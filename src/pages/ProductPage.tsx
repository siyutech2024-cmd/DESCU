import { mapApiProduct, type ApiProduct } from '@/features/products/productMapper';

import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Coordinates, Product, User } from '../types';
import { ProductDetails } from '@/features/products/components/ProductDetails';
import { useSEO } from '../hooks/useSEO';
import { useLanguage } from '@/i18n';
import { PackageSearch } from 'lucide-react';
import { api, ApiError } from '@/lib/api/client';
import { useBackNavigation } from '@/lib/useBackNavigation';

interface ProductPageProps {
    origin: Coordinates | null;
    locate: () => void;
    products: Product[];
    // onAddToCart and cart removed - direct purchase model
    onContactSeller: (product: Product, intent?: 'offer'|'ask') => void;
    onRequireLogin: () => void;
    user: User | null;
}

export const ProductPage: React.FC<ProductPageProps> = ({
    origin, locate, products,
    onContactSeller,
    onRequireLogin,
    user
}) => {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const goBack = useBackNavigation('/');
    const { formatPrice, language, t } = useLanguage();
    const [fetchedProduct, setFetchedProduct] = React.useState<ApiProduct | null>(null);
    const [loading, setLoading] = React.useState(true);  // Start with loading true
    const [error, setError] = React.useState<string | null>(null);

    const inFeed = products.find(p => p.id === id);
    const product = React.useMemo(() => inFeed || (fetchedProduct && fetchedProduct.id === id
        ? mapApiProduct(fetchedProduct, origin) : null), [inFeed, fetchedProduct, id, origin]);

    React.useEffect(() => {
        if (inFeed || !id) {
            setLoading(false);
            return;
        }
        let active = true;
        setLoading(true);
        setError(null);
        api.get<ApiProduct>(`/api/products/${id}`, { params: { lang: language } })
            .then(row => {
                if (!row || row.id !== id) throw new Error('Invalid product');
                if (active) setFetchedProduct(row);
            })
            .catch(err => { if (active) setError(err instanceof ApiError ? err.message : 'Product unavailable'); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [id, inFeed, language]);

    useSEO({
        title: product ? `${product.title} - ${formatPrice(product.price)} | DESCU México` : 'Producto No Encontrado | DESCU',
        description: product ? `${product.title} a solo ${formatPrice(product.price)} en DESCU. ${product.description?.substring(0, 120) || ''} Compra artículos de segunda mano cerca de ti en México.` : 'Producto no encontrado en DESCU.',
        image: product?.images[0],
        product: product,
        noindex: !loading && !product,
    });

    if (loading) {
        return (
            <div className="flex flex-col justify-center items-center min-h-screen gap-4">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-600"></div>
                <p className="text-gray-500 text-sm">{t('common.loading')}</p>
            </div>
        );
    }

    if ((!inFeed && error) || !product) {
        return (
            <div className="flex flex-col items-center justify-center min-h-screen p-8">
                <div className="bg-red-50 border border-red-200 rounded-2xl p-8 max-w-md text-center">
                    <div className="w-16 h-16 bg-red-100 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
                        <PackageSearch size={28} />
                    </div>
                    <h2 className="text-xl font-bold text-gray-900 mb-2">{t('product.not_found_title')}</h2>
                    <p className="text-gray-600 mb-4">{t('product.not_found_body')}</p>
                    <button
                        onClick={() => navigate('/')}
                        className="px-6 py-3 bg-brand-600 text-white rounded-xl font-bold hover:bg-brand-700 transition-colors"
                    >
                        {t('product.not_found_back')}
                    </button>
                </div>
            </div>
        );
    }

    return (
        <ProductDetails
            key={product.id}
            product={product}
            locate={origin ? undefined : locate}
            onBack={goBack}
            onContactSeller={onContactSeller}
            onRequireLogin={onRequireLogin}
            isInCart={false}
            user={user}
        />
    );
};
