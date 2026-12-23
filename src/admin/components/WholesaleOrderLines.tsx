import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { WholesaleProduct } from '../types/admin';
import { Button } from '@/components/ui/primitives';
import { copyText } from '@/lib/clipboard';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { lineTotal, unitPrice, type ListItem, type WholesaleProduct as Sold } from '../../../api/_lib/domain/wholesaleOrder';

const pesos = (n: number) => `MX$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/** A customer's list as a buying list: which product, how many packs, and where it is bought (the internal note). */
export const WholesaleOrderLines: React.FC<{ items: ListItem[]; products: WholesaleProduct[] }> = ({ items, products }) => {
    const [copied, setCopied] = useState(false);
    const lines = items.map(i => ({ ...i, product: products.find(p => p.code.toUpperCase() === i.code) }));
    const found = lines.filter((l): l is typeof l & { product: WholesaleProduct } => !!l.product);
    const missing = lines.filter(l => !l.product);
    const priceOf = (p: WholesaleProduct) => p as unknown as Sold;
    const total = found.reduce((sum, l) => sum + lineTotal(priceOf(l.product), l.pieces), 0);
    const packs = (p: WholesaleProduct, pieces: number) => (p.step > 1 && pieces % p.step === 0 ? `${pieces} 件（${pieces / p.step} 包）` : `${pieces} 件`);
    const copy = async () => {
        const text = found.map(l => `${l.code} ${l.product.title_zh || l.product.title_es}：${packs(l.product, l.pieces)}\n${l.product.note_zh}`).join('\n\n');
        if (!(await copyText(text))) return;
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
    };
    return (
        <section className="mt-4 rounded-3xl bg-white px-4 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="text-lg font-bold">客户的清单</h2><p className="text-[15px] text-gray-600">{found.length} 种商品，合计 <span className="font-bold text-gray-900">{pesos(total)}</span></p></div>
                <Button size="sm" variant="secondary" icon={copied ? <Check size={16} /> : <Copy size={16} />} onClick={copy}>{copied ? '已复制' : '复制采购单'}</Button>
            </div>
            <ul className="mt-3 divide-y divide-gray-200">
                {found.map(({ code, pieces, product: p }) => (
                    <li key={code} className="flex gap-3.5 py-3.5">
                        {p.images[0] ? <img src={getOptimizedImageUrl(p.images[0], 'thumbnail')} alt="" className="h-[72px] w-[72px] flex-shrink-0 rounded-2xl bg-gray-100 object-cover" /> : <span className="h-[72px] w-[72px] flex-shrink-0 rounded-2xl bg-gray-100" />}
                        <div className="min-w-0 flex-1">
                            <p data-no-translate className="text-[15px] font-bold leading-5">{p.title_zh || p.title_es}</p>
                            <p className="mt-0.5 text-sm font-semibold">{packs(p, pieces)} × {pesos(unitPrice(priceOf(p), pieces))} = {pesos(lineTotal(priceOf(p), pieces))}</p>
                            <p data-no-translate className="mt-0.5 break-words text-[13px] text-gray-500">{p.code} · {p.note_zh || '—'}</p>
                            {(!p.in_stock || p.status === 'hidden') && <p className="mt-0.5 text-[13px] font-semibold text-amber-800">{p.in_stock ? '顾客看不到' : '缺货'}</p>}
                        </div>
                    </li>
                ))}
            </ul>
            {missing.length > 0 && <p className="mt-2 text-sm font-semibold text-red-700">目录里没有：<span data-no-translate>{missing.map(l => l.code).join('、')}</span></p>}
        </section>
    );
};
