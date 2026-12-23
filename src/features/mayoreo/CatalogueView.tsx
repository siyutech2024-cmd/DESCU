import React, { useDeferredValue, useMemo } from 'react';
import { LayoutGrid, Search } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { AgentLine, Button, ChoiceChip, inputClass } from '@/components/ui/primitives';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { EVERYTHING, designs, kindChoices, nameOf, narrow, sizeChoices, type Choice, type Narrowing } from './catalogue';
import { minimum, type WholesaleProduct } from './order';
import { ProductPicture } from './ProductPicture';
import { wholesaleCategoryName } from './shops';
import { Stepper } from './Stepper';
import type { WholesaleList } from './useWholesaleList';

/** Cards shown at a time. */
export const PAGE = 24;
/** A catalogue this small needs no search. */
const SMALL = 12;

const Kind: React.FC<{ selected: boolean; name: string; picture?: string | null; onClick: () => void }> = ({ selected, name, picture, onClick }) => (
    <button type="button" aria-pressed={selected} onClick={onClick} className="w-[78px] flex-shrink-0 rounded-2xl text-center focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
        <span className={`grid h-[78px] w-[78px] place-items-center overflow-hidden rounded-2xl bg-gray-100 text-gray-700 ${selected ? 'ring-[2.5px] ring-inset ring-gray-900' : ''}`}>
            {picture ? <img src={getOptimizedImageUrl(picture, 'thumbnail')} alt="" loading="lazy" className="h-full w-full object-cover mix-blend-multiply" /> : <LayoutGrid size={24} />}
        </span>
        <span className={`mt-1.5 line-clamp-2 block text-[13px] leading-[17px] ${selected ? 'font-bold' : 'font-medium text-gray-700'}`}>{name}</span>
    </button>
);

/** Everything Mayoreo sells, by motif and size, one card per design. What is on the list stays where it is, with its quantity. */
export const CatalogueView: React.FC<{
    list: WholesaleList; products: WholesaleProduct[]; money: (n: number) => string;
    by: Narrowing; shown: number; onLook: (change: Partial<Narrowing>) => void; onMore: () => void;
    onOpen: (p: WholesaleProduct) => void; onPieces: (p: WholesaleProduct, n: number) => void; onClear: () => void;
}> = ({ list, products, money, by, shown, onLook, onMore, onOpen, onPieces, onClear }) => {
    const c = useCopy();
    const { language } = useLanguage();
    const looking = useDeferredValue(by);
    const cards = useMemo(() => designs(narrow(products, looking)), [products, looking]);
    const categories = useMemo<Choice[]>(() => [...new Set(products.map(p => p.category))].map(id => ({ id, name: wholesaleCategoryName(id, language), count: 0, picture: null })), [products, language]);
    // Motifs and sizes of what is looked at: another category has others.
    const within = useMemo(() => products.filter(p => (by.category === 'all' || p.category === by.category) && (by.depot === 'all' || (p.depot ?? '') === by.depot)), [products, by.category, by.depot]);
    const kinds = useMemo(() => kindChoices(within, language), [within, language]);
    const sizes = useMemo(() => sizeChoices(within, language), [within, language]);
    const { order, lines, mine, aside } = list;
    const strip = 'no-scrollbar -mx-4 flex items-start gap-2.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0';
    const chips = (label: string, any: string, value: string, choices: Choice[], pick: (id: string) => void) => (
        <div role="group" aria-label={label} className={`${strip} mt-4`}>
            <ChoiceChip selected={value === 'all'} onClick={() => pick('all')} className="flex-shrink-0">{any}</ChoiceChip>
            {choices.map(x => <ChoiceChip key={x.id} selected={value === x.id} onClick={() => pick(x.id)} className="flex-shrink-0">{x.name}</ChoiceChip>)}
        </div>
    );

    return (
        <section className="mt-5">
            {!mine && lines.length > 0 && (
                <div className="mb-4">
                    <AgentLine>{c(`Tu lista ya trae ${lines.length} productos que te propuse. Lo que agregues se suma`, `Your list already has ${lines.length} products I proposed. What you add goes on top`, `清单里已经有我配的 ${lines.length} 种商品，你再选的会加进去`)}</AgentLine>
                    <button type="button" className="min-h-11 text-sm font-bold text-brand-700" onClick={onClear}>{c('Prefiero elegir todo yo', 'I would rather choose everything', '我想全部自己选')}</button>
                </div>
            )}
            {mine && lines.length === 0 && aside && (
                <div className="mb-4">
                    <AgentLine>{c('Tu lista quedó vacía. Elige lo que quieras', 'Your list is empty now. Choose what you like', '清单已清空，随便选')}</AgentLine>
                    <button type="button" className="min-h-11 text-sm font-bold text-brand-700" onClick={list.bringBack}>{c('Deshacer', 'Undo', '撤销')}</button>
                </div>
            )}
            {products.length > SMALL && (
                <label className="relative block">
                    <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" />
                    <input type="search" enterKeyHint="search" maxLength={60} value={by.text} onChange={e => onLook({ text: e.target.value })} placeholder={c('Busca en el catálogo', 'Search the catalogue', '在目录里搜索')} aria-label={c('Busca en el catálogo', 'Search the catalogue', '在目录里搜索')} className={`${inputClass} !rounded-full !pl-11`} />
                </label>
            )}
            {by.depot !== 'all' && <ChoiceChip selected className="mt-4" onClick={() => onLook({ depot: 'all' })}>{c(`Solo bodega ${by.depot}`, `Only warehouse ${by.depot}`, `只看 ${by.depot} 号仓`)} ×</ChoiceChip>}
            {categories.length > 1 && chips(c('Categoría', 'Category', '分类'), c('Todo', 'Everything', '全部'), by.category, categories, id => onLook({ category: id, kind: 'all', size: 'all' }))}
            {kinds.length > 0 && (
                <div role="group" aria-label={c('Motivo', 'Motif', '图案')} className={`${strip} mt-4`}>
                    <Kind selected={by.kind === 'all'} name={c('Todo', 'Everything', '全部')} onClick={() => onLook({ kind: 'all' })} />
                    {kinds.map(k => <Kind key={k.id} selected={by.kind === k.id} name={k.name} picture={k.picture} onClick={() => onLook({ kind: by.kind === k.id ? 'all' : k.id })} />)}
                </div>
            )}
            {sizes.length > 0 && chips(c('Tamaño', 'Size', '尺寸'), c('Todos los tamaños', 'Any size', '全部尺寸'), by.size, sizes, id => onLook({ size: id }))}
            {cards.length === 0 ? (
                <div className="mt-6">
                    <p className="text-[15px] leading-[22px]">{c('No tengo nada así en el catálogo.', 'There is nothing like that in the catalogue.', '目录里没有这样的商品。')}</p>
                    <Button size="sm" variant="secondary" className="mt-3" onClick={() => onLook(EVERYTHING)}>{c('Ver todo', 'See everything', '看全部')}</Button>
                </div>
            ) : (
                <>
                    <p className="mt-5 text-[13px] text-gray-500" aria-live="polite">{c(`${cards.length} ${cards.length === 1 ? 'diseño' : 'diseños'}`, `${cards.length} ${cards.length === 1 ? 'design' : 'designs'}`, `${cards.length} 款`)}</p>
                    <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4 md:gap-x-5">
                        {cards.slice(0, shown).map(({ key, products: [p, ...more] }) => {
                            const name = nameOf(p, language);
                            const onList = [p, ...more].reduce((sum, x) => sum + (order[x.id] ?? 0), 0);
                            return (
                                <li key={key} className="flex min-w-0 flex-col">
                                    <button type="button" onClick={() => onOpen(p)} className="block w-full rounded-[20px] text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                        <ProductPicture product={p} className={`block aspect-square w-full rounded-[20px] ${p.in_stock ? '' : 'opacity-50 grayscale'}`} />
                                        <span className="mt-2 block text-base font-bold">{more.length > 0 && <span className="text-[13px] font-medium text-gray-500">{c('desde ', 'from ', '')}</span>}{money(p.tiers[0].price)} <span className="text-[13px] font-medium text-gray-500">{more.length > 0 ? c('c/u', 'each', '/件起') : c('c/u', 'each', '/件')}</span></span>
                                        <span className="line-clamp-2 text-sm leading-[19px]">{name}</span>
                                        <span className="block text-[13px] text-gray-500">{!p.in_stock ? c('Agotado', 'Out of stock', '缺货') : [c(`Desde ${minimum(p)} piezas`, `From ${minimum(p)} pieces`, `${minimum(p)} 件起`), more.length > 0 ? c(`${more.length + 1} tamaños`, `${more.length + 1} sizes`, `${more.length + 1} 种尺寸`) : ''].filter(Boolean).join(' · ')}</span>
                                    </button>
                                    {p.in_stock && (
                                        <div className="mt-auto pt-2">
                                            {more.length > 0 ? <Button size="sm" variant={onList ? 'agent' : 'subtle'} block onClick={() => onOpen(p)}>{onList ? c(`${onList} en tu lista`, `${onList} on your list`, `清单里有 ${onList} 件`) : c('Elegir tamaño', 'Choose a size', '选尺寸')}</Button>
                                                : onList ? <Stepper block product={p} pieces={onList} name={name} onChange={n => onPieces(p, n)} />
                                                    : <Button size="sm" variant="subtle" block className="md:!h-11" onClick={() => onPieces(p, minimum(p))}>{c('Agregar', 'Add', '加入')}</Button>}
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </>
            )}
            {cards.length > shown && <Button variant="secondary" className="mt-9" onClick={onMore}>{c(`Ver más (${cards.length - shown})`, `Show more (${cards.length - shown})`, `再看 ${cards.length - shown} 款`)}</Button>}
        </section>
    );
};
