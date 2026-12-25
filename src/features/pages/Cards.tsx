import React from 'react';
import { Link } from 'react-router-dom';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { pressed } from '@/lib/events';
import { useSeen } from '@/lib/useSeen';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { nameOf } from '@/features/mayoreo/catalogue';
import { minimum, unitOf, wholesalePath, type WholesaleProduct } from '@/features/mayoreo/order';
import { usePer } from '@/features/mayoreo/ProductFacts';
import { ProductPicture } from '@/features/mayoreo/ProductPicture';
import { coverPath, pagePath } from '../../../api/_lib/domain/pages';
import type { AgentListing } from '../../../api/_lib/domain/agentListing';
import type { PageCard } from './usePages';

const link = 'block rounded-[20px] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200';
const grid = 'grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4 md:gap-x-5';

const Good: React.FC<{ product: WholesaleProduct; surface: string; pos: number }> = ({ product: p, surface, pos }) => {
    const c = useCopy(), per = usePer(), { language } = useLanguage(), { formatCurrency } = useRegion();
    const from = { surface, grp: p.group, pos }, seen = useSeen<HTMLLIElement>('mayoreo', p.code, from), unit = unitOf(p, language), min = minimum(p);
    return (
        <li ref={seen} data-card className="min-w-0">
            <Link to={wholesalePath(p.code)} onClick={() => pressed('mayoreo', p.code, from)} className={link}>
                <ProductPicture product={p} className="block aspect-square w-full rounded-[20px]" />
                <span className="mt-2 block text-base font-bold">{formatCurrency(p.tiers[0].price, 'MXN')} <span className="text-[13px] font-medium text-gray-500">{per(p)}</span></span>
                <span className="line-clamp-2 text-sm leading-[19px]">{nameOf(p, language)}</span>
                <span className="block text-[13px] text-gray-500">{c(`Desde ${min} ${unit.many(min)}`, `From ${min} ${unit.many(min)}`, `${min} ${unit.many(min)}起`)}</span>
            </Link>
        </li>
    );
};
/** Wholesale goods inside a text: each one leads to its page, where it goes onto the list. */
export const Goods: React.FC<{ goods: WholesaleProduct[]; surface: string }> = ({ goods, surface }) => <ul className={grid}>{goods.map((p, i) => <Good key={p.code} product={p} surface={surface} pos={i + 1} />)}</ul>;

const Listing: React.FC<{ listing: AgentListing; surface: string; pos: number }> = ({ listing: l, surface, pos }) => {
    const { formatCurrency } = useRegion(), from = { surface, pos }, seen = useSeen<HTMLLIElement>('usado', l.id, from);
    return (
        <li ref={seen} data-card className="min-w-0">
            <Link to={`/product/${l.id}`} onClick={() => pressed('usado', l.id, from)} className={link}>
                <span className="block aspect-square w-full overflow-hidden rounded-[20px] bg-gray-100">{l.image && <img src={getOptimizedImageUrl(l.image, 'thumbnail')} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}</span>
                <span className="mt-2 block text-lg font-bold leading-tight">{formatCurrency(l.price, l.currency)}</span>
                <span className="mt-0.5 line-clamp-2 text-sm leading-[19px]">{l.title}</span>
                {l.city && <span className="mt-0.5 block truncate text-[13px] text-gray-500">{l.city}</span>}
            </Link>
        </li>
    );
};
export const Listings: React.FC<{ listings: AgentListing[]; surface: string }> = ({ listings, surface }) => <ul className={grid}>{listings.map((l, i) => <Listing key={l.id} listing={l} surface={surface} pos={i + 1} />)}</ul>;

/** The large picture on top of a page and on its card. */
export const Cover: React.FC<{ page: PageCard; className?: string; eager?: boolean }> = ({ page, className = '', eager = false }) => (
    <img src={coverPath(page)} alt="" width={1280} height={720} loading={eager ? undefined : 'lazy'} decoding="async" className={`block aspect-video w-full rounded-3xl bg-blush object-cover ${className}`} />
);
/** Pages to go on with. */
export const PageCards: React.FC<{ pages: PageCard[] }> = ({ pages }) => (
    <ul className="grid gap-x-5 gap-y-8 sm:grid-cols-2 md:grid-cols-3">
        {pages.map(p => (
            <li key={`${p.kind}/${p.slug}`} className="min-w-0">
                <Link to={pagePath(p)} className="block rounded-3xl focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                    <Cover page={p} />
                    <span className="mt-3 block text-[17px] font-bold leading-snug">{p.title}</span>
                    <span className="mt-1 line-clamp-2 text-[15px] leading-[21px] text-gray-600">{p.description}</span>
                </Link>
            </li>
        ))}
    </ul>
);
