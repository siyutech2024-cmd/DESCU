import React, { useMemo, useState } from 'react';
import type { Product } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { englishArticle } from '@/i18n/englishArticle';
import { spanishArticle } from '@/i18n/spanishArticle';
import { useRegion } from '@/contexts/RegionContext';
import { Choices, Sentence } from '@/components/ui/Sentence';
import { Button } from '@/components/ui/primitives';
import { parseAmount, type Criteria, type Wish } from '@/features/discovery/intent';
import type { SellSeed } from '@/features/composer/Composer';
import { shopName, type ShopType } from '@/features/mayoreo/shops';
import { popularThings } from './popularThings';

interface WishSentenceProps {
    /** The live feed: what the sentence offers to look for comes from it. */
    products: Product[];
    onBuy: (wish: Criteria) => void;
    onSell: (seed: SellSeed) => void;
    onStock: (shop: ShopType, budget: number) => void;
}

const BUDGETS = [2000, 5000, 10000];
const HOME_SHOPS: ShopType[] = ['papeleria', 'abarrotes', 'celulares', 'belleza', 'regalos', 'ferreteria'];

/** "Quiero surtir mi papelería con $5,000." or "Quiero comprar audífonos por menos de $150." The first screen is one sentence and one button. */
export const WishSentence: React.FC<WishSentenceProps> = ({ products, onBuy, onSell, onStock }) => {
    const c = useCopy();
    const { language } = useLanguage();
    const { region, currency, formatCurrency } = useRegion();
    const [chosen, setVerb] = useState<Wish | null>(null);
    /** Wholesale ships within Mexico only, and there it comes first. */
    const verb = chosen ?? (region === 'MX' ? 'wholesale' : 'buy');
    const [thing, setThing] = useState<string | null>(null);
    const [limit, setLimit] = useState<number | 'any' | null>(null);
    const [pace, setPace] = useState<NonNullable<SellSeed['pace']>>('fair');
    const [shop, setShop] = useState<ShopType>('papeleria');
    const [budget, setBudget] = useState(BUDGETS[1]);

    const popular = useMemo(() => popularThings(products, language, currency), [products, language, currency]);
    const suggestion = popular.find(p => p.word === thing) ?? (thing === null ? popular[0] : undefined);
    const q = thing ?? suggestion?.word ?? '';
    const typicalLimit = suggestion?.budget;
    // Until somebody chooses, the limit is what most of these really cost.
    const max = limit === 'any' ? undefined : limit ?? typicalLimit;
    const money = (n: number) => formatCurrency(n, currency);

    const verbs: { value: Wish; label: string }[] = [
        { value: 'wholesale', label: c('surtir', 'stock', '进货') },
        { value: 'buy', label: c('comprar', 'buy', '买') },
        { value: 'sell', label: c('vender', 'sell', '卖') },
    ];
    const paces: { value: NonNullable<SellSeed['pace']>; label: string }[] = [
        { value: 'fast', label: c('lo antes posible', 'as soon as possible', '尽快卖掉') },
        { value: 'fair', label: c('a un precio justo', 'at a fair price', '卖个合理价') },
        { value: 'patient', label: c('sin prisa, por más', 'without rushing, for more', '不着急，多卖点') },
    ];

    const limits = [...new Set([typicalLimit, typicalLimit && typicalLimit * 2, 500, 1000, 5000].filter((n): n is number => !!n))].sort((a, b) => a - b).slice(0, 4);
    const amountPanel = (choose: (n: number) => void, options: number[], value: number | undefined, extra?: { value: number; label: string }) => (
        <Choices<number>
            value={value ?? 0}
            onPick={choose}
            options={[...options.map(n => ({ value: n, label: money(n) })), ...(extra ? [extra] : [])]}
            custom={{
                placeholder: c('Otra cantidad', 'Another amount', '其他金额'),
                submitLabel: c('Usar', 'Use', '确定'),
                inputMode: 'numeric',
                maxLength: 9,
                onSubmit: s => { const n = parseAmount(s.replace(/[^\d.,]/g, '')); if (n > 0 && n <= 1e8) choose(n); },
            }}
        />
    );

    const words = {
        verb: {
            text: verbs.find(v => v.value === verb)!.label,
            label: c('Qué quieres hacer', 'What you want to do', '你想做什么'),
            panel: (close: () => void) => <Choices<Wish> options={verbs} value={verb} onPick={v => { setVerb(v); close(); }} />,
        },
        thing: {
            text: q || c('algo usado', 'something used', '二手好物'),
            label: c('Qué buscas', 'What you are after', '找什么'),
            panel: (close: () => void) => (
                <Choices<string>
                    options={popular.map(p => ({ value: p.word, label: p.word }))}
                    value={q}
                    onPick={v => { setThing(v); setLimit(null); close(); }}
                    custom={{ placeholder: c('Escribe qué buscas', 'Type what you want', '输入想找的东西'), submitLabel: c('Usar', 'Use', '确定'), onSubmit: v => { setThing(v); setLimit('any'); close(); } }}
                    note={popular.length > 0 ? c('Esto es lo que más hay ahora.', 'This is what there is most of right now.', '这些是现在最多的。') : undefined}
                />
            ),
        },
        limit: {
            text: max ? c(`por menos de ${money(max)}`, `for under ${money(max)}`, `${money(max)}\u00a0以内`) : c('a cualquier precio', 'at any price', '价格不限'),
            label: c('Hasta cuánto', 'Up to how much', '最多花多少'),
            panel: (close: () => void) => amountPanel(n => { setLimit(n || 'any'); close(); }, limits, max, { value: 0, label: c('Sin límite', 'No limit', '不限') }),
        },
        pace: {
            text: paces.find(p => p.value === pace)!.label,
            label: c('Con qué prisa', 'How soon', '多急'),
            panel: (close: () => void) => <Choices options={paces} value={pace} onPick={v => { setPace(v); close(); }} />,
        },
        shop: {
            text: c(`mi ${shopName(shop, 'es')}`, `my ${shopName(shop, 'en')}`, `我的${shopName(shop, 'zh')}`),
            label: c('Tu tienda', 'Your shop', '你的店'),
            panel: (close: () => void) => (
                <Choices<ShopType> options={HOME_SHOPS.map(id => ({ value: id, label: shopName(id, language) }))} value={shop} onPick={v => { setShop(v); close(); }} />
            ),
        },
        budget: {
            text: money(budget),
            label: c('Presupuesto', 'Budget', '预算'),
            panel: (close: () => void) => amountPanel(n => { if (n) { setBudget(n); close(); } }, BUDGETS, budget),
        },
    };

    const sentence = (w: (k: keyof typeof words) => React.ReactNode) => {
        if (verb === 'sell') return language === 'zh' ? <>我想{w('verb')}一样东西，{w('pace')}。</> : language === 'en' ? <>I want to {w('verb')} something {w('pace')}.</> : <>Quiero {w('verb')} algo {w('pace')}.</>;
        if (verb === 'wholesale') return language === 'zh' ? <>我想给{w('shop')}{w('verb')}，预算 {w('budget')}。</> : language === 'en' ? <>I want to {w('verb')} {w('shop')} with {w('budget')}.</> : <>Quiero {w('verb')} {w('shop')} con {w('budget')}.</>;
        return language === 'zh' ? <>我想{w('verb')}{w('thing')}，{w('limit')}。</> : language === 'en' ? <>I want to {w('verb')} {q ? englishArticle(q) : ''}{w('thing')} {w('limit')}.</> : <>Quiero {w('verb')} {q ? spanishArticle(q) : ''}{w('thing')} {w('limit')}.</>;
    };

    const act = () => {
        if (verb === 'sell') onSell({ pace });
        else if (verb === 'wholesale') onStock(shop, budget);
        else onBuy({ q, max_price: max });
    };

    return (
        <section aria-label={c('Dime qué quieres', 'Tell me what you want', '告诉我你想要什么')}>
            <Sentence size="lg" words={words} render={sentence} className="max-w-3xl" />
            <Button size="lg" className="mt-5 w-full md:w-auto md:min-w-[260px]" onClick={act}>
                {verb === 'sell' ? c('Empezar con una foto', 'Start with a photo', '拍张照开始') : verb === 'wholesale' ? c('Arma mi pedido', 'Build my order', '帮我配货') : c('Búscalo por mí', 'Find it for me', '帮我找')}
            </Button>
            <p className="mt-3 text-[13px] text-gray-500">{c('Toca las palabras rosas para cambiarlas.', 'Tap the pink words to change them.', '点粉色的词就能改。')}</p>
        </section>
    );
};
