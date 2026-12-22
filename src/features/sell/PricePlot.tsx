import React from 'react';
import { useCopy } from '@/i18n/useCopy';
import { useRegion } from '@/contexts/RegionContext';
import type { UsedPrice } from '../../../api/_lib/domain/usedPrice';
import type { PriceRange } from '../../../api/_lib/domain/usedPrice';

/** Every similar second-hand price as a dot, the usual range as a band, and the seller's price as a line. */
export const PricePlot: React.FC<{ pricing: UsedPrice; range: PriceRange; price: number }> = ({ pricing, range, price }) => {
    const c = useCopy();
    const { formatCurrency } = useRegion();
    const money = (n: number) => formatCurrency(n, pricing.currency);
    const all = [...pricing.points, range.low, range.high, ...(price > 0 ? [price] : [])];
    // One absurd price typed by hand must not squeeze everything else into a corner.
    const cap = Math.max(...pricing.points, range.high) * 1.6;
    const lo = Math.max(0, Math.min(...all) * 0.92), hi = Math.min(cap, Math.max(...all) * 1.08);
    const x = (v: number) => Math.max(0, Math.min(100, ((v - lo) / Math.max(1, hi - lo)) * 100));

    return (
        <div>
            <div
                role="img"
                aria-label={c(
                    `${pricing.points.length} precios de usados parecidos, entre ${money(Math.min(...pricing.points))} y ${money(Math.max(...pricing.points))}. El tuyo: ${money(price)}`,
                    `${pricing.points.length} prices of similar used items, from ${money(Math.min(...pricing.points))} to ${money(Math.max(...pricing.points))}. Yours: ${money(price)}`,
                    `${pricing.points.length} 个类似二手价格，${money(Math.min(...pricing.points))} 到 ${money(Math.max(...pricing.points))}。你的价格：${money(price)}`,
                )}
                className="relative mx-1 h-14"
            >
                <span className="absolute top-2 h-10 rounded-xl bg-blush" style={{ left: `${x(range.low)}%`, width: `${Math.max(2, x(range.high) - x(range.low))}%` }} />
                <span className="absolute inset-x-0 top-[27px] h-0.5 bg-gray-300" />
                {pricing.points.map((v, i) => <span key={i} className="absolute top-[21px] -ml-[7px] h-3.5 w-3.5 rounded-full border-2 border-white bg-gray-400" style={{ left: `${x(v)}%` }} />)}
                {price > 0 && <span className="absolute top-1 -ml-0.5 h-12 w-1 rounded-full bg-brand-600 transition-[left] duration-200" style={{ left: `${x(price)}%` }} />}
            </div>
            <div className="flex justify-between text-[13px] text-gray-500"><span>{money(Math.round(lo))}</span><span>{money(Math.round(hi))}</span></div>
        </div>
    );
};
