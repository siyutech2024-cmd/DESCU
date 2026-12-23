import React, { useState } from 'react';
import { smallCopy } from '@/services/imageOptimizer';
import type { WholesaleProduct } from './order';

/** Pictures without a small copy, so it is not asked for twice. */
const without = new Set<string>();

/** A picture where a small one is enough: its small copy, or the picture itself when there is none. */
export const SmallPicture: React.FC<{ src: string; className?: string; eager?: boolean }> = ({ src, className = '', eager = false }) => {
    const [, again] = useState(0);
    const small = without.has(src) ? null : smallCopy(src);
    return <img src={small ?? src} alt="" loading={eager ? undefined : 'lazy'} decoding="async" onError={() => { if (small) { without.add(src); again(n => n + 1); } }} className={className} />;
};

/** Product photos come on white; on a light tile the edges of white goods stay visible. */
export const ProductPicture: React.FC<{ product: WholesaleProduct; className: string }> = ({ product, className }) => (
    <span className={`${className} overflow-hidden bg-gray-100`}>
        {product.images[0] && <SmallPicture src={product.images[0]} className="h-full w-full object-cover mix-blend-multiply" />}
    </span>
);
