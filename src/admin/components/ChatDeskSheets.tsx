import React, { useEffect, useState } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import { inputClass } from '@/components/ui/primitives';
import { SmallPicture } from '@/features/mayoreo/ProductPicture';
import { READY_ANSWERS, productAnswer } from '@/features/mayoreo/chat/readyAnswers';
import { amount } from '../../../api/_lib/domain/wholesaleOrder';
import type { ChatLang } from '../../../api/_lib/domain/wholesaleChat';
import { adminApi } from '../services/adminApi';
import { getAdminLang } from '../i18n';
import type { WholesaleProduct } from '../types/admin';

/** A text in the customer's language and what it says, for the team to look over before it goes. */
export interface Draft { zh: string; said: string; about?: string }

/** What the team says all day. */
export const ReadySheet: React.FC<{ language: ChatLang; onPick: (d: Draft) => void; onClose: () => void }> = ({ language, onPick, onClose }) => {
    const mine = getAdminLang();
    return (
        <Sheet open variant="bottom" size="md" onClose={onClose} title="常用语" closeLabel="关闭">
            <ul className="divide-y divide-gray-200 border-t border-gray-200 pb-3">
                {READY_ANSWERS.map(a => (
                    <li key={a.id}><button type="button" data-no-translate onClick={() => { onPick({ zh: a.zh, said: a[language] }); onClose(); }} className="block w-full rounded-2xl py-3 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                        <span className="block text-[15px] font-semibold leading-[21px]">{mine === 'es' ? a.es : a.zh}</span>
                        {mine !== language && <span className="mt-0.5 block text-[13px] leading-[19px] text-gray-500">{a[language]}</span>}
                    </button></li>
                ))}
            </ul>
        </Sheet>
    );
};

/** Looks for goods in the whole catalogue and puts one into the answer, with its price of today. */
export const GoodsSheet: React.FC<{ language: ChatLang; onPick: (d: Draft) => void; onClose: () => void }> = ({ language, onPick, onClose }) => {
    const mine = getAdminLang();
    const [word, setWord] = useState(''), [found, setFound] = useState<WholesaleProduct[] | null>(null), [busy, setBusy] = useState(false);
    useEffect(() => {
        const q = word.trim();
        if (q.length < 2) { setFound(null); return; }
        let alive = true;
        const wait = setTimeout(() => {
            setBusy(true);
            adminApi.getWholesale({ q, show: 'active' }).then(({ data }) => { if (alive) setFound((data?.products ?? []).slice(0, 20)); }, () => { if (alive) setFound([]); }).finally(() => { if (alive) setBusy(false); });
        }, 300);
        return () => { alive = false; clearTimeout(wait); };
    }, [word]);
    return (
        <Sheet open variant="bottom" size="md" onClose={onClose} title="发商品" closeLabel="关闭">
            <div className="min-h-[50dvh] pb-4">
                <input type="search" autoComplete="off" data-autofocus value={word} onChange={e => setWord(e.target.value)} placeholder="搜名称、编号或货号" aria-label="搜名称、编号或货号" className={inputClass} />
                {busy && !found && <p role="status" className="py-6 text-center text-[15px] text-gray-500">正在找…</p>}
                {found?.length === 0 && <p className="py-6 text-center text-[15px] text-gray-500">没有找到</p>}
                <ul className="mt-2">
                    {found?.map(p => (
                        <li key={p.id}><button type="button" onClick={() => { onPick({ ...productAnswer(p, language), about: p.code }); onClose(); }} className="flex w-full items-center gap-3 rounded-2xl py-2 text-left hover:bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                            <span className="block h-14 w-14 flex-shrink-0 overflow-hidden rounded-xl bg-gray-100">{p.images[0] && <SmallPicture src={p.images[0]} className="h-full w-full object-cover" />}</span>
                            <span className="min-w-0 flex-1"><span data-no-translate className="block truncate text-[15px] font-semibold">{mine === 'es' ? p.title_es : p.title_zh || p.title_es}</span><span className="block text-[13px] text-gray-500"><span data-no-translate>{p.code} · {p.tiers[0]?.min}+ MX${amount(p.tiers[0]?.price ?? 0)}</span>{!p.in_stock && <span className="font-semibold text-red-700"> · 缺货</span>}</span></span>
                        </button></li>
                    ))}
                </ul>
            </div>
        </Sheet>
    );
};
