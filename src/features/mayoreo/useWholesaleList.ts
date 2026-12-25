import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api/client';
import { about } from '@/lib/events';
import { findGoods, goodsOf, refreshGoods, remember, useGoods } from './goods';
import { FIRST_SHOP, bringBack, change, list as current, putAt, putPieces, replaceList, useList } from './listStore';
import { lineTotal, listOf, orderTotal, orderable, readList, type Order, type WholesaleProduct } from './order';
import type { ShopType } from './shops';

const MINUTE = 60_000;
interface Proposal { products: WholesaleProduct[]; list: string; suited: boolean }

/** The list with its products, prices of today and everything one can do with it. Every page of Mayoreo shares it. */
export const useWholesaleList = () => {
    const state = useList();
    const seen = useGoods();
    /** The last product taken off, where it was: it can be put back. */
    const [taken, setTaken] = useState<{ product: WholesaleProduct; pieces: number; at: number; after: string | null } | null>(null);
    const [proposing, setProposing] = useState(false);
    /** Nothing is meant for this kind of shop: the proposal was made from everything there is. */
    const [suited, setSuited] = useState(true);

    const [failed, setFailed] = useState(false);
    const find = useCallback(() => { findGoods(current().items.map(i => i.code)).then(() => setFailed(false), () => setFailed(true)); }, []);
    const unknown = useMemo(() => state.items.filter(i => goodsOf(i.code) === undefined).map(i => i.code).join(), [state.items, seen]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { if (unknown) find(); }, [unknown, find]);
    // Prices and stock change: again when somebody comes back to the page, and every few minutes.
    useEffect(() => {
        const refresh = () => { if (document.visibilityState === 'visible') void refreshGoods(current().items.map(i => i.code)); };
        refresh();
        const again = setInterval(refresh, 5 * MINUTE);
        document.addEventListener('visibilitychange', refresh);
        return () => { clearInterval(again); document.removeEventListener('visibilitychange', refresh); };
    }, []);

    const { lines, order, gone } = useMemo(() => {
        const lines: WholesaleProduct[] = [], order: Order = {}, gone: { code: string; product: WholesaleProduct | null }[] = [];
        for (const { code, pieces } of state.items) {
            const p = goodsOf(code);
            if (p === undefined) continue;
            if (p?.in_stock && p.tiers.length > 0) { lines.push(p); order[p.id] = orderable(p, pieces); } else gone.push({ code, product: p });
        }
        return { lines, order, gone };
        // `seen` says that another product is known.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state.items, seen]);

    /** false: the list is full. */
    const setPieces = useCallback((p: WholesaleProduct, pieces: number): boolean => {
        remember([p]);
        const items = current().items, at = items.findIndex(i => i.code === p.code);
        if (!putPieces(p.code, pieces)) return false;
        const had = items[at]?.pieces ?? 0;
        if (had !== pieces) about(had === 0 ? 'add' : pieces > 0 ? 'qty' : 'remove', 'mayoreo', p.code, { n: pieces > 0 ? pieces : had, value: lineTotal(p, pieces > 0 ? pieces : had) });
        setTaken(pieces > 0 || at < 0 ? null : { product: p, pieces: items[at].pieces, at, after: items[at - 1]?.code ?? null });
        return true;
    }, []);
    const putBack = () => { if (taken) { putAt({ code: taken.product.code, pieces: taken.pieces }, taken.at); setTaken(null); } };

    /** A list for this shop and budget. What somebody had is put aside. Rejects when it could not be made. */
    const propose = useCallback(async (wish: { shop?: ShopType; budget?: number } = {}) => {
        const now = current(), shop = wish.shop ?? now.shop ?? FIRST_SHOP, budget = wish.budget ?? now.budget;
        setProposing(true);
        try {
            const made = await api.get<Proposal>('/api/mayoreo/proposal', { params: { shop, budget } });
            remember(made.products);
            setTaken(null);
            setSuited(made.suited);
            // One proposal after another is still the same wish; only a list made by hand is worth keeping.
            const next = { items: readList(made.list), shop, budget, proposed: true };
            if (now.proposed) change(next); else replaceList(next);
        } finally {
            setProposing(false);
        }
    }, []);

    return {
        lines, order, gone, proposing, suited, taken, putBack, setPieces, propose,
        total: orderTotal(lines, order), list: listOf(lines, order),
        proposed: state.proposed, shop: state.shop, city: state.city, budget: state.budget, before: state.before,
        /** Still finding out what is on it. */
        reading: !!unknown && !failed, failed: !!unknown && failed, retry: find,
        bringBack: () => { setTaken(null); bringBack(); },
        /** An empty list, to choose everything oneself. */
        clear: () => { setTaken(null); replaceList({ items: [] }); },
        setShop: (shop: ShopType) => change({ shop }), setCity: (city: string) => change({ city }), setBudget: (budget: number) => change({ budget }),
    };
};
export type WholesaleList = ReturnType<typeof useWholesaleList>;
