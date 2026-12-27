import { categoryById, groupById } from '../../../api/_lib/domain/wholesaleGroups';
import { SHOP_TYPES, type ShopType } from '../../../api/_lib/domain/shops';
import { stockPath, type PageView } from '../../../api/_lib/domain/pages';

type Text = Pick<PageView, 'kind' | 'slug' | 'category' | 'parts' | 'goods'>;

/** Whether a text is about what a shop can order here: a theme always, a guide when it shows wholesale goods. */
export const isWholesale = (p: Pick<Text, 'kind' | 'parts' | 'goods'>): boolean =>
    p.kind === 'tema' || p.kind === 'guia' && (p.goods.length > 0 || p.parts.some(x => x?.is === 'goods' || x?.is === 'sum' || x?.is === 'stock'));

/** The kind of shop a text is for: the one in its address, or whoever usually sells its category. */
export const shopOf = (p: Pick<Text, 'slug' | 'category'>): ShopType | undefined =>
    SHOP_TYPES.find(s => p.slug.split('-').includes(s)) ?? categoryById(groupById(p.category)?.category ?? p.category)?.shops[0];

/** Where a first order for the reader opens: the one the text itself puts together, or one for that kind of shop. */
export const firstOrderPath = (p: Text, budget: number): string => {
    const own = p.parts.find(x => x?.is === 'stock'), shop = shopOf(p);
    return own?.is === 'stock' ? stockPath(own) : shop ? stockPath({ shop, budget, list: '' }) : '/mayoreo';
};
