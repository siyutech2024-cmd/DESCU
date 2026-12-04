import React from 'react';
import { Info } from 'lucide-react';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { previewSellerPayout, SELLER_FEE_FIXED_MXN, SELLER_FEE_RATE } from '@/lib/pricing';

/**
 * Tells a seller what they keep at the price they are typing: everything on a cash sale,
 * price − service fee when the buyer pays online. Online payments exist only for peso
 * listings, so other currencies show nothing.
 */
export const SellerFeeHint: React.FC<{ price: number | string; currency: string; className?: string }> = ({ price, currency, className = '' }) => {
    const { t } = useLanguage();
    const { formatCurrency } = useRegion();
    if (String(currency || 'MXN').toUpperCase() !== 'MXN') return null;

    const amount = Number(price);
    const percent = String(Math.round(SELLER_FEE_RATE * 100));
    const fixed = formatCurrency(SELLER_FEE_FIXED_MXN, 'MXN');
    const text = amount > 0
        ? t('sell.fee_hint').replace('{0}', formatCurrency(previewSellerPayout(amount).payout, 'MXN')).replace('{1}', percent).replace('{2}', fixed)
        : t('sell.fee_hint_empty').replace('{1}', percent).replace('{2}', fixed);

    return (
        <p className={`flex items-start gap-1.5 text-xs text-gray-500 leading-relaxed ${className}`}>
            <Info size={14} className="flex-shrink-0 mt-0.5 text-gray-400" aria-hidden="true" />
            <span>{text}</span>
        </p>
    );
};
