import React from 'react';
import { Link } from 'react-router-dom';
import { Heart, MapPin, Zap } from 'lucide-react';
import { distanceOf } from '../distance';
import { photoRatio } from '../photoRatio';
import { Product, DeliveryType } from '@/types';
import { useLanguage } from '@/i18n';
import { useCopy } from '@/i18n/useCopy';
import { useRegion } from '@/contexts/RegionContext';
import { pressed, type Found } from '@/lib/events';
import { useSeen } from '@/lib/useSeen';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';

interface ProductCardProps {
  product: Product;
  /**
   * Optional click handler. The card is a real link to `/product/:id`; when provided it is invoked
   * for plain left clicks *instead of* the default navigation; modified clicks follow the href.
   */
  onClick?: (product: Product) => void;
  isFavorite?: boolean;
  onToggleFavorite?: (product: Product) => void;
  priority?: boolean;
  /** Square photo whatever its proportions (rows of equal tiles). */
  square?: boolean;
  /** Where on the page it stands, for the numbers. */
  from?: Found;
}

const DAY = 86_400_000;

/** Feed tile: the photo in its own proportions, price, title, where it is, and one fact when there is one. */
export const ProductCard: React.FC<ProductCardProps> = ({ product, onClick, isFavorite, onToggleFavorite, priority = false, square = false, from }) => {
  const seen = useSeen<HTMLElement>('usado', product.id, from);
  const { t, language } = useLanguage();
  const c = useCopy();
  const { convertPrice, formatCurrency, currency: userCurrency } = useRegion();

  const title = (product as any)[`title_${language}`] || product.title;
  const currency = product.currency || 'MXN';
  const { price: converted, currency: target } = convertPrice(product.price, currency);
  const isSold = product.status === 'sold';
  const ships = product.deliveryType === DeliveryType.Shipping || product.deliveryType === DeliveryType.Both;
  const placeName = product.town || product.city || product.locationName || '';
  const place = placeName === 'Unknown' ? '' : placeName;
  const distance = isSold ? '' : distanceOf(product);
  // At most one line, and only what sets this item apart from its neighbours.
  const fact = isSold ? ''
    : product.condition === 'new' ? c('Nuevo, sin usar', 'New, never used', '全新未用')
    : Date.now() - product.createdAt < DAY ? c('Publicado hoy', 'Listed today', '今天上架')
    : ships ? c('Con envío', 'Ships', '可邮寄')
    : '';

  const handleCardClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (from) pressed('usado', product.id, from);
    if (!onClick || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onClick(product);
  };

  return (
    <article ref={seen} data-card className="group relative min-w-0">
      <Link
        to={`/product/${product.id}`}
        onClick={handleCardClick}
        className="block rounded-[20px] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
      >
        <div className="relative w-full overflow-hidden rounded-[20px] bg-gray-100" style={{ aspectRatio: String(square ? 1 : photoRatio(product.images[0])) }}>
          {product.images[0] && (
            <img
              src={getOptimizedImageUrl(product.images[0], 'thumbnail')}
              alt=""
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
              className={`absolute inset-0 h-full w-full object-cover ${isSold ? 'opacity-60 grayscale' : ''}`}
            />
          )}
          {isSold && <span className="absolute bottom-2.5 left-2.5 rounded-full bg-white px-3 py-1.5 text-[13px] font-bold text-gray-900">{t('product.sold')}</span>}
        </div>
        <div className="px-0.5 pt-2">
          <p className="text-lg font-bold leading-tight text-gray-900">{formatCurrency(product.price, currency)}</p>
          {currency !== userCurrency && <p className="text-[13px] text-gray-500">≈ {formatCurrency(converted, target)}</p>}
          <h3 className="mt-0.5 line-clamp-2 break-words text-sm leading-[19px] text-gray-900">{title}</h3>
          <p className="mt-0.5 truncate text-[13px] text-gray-500">
            {product.isPromoted && <span className="mr-1"><Zap size={12} aria-hidden="true" className="mr-0.5 inline-block align-[-1px]" />{t('card.promoted')} ·</span>}
            {distance && <span className="font-semibold text-gray-700"><MapPin size={12} aria-hidden="true" className="mr-0.5 inline-block align-[-1px]" />{distance}</span>}
            {distance && place && ' · '}
            {place}
          </p>
          {fact && <p className="mt-0.5 truncate text-[13px] font-semibold text-brand-700">{fact}</p>}
        </div>
      </Link>

      {onToggleFavorite && (
        <button
          type="button"
          aria-label={`${t('nav.favorites')}: ${title}`}
          aria-pressed={!!isFavorite}
          onClick={() => onToggleFavorite(product)}
          className="absolute right-1 top-1 grid h-11 w-11 place-items-center rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
        >
          <span className={`grid h-[34px] w-[34px] place-items-center rounded-full transition-colors ${isFavorite ? 'bg-brand-700 text-white' : 'bg-white text-gray-900'}`}>
            <Heart size={17} className={isFavorite ? 'fill-current' : ''} />
          </span>
        </button>
      )}
    </article>
  );
};
