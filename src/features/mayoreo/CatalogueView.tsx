import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LayoutGrid, Search, SlidersHorizontal, X } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { Dictate } from '@/components/Dictate';
import { pressed, tell, type Found } from '@/lib/events';
import { useSeen } from '@/lib/useSeen';
import { AgentLine, Button, ChoiceChip, buttonClass, inputClass } from '@/components/ui/primitives';
import { ALL_CATEGORIES, groupById } from '../../../api/_lib/domain/wholesaleGroups';
import { KINDS, SIZES } from '../../../api/_lib/domain/wholesaleKinds';
import { WANTED_MOST, typePath, typesIn, type GoodsType } from '../../../api/_lib/domain/wholesaleTypes';
import { designName, inSizes, nameOf, sizeLabel } from './catalogue';
import { minimum, unitOf, whatsappLink, wholesaleCategoryPath, type WholesaleProduct } from './order';
import { usePer } from './ProductFacts';
import { ProductPicture, SmallPicture } from './ProductPicture';
import { Stepper } from './Stepper';
import type { Choice, Looking, useShelf } from './useShelf';
import type { WholesaleList } from './useWholesaleList';

/** Screens that load by themselves while scrolling; then a button, so the end of the page can be reached. */
const BY_ITSELF = 4;

const Tile: React.FC<{ to: string; name: string; picture: string | null; onClick?: () => void }> = ({ to, name, picture, onClick }) => (
    <Link to={to} onClick={onClick} className="w-[78px] flex-shrink-0 rounded-2xl text-center focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
        <TilePicture picture={picture} selected={false} />
        <span className="mt-1.5 line-clamp-2 block text-[13px] font-medium leading-[17px] text-gray-700">{name}</span>
    </Link>
);
const TilePicture: React.FC<{ picture: string | null; selected: boolean }> = ({ picture, selected }) => (
    <span className={`relative grid h-[78px] w-[78px] place-items-center overflow-hidden rounded-2xl bg-gray-100 text-gray-700 after:absolute after:inset-0 after:rounded-2xl ${selected ? 'after:ring-[2.5px] after:ring-inset after:ring-gray-900' : ''}`}>
        {picture ? <SmallPicture src={picture} className="h-full w-full object-cover mix-blend-multiply" /> : <LayoutGrid size={24} />}
    </span>
);

/** One design: its picture, from what price and how to put it on the list. */
const Card: React.FC<{ from: Found; sizes: WholesaleProduct[]; list: WholesaleList; money: (n: number) => string; onOpen: (p: WholesaleProduct) => void; onPieces: (p: WholesaleProduct, n: number) => void }> = ({ from, sizes, list, money, onOpen: open, onPieces: put }) => {
    const c = useCopy();
    const { language } = useLanguage();
    const [p, ...more] = sizes, several = more.length > 0, per = usePer(), unit = unitOf(p, language);
    const seen = useSeen<HTMLLIElement>('mayoreo', p.code, from);
    const onOpen = (x: WholesaleProduct) => { pressed('mayoreo', x.code, from); open(x); };
    /** Straight from the card onto the list counts as chosen here as well. */
    const onPieces = (x: WholesaleProduct, n: number) => { if (!list.order[x.id]) pressed('mayoreo', x.code, from); put(x, n); };
    const onList = sizes.reduce((n, s) => n + (list.order[s.id] ?? 0), 0);
    // The design; its measures stand below, or how many sizes there are.
    const name = designName(p, language, sizes), size = sizeLabel(p), whole = name === nameOf(p, language) || !size;
    return (
        <li ref={seen} data-card className="flex min-w-0 flex-col">
            <button type="button" onClick={() => onOpen(p)} className="block w-full rounded-[20px] text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                <ProductPicture product={p} className={`block aspect-square w-full rounded-[20px] ${p.in_stock ? '' : 'opacity-50 grayscale'}`} />
                <span className="mt-2 block text-base font-bold">{several && <span className="text-[13px] font-medium text-gray-500">{c('desde ', 'from ', '')}</span>}{money(p.tiers[0].price)} <span className="text-[13px] font-medium text-gray-500">{per(p)}{several && language === 'zh' ? '起' : ''}</span></span>
                <span className="line-clamp-2 text-sm leading-[19px]">{name}</span>
                <span className="block text-[13px] text-gray-500">{!p.in_stock ? c('Agotado', 'Out of stock', '缺货') : [c(`Desde ${minimum(p)} ${unit.many(minimum(p))}`, `From ${minimum(p)} ${unit.many(minimum(p))}`, `${minimum(p)} ${unit.many(minimum(p))}起`), several ? (inSizes(sizes) ? c(`${sizes.length} tamaños`, `${sizes.length} sizes`, `${sizes.length} 种尺寸`) : c(`${sizes.length} opciones`, `${sizes.length} options`, `${sizes.length} 种可选`)) : whole ? '' : size].filter(Boolean).join(' · ')}</span>
            </button>
            {p.in_stock && (
                <div className="mt-auto pt-2">
                    {several ? <Button size="sm" variant={onList ? 'agent' : 'subtle'} block className="md:!h-11" onClick={() => onOpen(p)}>{onList ? c(`${onList} en tu lista`, `${onList} on your list`, `清单里有 ${onList} ${unit.many(onList)}`) : inSizes(sizes) ? c('Elegir tamaño', 'Choose a size', '选尺寸') : c('Elegir', 'Choose', '选款')}</Button>
                        : onList ? <Stepper block product={p} pieces={onList} name={name} onChange={n => onPieces(p, n)} />
                            : <Button size="sm" variant="subtle" block className="md:!h-11" onClick={() => onPieces(p, minimum(p))}>{c('Agregar', 'Add', '加入')}</Button>}
                </div>
            )}
        </li>
    );
};

/** Everything Mayoreo sells: categories first, then groups, motifs and sizes; one card per design, one screen after the other. */
export const CatalogueView: React.FC<{
    list: WholesaleList; shelf: ReturnType<typeof useShelf>; by: Looking; money: (n: number) => string;
    /** The page of one thing: its search was not typed by anybody. */ type?: GoodsType;
    onLook: (change: Partial<Looking>) => void; /** Before leaving for another part of the catalogue. */ onLeave: () => void;
    onOpen: (p: WholesaleProduct) => void; onPieces: (p: WholesaleProduct, n: number) => void;
    /** What stands below, once no more loads by itself. */ children?: React.ReactNode;
}> = ({ list, shelf, by, money, type, onLook, onLeave, onOpen, onPieces, children }) => {
    const c = useCopy();
    const { language } = useLanguage();
    const { first, cards } = shelf;

    const typed = !!by.q && by.q !== type?.ask;
    // What was searched, once somebody stays with it: "moch" on the way to "mochila" is no search.
    const said = typed ? first?.said || by.q.toLowerCase() : undefined;
    const { ms, isOld } = shelf, told = useRef('');
    useEffect(() => {
        if (!typed || !first || isOld) return;
        const key = `${by.q}|${by.slug}`;
        if (told.current === key) return;
        const wait = setTimeout(() => {
            told.current = key;
            tell('search', { side: 'mayoreo', q: said, grp: by.slug || undefined, n: first.designs, extra: { typed: by.q.slice(0, 80), exact: first.exact ?? first.designs, near: first.near, ms, ...(first.right ? { right: first.right } : {}) } });
        }, 1200);
        return () => clearTimeout(wait);
    }, [by.q, by.slug, typed, first, isOld, said, ms]);
    const look = (change: Partial<Looking>) => {
        const [name, value] = Object.entries(change)[0] ?? [];
        if (name && name !== 'q') tell('filter', { side: 'mayoreo', q: said, grp: by.slug || undefined, extra: { filter: name, to: String(value) } });
        onLook(change);
    };

    // Typing asks the server only once it pauses.
    const [text, setText] = useState(by.q);
    const asked = useRef(by.q);
    useEffect(() => { if (by.q !== asked.current) { asked.current = by.q; setText(by.q); } }, [by.q]);
    useEffect(() => {
        const q = text.trim();
        if (q === asked.current) return;
        const wait = setTimeout(() => { asked.current = q; onLook({ q }); }, 300);
        return () => clearTimeout(wait);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [text]);

    // Of many groups the one that is open is in sight.
    const siblings = useRef<HTMLElement>(null);
    useLayoutEffect(() => {
        const strip = siblings.current, open = strip?.querySelector<HTMLElement>('[aria-current]');
        if (strip && open) strip.scrollLeft = open.offsetLeft - (strip.clientWidth - open.offsetWidth) / 2;
    }, [first?.group]);

    // The next screen is fetched before its end is seen.
    const end = useRef<HTMLDivElement>(null);
    const [pressed, setPressed] = useState(1);
    const screens = Math.ceil(cards.length / 24), auto = shelf.hasMore && screens < pressed * BY_ITSELF;
    const { more } = shelf;
    const next = useRef(more);
    next.current = more;
    useEffect(() => {
        if (!auto || !end.current) return;
        const seen = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) next.current(); }, { rootMargin: '900px' });
        seen.observe(end.current);
        return () => seen.disconnect();
    }, [auto, screens]);

    const strip = 'no-scrollbar -mx-4 flex items-start gap-2.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:gap-x-[7px] md:px-0';
    const name = (id: string) => (groupById(id) ?? ALL_CATEGORIES.find(x => x.id === id))?.name[language] ?? id;
    const go = (slug: string) => `${slug ? wholesaleCategoryPath(slug) : '/mayoreo'}${typed ? `?q=${encodeURIComponent(by.q)}` : ''}`;
    const inside = !!by.slug, categories = first?.categories ?? [], groups = first?.groups ?? [], kinds = first?.kinds ?? [], sizes = first?.sizes ?? [];
    const narrowed = !!(by.kind || by.size || by.depot || typed);
    /** On a phone motifs and sizes wait behind one button: whoever comes from a search engine sees goods on the first screen, not ways to filter them. */
    const choices = kinds.length > 0 || sizes.length > 1, chosen = [KINDS.find(x => x.id === by.kind), SIZES.find(x => x.id === by.size)].flatMap(x => (x ? [x.name[language]] : []));
    const [unfolded, setUnfolded] = useState(!!(by.kind || by.size)), folded = unfolded ? '' : 'max-md:hidden';
    const filter = (
        <ChoiceChip selected={chosen.length > 0} aria-pressed={undefined} aria-expanded={unfolded} onClick={() => setUnfolded(x => !x)} className="flex items-center gap-1.5 whitespace-nowrap">
            <SlidersHorizontal size={16} aria-hidden="true" />{chosen.join(', ') || c('Filtrar', 'Filter', '筛选')}
        </ChoiceChip>
    );
    /** What is asked for by its name here: on the page of one of them the others of its group, on the front page what is wanted most. */
    const things = typed ? [] : type ? typesIn(type.home) : inside ? [...typesIn(by.slug)].sort((a, b) => Number(b.wanted) - Number(a.wanted)).slice(0, 20) : WANTED_MOST;
    const label = inside ? c(`Busca en ${name(by.slug)}`, `Search ${name(by.slug)}`, `在${name(by.slug)}里搜索`) : c('Busca en el catálogo', 'Search the catalogue', '在目录里搜索');
    const heading = (words: string) => <h2 className="mb-3.5 mt-8 text-base font-bold md:text-xl">{words}</h2>;
    const count = (n: number) => n.toLocaleString(language === 'en' ? 'en-US' : 'es-MX');
    const models = (n: number) => c(`${count(n)} ${n === 1 ? 'modelo' : 'modelos'}`, `${count(n)} ${n === 1 ? 'style' : 'styles'}`, `${count(n)} 款`);
    const order = by.cheap ? c('los más baratos primero', 'cheapest first', '便宜的在前') : typed ? c('los más parecidos primero', 'best match first', '最符合的在前') : c('lo recomendado primero', 'recommended first', '推荐的在前');

    return (
        <section className="mt-4">
            <div className="relative">
                <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" />
                <input type="search" enterKeyHint="search" maxLength={60} value={text} onChange={e => setText(e.target.value)} placeholder={label} aria-label={label} className={`${inputClass} !rounded-full !pl-11 [&::-webkit-search-cancel-button]:hidden ${text ? '!pr-24' : '!pr-14'}`} />
                <span className="absolute right-1 top-1/2 flex -translate-y-1/2">
                    {text && <button type="button" onClick={() => { setText(''); asked.current = ''; look({ q: '' }); }} aria-label={c('Borrar', 'Clear', '清除')} className="grid h-11 w-11 place-items-center rounded-full text-gray-500 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><X size={18} /></button>}
                    <Dictate onText={heard => { const q = heard.replace(/[.。!?¿¡]+$/, '').slice(0, 60); setText(q); asked.current = q; look({ q }); }} />
                </span>
            </div>

            {/* The way in: all categories with a picture. While searching: how much each of them has of it. */}
            {!inside && !type && categories.length > 1 && (typed ? (
                <nav aria-label={c('Categorías', 'Categories', '分类')} className={`${strip} mt-4`}>
                    {categories.map(x => <Link key={x.id} to={go(x.id)} onClick={onLeave} className={buttonClass('secondary', 'sm', 'flex-shrink-0 !font-semibold')}>{name(x.id)}<span className="font-normal text-gray-500">{count(x.designs)}</span></Link>)}
                </nav>
            ) : (
                <nav aria-label={c('Categorías', 'Categories', '分类')} className="mt-5">
                    <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                        {categories.map(x => (
                            <li key={x.id} className="min-w-0">
                                <Link to={go(x.id)} onClick={onLeave} className="group block rounded-[22px] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                    <span className="grid aspect-square place-items-center overflow-hidden rounded-[22px] bg-gray-100 text-gray-400">
                                        {x.picture ? <SmallPicture eager src={x.picture} className="h-full w-full object-cover mix-blend-multiply transition-transform duration-300 group-hover:scale-[1.03]" /> : <LayoutGrid size={28} />}
                                    </span>
                                    <span className="mt-2 block text-sm font-bold leading-[18px]">{name(x.id)}</span>
                                    <span className="block text-[13px] leading-[18px] text-gray-500">{models(x.designs)}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </nav>
            ))}

            {/* A category shows its groups; inside a group they only take one line, to go to the next one. */}
            {inside && !type && groups.length > 1 && first?.category && (
                <nav ref={siblings} aria-label={c('Tipos', 'Kinds', '小类')} className={`${strip} mt-4`}>
                    {first.group ? [first.category, ...groups.map(g => g.id)].map(id => (
                        <Link key={id} to={go(id)} onClick={onLeave} aria-current={first.group === id ? 'true' : undefined} className={buttonClass(first.group === id ? 'primary' : 'secondary', 'sm', 'flex-shrink-0 !font-semibold')}>{id === first.category ? c('Todo', 'Everything', '全部') : name(id)}</Link>
                    )) : groups.map(g => <Tile key={g.id} to={go(g.id)} name={name(g.id)} picture={g.picture} onClick={onLeave} />)}
                </nav>
            )}
            {things.length > 1 && !!first ? (
                <nav aria-label={inside || type ? c('Por producto', 'By product', '按商品') : c('Lo más buscado', 'Asked for most', '大家常找')}>
                    {!inside && !type && heading(c('Lo más buscado', 'Asked for most', '大家常找'))}
                    <ul className={`${strip} ${inside || type ? 'mt-4' : ''}`}>
                        {choices && <li className="flex-shrink-0 md:hidden">{filter}</li>}
                        {things.map(x => <li key={x.slug} className="flex-shrink-0"><Link to={typePath(x)} onClick={onLeave} aria-current={x === type ? 'page' : undefined} className={`flex h-11 items-center rounded-full border-[1.5px] px-4 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${x === type ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 hover:border-gray-900'}`}>{x.name[language]}</Link></li>)}
                    </ul>
                </nav>
            ) : choices && <div className={`${strip} mt-4 md:hidden`}>{filter}</div>}
            {kinds.length > 0 && <Motifs kinds={kinds} value={by.kind} onPick={kind => look({ kind })} strip={`${strip} ${folded}`} />}
            {sizes.length > 1 && (
                <div role="group" aria-label={c('Tamaño', 'Size', '尺寸')} className={`${strip} mt-4 ${folded}`}>
                    <ChoiceChip selected={!by.size} onClick={() => look({ size: '' })} className="flex-shrink-0">{c('Todos los tamaños', 'Any size', '全部尺寸')}</ChoiceChip>
                    {sizes.map(x => <ChoiceChip key={x.id} selected={by.size === x.id} onClick={() => look({ size: by.size === x.id ? '' : x.id })} className="flex-shrink-0">{SIZES.find(s => s.id === x.id)!.name[language]}</ChoiceChip>)}
                </div>
            )}
            {by.depot && <ChoiceChip selected className="mt-4" onClick={() => look({ depot: '' })}>{by.depot === '-' ? c('Solo otra bodega', 'Only another warehouse', '只看其他仓库') : c(`Solo bodega ${by.depot}`, `Only warehouse ${by.depot}`, `只看 ${by.depot} 号仓`)} ×</ChoiceChip>}

            {!first ? <Waiting /> : cards.length === 0 ? (
                <div className="mt-8 rounded-3xl bg-gray-100 p-5">
                    <p className="text-[17px] font-semibold leading-[25px]">{c('No tengo nada así.', 'I have nothing like that.', '没有找到这样的。')}</p>
                    <p className="mt-1 text-[15px] leading-[22px] text-gray-700">{c('Escríbenos y te decimos si lo conseguimos.', 'Write to us and we tell you if we can get it.', '发消息告诉我们，看能不能帮你找到。')}</p>
                    <div className="mt-4 flex flex-wrap gap-2.5">
                        <a href={whatsappLink(`Hola, DESCU Mayoreo. Busco: ${by.q || (by.slug && name(by.slug)) || 'un producto'}. ¿Lo manejan?`)} target="_blank" rel="noopener noreferrer" className={buttonClass('whatsapp', 'sm')}>{c('Preguntar por WhatsApp', 'Ask on WhatsApp', '用 WhatsApp 问')}</a>
                        {narrowed && <Button size="sm" variant="secondary" onClick={() => { setText(''); asked.current = ''; look({ kind: '', size: '', depot: '', q: '' }); }}>{c('Quitar filtros', 'Remove filters', '清除筛选')}</Button>}
                    </div>
                </div>
            ) : (
                <>
                    {typed && first.right && !first.near && <AgentLine className="mt-6">{c(`Busqué “${first.right}”`, `Searched for “${first.right}”`, `按“${first.right}”搜索`)}</AgentLine>}
                    {first.near && <AgentLine className="mt-6">{c(`No encontré exactamente “${by.q}”. Esto se parece`, `I didn't find exactly “${by.q}”. These come close`, `没有完全符合“${by.q}”的，这些比较接近`)}</AgentLine>}
                    {!inside && !type && !narrowed && categories.length > 1 ? heading(c('Un poco de todo', 'A bit of everything', '各类精选')) : (
                        <div className="mb-2.5 mt-3 flex min-h-11 items-center justify-between gap-3 text-[15px]">
                            <span className="text-gray-600">{by.q && first.exact !== undefined && first.exact > 0 && first.exact < first.designs ? c(`${models(first.exact)} y ${count(first.designs - first.exact)} parecidos`, `${models(first.exact)} and ${count(first.designs - first.exact)} like it`, `${models(first.exact)}，另有 ${count(first.designs - first.exact)} 款相近`) : models(first.designs)}</span>
                            {first.designs > 1 && <button type="button" onClick={() => look({ cheap: !by.cheap })} aria-label={c('Cambiar el orden', 'Change the order', '更改排序')} className="group min-h-11 rounded-lg text-right font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><span className="word">{order}</span></button>}
                        </div>
                    )}
                    <ul className={`grid grid-cols-2 gap-x-3 gap-y-7 transition-opacity sm:grid-cols-3 md:grid-cols-4 md:gap-x-5 lg:grid-cols-5 ${shelf.isOld ? 'opacity-50' : ''}`}>
                        {cards.map((sizesOf, i) => <Card key={sizesOf[0].id} from={{ surface: typed ? 'search' : by.slug || type ? 'category' : 'shelf', q: said, grp: by.slug || type?.home || undefined, pos: i + 1 }} sizes={sizesOf} list={list} money={money} onOpen={onOpen} onPieces={onPieces} />)}
                    </ul>
                    <div ref={end} aria-hidden="true" />
                    {shelf.hasMore && (
                        <Button variant="secondary" className="mt-9" loading={shelf.isLoadingMore} onClick={() => { setPressed(n => n + 1); more(); }}>
                            {c(`Ver más (${count(first.designs - cards.length)})`, `Show more (${count(first.designs - cards.length)})`, `再看 ${count(first.designs - cards.length)} 款`)}
                        </Button>
                    )}
                    {!auto && children}
                </>
            )}
        </section>
    );
};

const Motifs: React.FC<{ kinds: Choice[]; value: string; onPick: (id: string) => void; strip: string }> = ({ kinds, value, onPick, strip }) => {
    const c = useCopy();
    const { language } = useLanguage();
    const button = (id: string, name: string, picture: string | null) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onPick(value === id ? '' : id)} className="w-[78px] flex-shrink-0 rounded-2xl text-center focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
            <TilePicture picture={picture} selected={value === id} />
            <span className={`mt-1.5 line-clamp-2 block text-[13px] leading-[17px] ${value === id ? 'font-bold' : 'font-medium text-gray-700'}`}>{name}</span>
        </button>
    );
    return (
        <div role="group" aria-label={c('Motivo', 'Motif', '图案')} className={`${strip} mt-4`}>
            {button('', c('Todo', 'Everything', '全部'), null)}
            {kinds.map(k => button(k.id, KINDS.find(x => x.id === k.id)!.name[language], k.picture))}
        </div>
    );
};

const Waiting: React.FC = () => (
    <div className="mt-8 grid animate-pulse grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 md:grid-cols-4 md:gap-x-5 lg:grid-cols-5" aria-hidden="true">
        {Array.from({ length: 10 }, (_, i) => <div key={i} className={i > 3 ? 'hidden md:block' : ''}><div className="aspect-square rounded-[20px] bg-gray-100" /><div className="mt-2.5 h-4 w-1/2 rounded-full bg-gray-100" /><div className="mt-2 h-3.5 w-4/5 rounded-full bg-gray-100" /></div>)}
    </div>
);
