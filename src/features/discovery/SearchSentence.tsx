import React from 'react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { englishArticle } from '@/i18n/englishArticle';
import { spanishArticle } from '@/i18n/spanishArticle';
import { useRegion } from '@/contexts/RegionContext';
import { CATEGORIES, categoryLabelKey } from '@/features/products/categories';
import { Choices, Sentence } from '@/components/ui/Sentence';
import { Button } from '@/components/ui/primitives';
import { DISTANCES } from '@/features/home/FeedSentence';
import { parseAmount, type Criteria } from './intent';

/** "Busco audífonos por menos de MX$150, con o sin envío, a menos de 10 km." Every condition is a word. */
export const SearchSentence: React.FC<{
    value: Criteria;
    category: string;
    onChange: (v: Criteria, category?: string) => void;
    area: string | null;
    onPlace: () => void;
}> = ({ value, category, onChange, area, onPlace }) => {
    const c = useCopy();
    const { t, language } = useLanguage();
    const { currency, formatCurrency } = useRegion();
    const money = (n: number) => formatCurrency(n, currency);
    const label = category === 'all' ? '' : t(categoryLabelKey(category));
    const sorts: { value: NonNullable<Criteria['sort']> | 'relevance'; label: string }[] = [
        { value: 'relevance', label: c('primero lo más parecido', 'closest match first', '最相关的排前面') },
        { value: 'newest', label: c('primero lo más nuevo', 'newest first', '最新的排前面') },
        { value: 'nearest', label: c('primero lo más cerca', 'nearest first', '最近的排前面') },
        { value: 'price_asc', label: c('primero lo más barato', 'cheapest first', '便宜的排前面') },
        { value: 'price_desc', label: c('primero lo más caro', 'most expensive first', '贵的排前面') },
    ];
    const deliveries: { value: NonNullable<Criteria['delivery']> | 'any'; label: string }[] = [
        { value: 'any', label: c('con o sin envío', 'shipped or not', '邮寄自提都行') },
        { value: 'meetup', label: c('en persona', 'in person', '当面交易') },
        { value: 'shipping', label: c('con envío', 'shipped', '可以邮寄') },
    ];
    const limits = [...new Set([value.max_price, 100, 500, 1000, 5000].filter((n): n is number => !!n))].sort((a, b) => a - b);

    const distances = [...DISTANCES.map(n => ({ value: n, label: `${n} km` }))];
    const pickDistance = (n: number) => { onChange({ ...value, radius_km: n || undefined }); if (n && !area) onPlace(); };
    const pickSort = (v: NonNullable<Criteria['sort']> | 'relevance') => { onChange({ ...value, sort: v === 'relevance' ? undefined : v }); if (v === 'nearest' && !area) onPlace(); };
    const fromWhere = (close: () => void) => (
        <Button variant="ghost" size="sm" className="mt-1 !px-2" onClick={() => { close(); onPlace(); }}>
            {area ? c(`Medir desde otra zona (${area})`, `Measure from another area (${area})`, `换个起点（${area}）`) : c('Elegir desde dónde', 'Choose from where', '选择起点')}
        </Button>
    );
    // Conditions nobody set stay behind one word, so the sentence says only what matters.
    const unset = { delivery: !value.delivery, place: !value.radius_km, sort: !value.sort };
    const group = (title: string, children: React.ReactNode) => <div className="px-1"><p className="mb-1.5 text-[13px] font-medium text-gray-600">{title}</p>{children}</div>;

    const words = {
        thing: {
            text: value.q && label ? c(`${value.q} en ${label}`, `${value.q} in ${label}`, `${label}里的${value.q}`) : value.q || label || c('de todo', 'anything', '任何东西'),
            label: c('Qué buscas', 'What you are after', '找什么'),
            panel: (close: () => void) => (
                <Choices<string>
                    options={['all', ...CATEGORIES].map(id => ({ value: id, label: id === 'all' ? c('Todas las categorías', 'Every category', '全部分类') : t(categoryLabelKey(id)) }))}
                    value={category}
                    onPick={id => { onChange(value, id); close(); }}
                    custom={{ placeholder: c('Escribe qué buscas', 'Type what you want', '输入想找的东西'), submitLabel: c('Buscar', 'Search', '搜索'), initial: value.q, maxLength: 120, onSubmit: q => { onChange({ ...value, q, wish: undefined }); close(); } }}
                />
            ),
        },
        wish: {
            text: value.wish ?? '',
            label: c('Cómo lo quieres', 'What it should be like', '有什么要求'),
            panel: (close: () => void) => (
                <Choices<string>
                    options={[{ value: '', label: c('No importa', "Doesn't matter", '都可以') }]}
                    value={undefined}
                    onPick={() => { onChange({ ...value, wish: undefined }); close(); }}
                    custom={{ placeholder: c('Color, tamaño, para quién…', 'Colour, size, who it is for…', '颜色、大小、给谁用…'), submitLabel: c('Usar', 'Use', '确定'), initial: value.wish, maxLength: 60, onSubmit: wish => { onChange({ ...value, wish: wish.trim() || undefined }); close(); } }}
                />
            ),
        },
        limit: {
            text: value.min_price && value.max_price ? c(`de ${money(value.min_price)} a ${money(value.max_price)}`, `from ${money(value.min_price)} to ${money(value.max_price)}`, `${money(value.min_price)} 到 ${money(value.max_price)}`)
                : value.min_price ? c(`desde ${money(value.min_price)}`, `from ${money(value.min_price)}`, `${money(value.min_price)} 以上`)
                : value.max_price ? c(`por menos de ${money(value.max_price)}`, `for under ${money(value.max_price)}`, `${money(value.max_price)}\u00a0以内`) : c('a cualquier precio', 'at any price', '价格不限'),
            label: c('Precio máximo', 'Highest price', '最高价'),
            panel: (close: () => void) => (
                <Choices<number>
                    options={[...limits.map(n => ({ value: n, label: money(n) })), { value: 0, label: c('Sin límite', 'No limit', '不限') }]}
                    value={value.max_price ?? 0}
                    onPick={n => { onChange({ ...value, min_price: undefined, max_price: n || undefined }); close(); }}
                    custom={{ placeholder: c('Otra cantidad', 'Another amount', '其他金额'), submitLabel: c('Usar', 'Use', '确定'), inputMode: 'numeric', maxLength: 9, onSubmit: s => { const n = parseAmount(s.replace(/[^\d.,]/g, '')); if (n > 0 && n <= 1e8) { onChange({ ...value, min_price: undefined, max_price: n }); close(); } } }}
                />
            ),
        },
        delivery: {
            text: deliveries.find(d => d.value === (value.delivery ?? 'any'))!.label,
            label: t('modal.label.delivery'),
            panel: (close: () => void) => <Choices options={deliveries} value={value.delivery ?? 'any'} onPick={d => { onChange({ ...value, delivery: d === 'any' ? undefined : d }); close(); }} />,
        },
        place: {
            text: value.radius_km ? c(`a menos de ${value.radius_km} km`, `within ${value.radius_km} km`, `${value.radius_km} 公里内`) : '',
            label: c('Distancia', 'Distance', '距离'),
            panel: (close: () => void) => (
                <div>
                    <Choices<number> options={[...distances, { value: 0, label: c('Sin límite', 'No limit', '不限') }]} value={value.radius_km ?? 0} onPick={n => { pickDistance(n); close(); }} />
                    {fromWhere(close)}
                </div>
            ),
        },
        sort: {
            text: sorts.find(x => x.value === (value.sort ?? 'relevance'))!.label,
            label: c('Orden', 'Order', '排序'),
            panel: (close: () => void) => <Choices options={sorts} value={value.sort ?? 'relevance'} onPick={v => { pickSort(v); close(); }} />,
        },
        more: {
            text: Object.values(unset).every(Boolean) ? c('sin más condiciones', 'nothing else', '没有别的要求') : c('y nada más', 'and nothing else', '其他不限'),
            label: c('Más condiciones', 'More conditions', '更多条件'),
            panel: (close: () => void) => (
                <div className="space-y-3.5">
                    {unset.delivery && group(t('modal.label.delivery'), <Choices options={deliveries.filter(d => d.value !== 'any')} value={undefined} onPick={d => { onChange({ ...value, delivery: d as Criteria['delivery'] }); close(); }} />)}
                    {unset.place && group(c('Distancia', 'Distance', '距离'), <><Choices<number> options={distances} value={undefined} onPick={n => { pickDistance(n); close(); }} />{area && fromWhere(close)}</>)}
                    {unset.sort && group(c('Orden', 'Order', '排序'), <Choices options={sorts.filter(x => x.value !== 'relevance')} value={undefined} onPick={v => { pickSort(v); close(); }} />)}
                </div>
            ),
        },
    };
    const anyUnset = Object.values(unset).some(Boolean);
    const flows = /^(?:para|con|de|del|que|sin|en|por|como)\s|^\p{L}+$/iu.test(value.wish ?? '');

    return (
        <Sentence
            size="md"
            words={words}
            className="max-w-4xl"
            render={w => {
                const comma = language === 'zh' ? '，' : ', ';
                const rest = [value.delivery && w('delivery'), value.radius_km && w('place'), value.sort && w('sort'), anyUnset && w('more')].filter(Boolean);
                return (
                    <>
                        {language === 'zh'
                            // 好看的 goes before the thing; anything else after it.
                            ? <>找{value.wish?.endsWith('的') && w('wish')}{w('thing')}，{value.wish && !value.wish.endsWith('的') && <>{w('wish')}，</>}{w('limit')}</>
                            : language === 'en' ? <>Looking for {englishArticle(value.q)}{w('thing')}{value.wish && <>, {w('wish')},</>} {w('limit')}</>
                            // "una bici para mi hija", "una bici bonita"; but "un juguete, regalo de cumpleaños,"
                            : <>Busco {spanishArticle(value.q)}{w('thing')}{value.wish && (flows ? <> {w('wish')}</> : <>, {w('wish')},</>)} {w('limit')}</>}
                        {rest.map((node, i) => <React.Fragment key={i}>{comma}{node}</React.Fragment>)}
                        {language === 'zh' ? '。' : '.'}
                    </>
                );
            }}
        />
    );
};
