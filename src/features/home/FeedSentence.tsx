import React from 'react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { CATEGORIES, categoryLabelKey } from '@/features/products/categories';
import { Choices, Sentence } from '@/components/ui/Sentence';
import type { Criteria } from '@/features/discovery/intent';

export const DISTANCES = [3, 10, 25, 50];

interface FeedSentenceProps {
    value: Criteria;
    onChange: (v: Criteria) => void;
    category: string;
    onCategory: (id: string) => void;
    /** Name of the chosen area; null while only the country is known. */
    area: string | null;
    country: string;
    onPlace: () => void;
}

/** Heading of the feed and its only controls: order, category, distance and place. */
export const FeedSentence: React.FC<FeedSentenceProps> = ({ value, onChange, category, onCategory, area, country, onPlace }) => {
    const c = useCopy();
    const { t, language } = useLanguage();
    const sort = value.sort ?? 'recommended';
    const orders: { value: NonNullable<Criteria['sort']>; label: string }[] = [
        { value: 'recommended', label: c('Lo recomendado', 'Recommended', '推荐') },
        { value: 'newest', label: c('Lo más nuevo', 'Newest', '最新') },
        { value: 'nearest', label: c('Lo más cerca', 'Nearest', '最近') },
        { value: 'price_asc', label: c('Lo más barato', 'Cheapest', '最便宜') },
        { value: 'price_desc', label: c('Lo más caro', 'Most expensive', '最贵') },
    ];

    const words = {
        order: {
            text: orders.find(o => o.value === sort)!.label,
            label: c('Orden', 'Order', '排序'),
            panel: (close: () => void) => <Choices options={orders} value={sort} onPick={v => { onChange({ ...value, sort: v }); close(); }} />,
        },
        category: {
            text: category === 'all' ? c('todas las categorías', 'every category', '全部分类') : t(categoryLabelKey(category)),
            label: c('Categoría', 'Category', '分类'),
            panel: (close: () => void) => (
                <Choices<string>
                    options={['all', ...CATEGORIES].map(id => ({ value: id, label: id === 'all' ? c('Todas', 'All', '全部') : t(categoryLabelKey(id)) }))}
                    value={category}
                    onPick={v => { onCategory(v); close(); }}
                />
            ),
        },
        km: {
            text: value.radius_km ? c(`a menos de ${value.radius_km} km`, `within ${value.radius_km} km of`, `${value.radius_km} 公里内`) : c('a cualquier distancia', 'at any distance from', '不限距离'),
            label: c('Distancia', 'Distance', '距离'),
            panel: (close: () => void) => (
                <Choices<number>
                    options={[...DISTANCES.map(n => ({ value: n, label: `${n} km` })), { value: 0, label: c('Sin límite', 'No limit', '不限') }]}
                    value={value.radius_km ?? 0}
                    onPick={n => { onChange({ ...value, radius_km: n || undefined }); close(); }}
                />
            ),
        },
        place: { text: area ?? country, label: c('Zona', 'Area', '区域'), onPress: onPlace },
    };

    return (
        <Sentence
            as="h2"
            size="sm"
            words={words}
            render={w => area
                ? language === 'zh' ? <>{w('category')}里{w('order')}的，离{w('place')}{w('km')}。</> : language === 'en' ? <>{w('order')} in {w('category')}, {w('km')} {w('place')}.</> : <>{w('order')} de {w('category')}, {w('km')} de {w('place')}.</>
                : language === 'zh' ? <>{w('category')}里{w('order')}的，在{w('place')}。</> : language === 'en' ? <>{w('order')} in {w('category')}, {w('place')}.</> : <>{w('order')} de {w('category')} en {w('place')}.</>}
        />
    );
};
