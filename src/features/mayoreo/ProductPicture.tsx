import React from 'react';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import type { WholesaleProduct } from './order';

/** Product photos come on white; on a light tile the edges of white goods stay visible. */
export const ProductPicture: React.FC<{ product: WholesaleProduct; className: string }> = ({ product, className }) => (
    <span className={`${className} overflow-hidden bg-gray-100`}>
        {product.images[0] && <img src={getOptimizedImageUrl(product.images[0], 'thumbnail')} alt="" loading="lazy" className="h-full w-full object-cover mix-blend-multiply" />}
    </span>
);
