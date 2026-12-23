import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MAX_LIST, buildOrder, linesFor, linesOf, listOf, minimum, orderFromList, orderTotal, readList, type Order, type WholesaleProduct } from './order';
import { saveList, savedList } from './savedList';
import { isShop, type ShopType } from './shops';

export const BUDGETS = [2000, 5000, 10000, 20000];
const FIRST_SHOP: ShopType = 'papeleria';

/** A list that was put aside, so that nothing somebody made is lost with one tap. */
type Aside = { list: string; shop: ShopType | null; listed: boolean } | 'proposal';

const start = (params: URLSearchParams) => {
    const link = params.get('lista') ?? '';
    const shop = params.get('tienda'), budget = Number(params.get('monto'));
    const last = savedList();
    // Coming back without asking for anything new: the list from last time.
    const fromLink = readList(link).length > 0;
    const back = !fromLink && !shop && !params.has('monto') && last.lista !== '';
    const list = fromLink ? link : back ? last.lista : '';
    const asked = back ? last.shop : shop;
    return {
        list, fromLink,
        shop: isShop(asked) ? asked : list ? null : FIRST_SHOP,
        budget: budget >= 100 && budget <= 1e7 ? budget : BUDGETS[1],
        // Whoever comes for something else can still go back to their own list.
        aside: !back && last.lista && last.lista !== link ? { list: last.lista, shop: isShop(last.shop) ? last.shop : null, listed: true } : null,
    };
};

/**
 * The list on /mayoreo: a proposal for a shop and a budget, or what the person chose. The address always carries it,
 * so reloading keeps it and copying shares it; what somebody chose by hand also stays on their device.
 */
export const useWholesaleList = (products: WholesaleProduct[]) => {
    const [params, setParams] = useSearchParams();
    const [first] = useState(() => start(params));
    const [order, setOrder] = useState<Order>({});
    /** Chosen by the person, not proposed. */
    const [mine, setMine] = useState(first.list !== '');
    /** The page shows a finished list, not a proposal for a budget; the shop is only who it is for. */
    const [listed, setListed] = useState(first.list !== '');
    const [shop, setShop] = useState<ShopType | null>(first.shop);
    const [budget, setBudget] = useState(first.budget);
    const [aside, setAside] = useState<Aside | null>(first.aside);
    /** The last product taken off, where it was: it can be put back. */
    const [taken, setTaken] = useState<{ product: WholesaleProduct; pieces: number; at: number; after: string | null } | null>(null);
    /** Codes of the list that cannot be ordered any more. */
    const [missing, setMissing] = useState<string[]>([]);
    /** A list still to be read, as soon as the catalogue is here. */
    const [unread, setUnread] = useState(first.list);
    const touched = useRef(false);
    const loaded = products.length > 0;

    useEffect(() => {
        if (!loaded || !unread) return;
        const read = orderFromList(products, readList(unread));
        setUnread('');
        setMissing(read.missing);
        setOrder(read.order);
        // Nothing of it is on sale any more: a fresh proposal says more than an empty list.
        if (Object.keys(read.order).length === 0) { setListed(false); setMine(false); setShop(s => s ?? FIRST_SHOP); }
    }, [loaded, products, unread]);

    useEffect(() => {
        if (!mine) setOrder(buildOrder(products, shop ?? FIRST_SHOP, budget, linesFor(budget)));
    }, [products, shop, budget, mine]);

    // The catalogue is read again now and then: what sold out meanwhile leaves the list, and is named.
    const lines = useMemo(() => linesOf(products, order).filter(p => p.in_stock), [products, order]);
    const current = useMemo(() => Object.fromEntries(lines.map(p => [p.id, order[p.id]])), [lines, order]);
    const gone = useMemo(() => {
        const byCode = new Map(products.map(p => [p.code, p]));
        const out = linesOf(products, order).filter(p => !p.in_stock).map(p => p.code);
        return [...new Set([...missing, ...out])].map(code => ({ code, product: byCode.get(code) ?? null }));
    }, [products, order, missing]);

    const list = useMemo(() => listOf(products, current), [products, current]);
    const settled = loaded && !unread;
    const chosen = mine ? list : '';
    const asked = shop !== FIRST_SHOP || budget !== BUDGETS[1];
    useEffect(() => {
        if (!settled) return;
        const next = new URLSearchParams(params);
        if (chosen) {
            next.set('lista', chosen);
            next.delete('monto');
            if (shop) next.set('tienda', shop); else next.delete('tienda');
        } else {
            next.delete('lista');
            if (!mine && (asked || next.has('tienda') || next.has('monto'))) { next.set('tienda', shop ?? FIRST_SHOP); next.set('monto', String(budget)); }
        }
        if (next.toString() !== params.toString()) setParams(next, { replace: true });
        // Only what the list is decides; `params` changes because of this very call.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chosen, mine, shop, budget, asked, settled]);
    useEffect(() => { if (settled && touched.current && mine) saveList(chosen, shop); }, [chosen, mine, shop, settled]);

    /** Returns false when the list is full. */
    const setPieces = useCallback((p: WholesaleProduct, pieces: number): boolean => {
        if (pieces > 0 && !order[p.id] && lines.length >= MAX_LIST) return false;
        touched.current = true;
        setMine(true);
        setAside(null);
        const ids = Object.keys(order), at = Math.max(0, ids.indexOf(p.id));
        setTaken(pieces > 0 ? null : { product: p, pieces: order[p.id] ?? minimum(p), at, after: ids[at - 1] ?? null });
        setOrder(now => {
            const next = { ...now };
            if (pieces > 0) next[p.id] = pieces; else delete next[p.id];
            return next;
        });
        return true;
    }, [order, lines.length]);
    const putBack = () => {
        if (!taken) return;
        setOrder(now => { const all = Object.entries(now); all.splice(taken.at, 0, [taken.product.id, taken.pieces]); return Object.fromEntries(all); });
        setTaken(null);
    };

    const fresh = () => { setTaken(null); setMissing([]); };
    /** A proposal for this shop and budget. A list made by hand is put aside. */
    const propose = (change: { shop?: ShopType; budget?: number } = {}) => {
        if (mine && list) setAside({ list, shop, listed });
        fresh();
        setMine(false);
        setListed(false);
        setShop(change.shop ?? shop ?? FIRST_SHOP);
        if (change.budget) setBudget(change.budget);
    };
    /** An empty list, to choose everything oneself. */
    const clear = () => {
        setAside(mine ? { list, shop, listed } : 'proposal');
        fresh();
        touched.current = true;
        setMine(true);
        setListed(true);
        setOrder({});
    };
    const bringBack = () => {
        if (!aside) return;
        setAside(null);
        fresh();
        if (aside === 'proposal') { setMine(false); setListed(false); return; }
        touched.current = true;
        setMine(true);
        setListed(aside.listed);
        setShop(aside.shop);
        setUnread(aside.list);
    };

    return {
        lines, order: current as Order, list, total: orderTotal(products, current), gone,
        mine, listed, shop, budget, fromLink: first.fromLink, reading: loaded && !!unread,
        aside, taken, setPieces, putBack, propose, clear, bringBack,
        /** Who a finished list is for; a proposal is made anew. */
        setShop: (s: ShopType) => { if (listed) { touched.current = true; setShop(s); } else propose({ shop: s }); },
        setBudget: (n: number) => propose({ budget: n }),
    };
};
export type WholesaleList = ReturnType<typeof useWholesaleList>;
