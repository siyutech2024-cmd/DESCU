import type { AgentListing } from './agentListing.js';
import type { PageKind } from '../schemas/pages.js';
import type { ShopType } from './shops.js';
import type { WholesaleProduct } from './wholesaleOrder.js';

/** Pages written in the back office as everybody reads them, with the goods of today in their places. */
export type { PageKind } from '../schemas/pages.js';

export interface PageCard { kind: PageKind; slug: string; title: string; description: string; /** Since when it can be read. */ at: string; changed: string; category: string | null; /** busco: the thing and what people usually pay at most. */ q: string | null; max: number | null }
/** One request as others see it: never who it is from. */
export interface Wanted { id: string; q: string; max: number | null; city: string | null; at: string; page: string | null }
/** What stands where a line in {{…}} is; null when there is nothing of it today. */
export type Part =
    | { is: 'goods'; goods: WholesaleProduct[]; /** The category they are from, or the words. */ slug: string | null; q: string | null }
    | { is: 'listings'; listings: AgentListing[]; q: string }
    | { is: 'sum'; product: WholesaleProduct; pieces: number; cost: number; price: number; income: number; left: number }
    /** A first order: proposed today for a kind of shop and a budget, or put together by hand (without them). `shipping`: what it costs at least. */
    | { is: 'stock'; shop?: ShopType; budget?: number; list: string; products: number; total: number; shipping: number; pictures: string[] }
    | { is: 'page'; page: PageCard }
    | null;
export interface PageView extends PageCard {
    body: string; faq: { q: string; a: string }[]; words: string[];
    /** In the order of the {{…}} lines that make sense. */
    parts: Part[];
    goods: WholesaleProduct[]; listings: AgentListing[]; wanted: Wanted[]; asking: number;
    /** What the thing goes for on DESCU, from at least three listings or sales. */
    price: { low: number; mid: number; high: number; sample: number; sold: boolean } | null;
    related: PageCard[];
}

/** Where a first order opens, to be changed and sent. */
export const stockPath = (p: { shop?: ShopType; budget?: number; list: string }): string => (p.shop && p.budget ? `/mayoreo?tienda=${p.shop}&monto=${p.budget}` : `/mayoreo?lista=${p.list}`);
export const pagePath = (p: { kind: PageKind; slug: string }): string => (p.kind === 'guia' ? `/guias/${p.slug}` : p.kind === 'busco' ? `/busco/${p.slug}` : `/mayoreo/t/${p.slug}`);
/** 1280 × 720, put together from the photos of the goods on the page. The day in the address makes a new one after a change. */
export const coverPath = (p: { kind: PageKind; slug: string; changed: string }): string => `/portada/${p.kind}/${p.slug}.jpg?v=${p.changed.slice(0, 10).replace(/-/g, '')}`;
