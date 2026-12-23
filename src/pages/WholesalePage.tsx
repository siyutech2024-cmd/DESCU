import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Minus, Plus } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useRegion } from '@/contexts/RegionContext';
import { api } from '@/lib/api/client';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { getOptimizedImageUrl } from '@/services/imageOptimizer';
import { parseAmount } from '@/features/discovery/intent';
import { Choices, Sentence } from '@/components/ui/Sentence';
import { Sheet } from '@/components/ui/Sheet';
import { AgentLine, Button, ChoiceChip, IconButton, buttonClass } from '@/components/ui/primitives';
import { SHOPS, isShop, shopName, wholesaleCategoryName, type ShopType } from '@/features/mayoreo/shops';
import {
    WHATSAPP, buildOrder, changePieces, lineTotal, listOf, minimum, nextTier, orderFromList, orderMessage, orderTotal, readList, unitPrice, whatsappLink,
    type Order, type WholesaleProduct,
} from '@/features/mayoreo/order';
import { SITE_TEXT } from '../../api/_lib/seo/site';

const BUDGETS = [2000, 5000, 10000, 20000];
const PHONE = `+${WHATSAPP.slice(0, 2)} ${WHATSAPP.slice(2, 4)} ${WHATSAPP.slice(4, 8)} ${WHATSAPP.slice(8)}`;

const Stepper: React.FC<{ product: WholesaleProduct; pieces: number; name: string; onChange: (n: number) => void }> = ({ product, pieces, name, onChange }) => {
    const c = useCopy();
    const button = 'grid h-11 w-11 place-items-center rounded-full text-gray-900 transition-colors hover:bg-gray-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200';
    return (
        <span className="inline-flex items-center rounded-full bg-gray-100">
            <button type="button" className={button} onClick={() => onChange(changePieces(product, pieces, -1))} aria-label={c(`Menos ${name}`, `Fewer ${name}`, `减少 ${name}`)}><Minus size={18} /></button>
            <span className="min-w-[34px] text-center text-[15px] font-bold" aria-live="polite">{pieces}</span>
            <button type="button" className={button} onClick={() => onChange(changePieces(product, pieces, 1))} aria-label={c(`Más ${name}`, `More ${name}`, `增加 ${name}`)}><Plus size={18} /></button>
        </span>
    );
};

/**
 * /mayoreo: say what shop, where and how much; get an order to send by WhatsApp. No account needed.
 * The address carries the list (?lista=M-0003.40_M-0007.12), so a link opens it on any phone.
 */
export const WholesalePage: React.FC = () => {
    const c = useCopy();
    const { language, t } = useLanguage();
    const { formatCurrency } = useRegion();
    const goBack = useBackNavigation('/');
    const [params, setParams] = useSearchParams();
    const money = (n: number) => formatCurrency(n, 'MXN');

    const askedShop = params.get('tienda');
    const askedBudget = Number(params.get('monto'));
    // A list that came with the link, until the catalogue is here to read it with.
    const given = useRef(readList(params.get('lista')));
    /** The page shows a finished list, not a proposal for a budget: the sentence says so, and the shop is only who it is for. */
    const [listed, setListed] = useState(given.current.length > 0);
    const [shop, setShop] = useState<ShopType | null>(isShop(askedShop) ? askedShop : listed ? null : 'papeleria');
    const [budget, setBudget] = useState(askedBudget >= 100 && askedBudget <= 1e7 ? askedBudget : BUDGETS[1]);
    const [city, setCity] = useState('');
    const [order, setOrder] = useState<Order>({});
    const opening = useRef(listed);
    const [gone, setGone] = useState(0);
    const [mine, setMine] = useState(listed);
    const [category, setCategory] = useState('all');
    const [open, setOpen] = useState<WholesaleProduct | null>(null);
    const catalogue = useRef<HTMLElement>(null);

    const { data, isLoading, isError, refetch } = useQuery({
        queryKey: ['mayoreo'],
        queryFn: ({ signal }) => api.get<{ products: WholesaleProduct[] }>('/api/mayoreo/products', { signal }).then(d => (Array.isArray(d?.products) ? d.products : [])),
        staleTime: 60_000,
    });
    const products = useMemo(() => data ?? [], [data]);
    const seo = SITE_TEXT[language].wholesale;
    useSEO({ title: seo.title, description: seo.desc });

    // A link to one product (?producto=M-0001) opens it, once.
    const askedProduct = useRef(params.get('producto')?.toUpperCase());
    useEffect(() => {
        const found = askedProduct.current && products.find(p => p.code.toUpperCase() === askedProduct.current);
        if (!found) return;
        askedProduct.current = undefined;
        setOpen(found);
    }, [products]);

    useEffect(() => {
        if (products.length === 0 || given.current.length === 0) return;
        const { order: found, missing } = orderFromList(products, given.current);
        given.current = [];
        setGone(missing.length);
        if (Object.keys(found).length > 0) { setOrder(found); return; }
        // Nothing of it is on sale any more: a fresh proposal, and an address without the old list.
        opening.current = false;
        setListed(false);
        setMine(false);
        setParams(p => { const next = new URLSearchParams(p); next.delete('lista'); return next; }, { replace: true });
    }, [products, setParams]);

    // A new shop or budget makes a new proposal, unless the person already changed the order by hand.
    useEffect(() => { if (!mine) setOrder(buildOrder(products, shop ?? 'papeleria', budget)); }, [products, shop, budget, mine]);

    // What was chosen by hand stays in the address: reloading keeps it, copying the address shares it.
    const list = mine ? listOf(products, order) : '';
    useEffect(() => {
        if (products.length === 0 || (list === '' && !params.has('lista'))) return;
        if (opening.current) { opening.current = false; return; }
        setParams(p => { const next = new URLSearchParams(p); if (list) { if (shop) next.set('tienda', shop); next.set('lista', list); } else next.delete('lista'); return next; }, { replace: true });
        // Only the list and the shop decide; `params` changes because of this very call.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [list, shop, products.length]);
    const propose = () => { setMine(false); setListed(false); setGone(0); setShop(s => s ?? 'papeleria'); };
    const setPieces = (p: WholesaleProduct, n: number) => { setMine(true); setOrder(o => { const next = { ...o }; if (n > 0) next[p.id] = n; else delete next[p.id]; return next; }); };

    const nameOf = (p: WholesaleProduct) => (language === 'zh' && p.title_zh) || p.title_es;
    const lines = products.filter(p => order[p.id]);
    const total = orderTotal(products, order);
    const others = products.filter(p => !order[p.id] && (category === 'all' || p.category === category));
    const categories = [...new Set(products.map(p => p.category))];
    const shopEs = shop ? shopName(shop, 'es') : 'tienda';
    const empty = !isLoading && !isError && products.length === 0;
    const message = lines.length > 0
        ? orderMessage({ products, order, shop: shopEs, shopId: shop ?? undefined, city, money })
        : `Hola, DESCU Mayoreo. Quiero surtir mi ${shopEs}${city ? ` en ${city}` : ''} con ${money(budget)}. ¿Qué me recomiendan?`;

    const words = {
        shop: {
            text: shop ? c(`mi ${shopName(shop, 'es')}`, `my ${shopName(shop, 'en')}`, `我的${shopName(shop, 'zh')}`) : c('¿qué tienda?', 'which shop?', '什么店'),
            label: c('Tu tienda', 'Your shop', '你的店'),
            panel: (close: () => void) => <Choices<ShopType> options={SHOPS.map(id => ({ value: id, label: shopName(id, language) }))} value={shop ?? undefined} onPick={v => { if (!listed) propose(); setShop(v); close(); }} />,
        },
        city: {
            text: city || c('¿qué ciudad?', 'which city?', '哪个城市'),
            label: c('Ciudad', 'City', '城市'),
            panel: (close: () => void) => <Choices<string> options={[]} value={undefined} onPick={() => undefined} custom={{ placeholder: c('Ciudad o municipio', 'City or town', '城市'), submitLabel: c('Usar', 'Use', '确定'), initial: city, maxLength: 60, onSubmit: v => { setCity(v); close(); } }} />,
        },
        budget: {
            text: money(budget),
            label: c('Presupuesto', 'Budget', '预算'),
            panel: (close: () => void) => (
                <Choices<number>
                    options={BUDGETS.map(n => ({ value: n, label: money(n) }))}
                    value={budget}
                    onPick={n => { propose(); setBudget(n); close(); }}
                    custom={{ placeholder: c('Otra cantidad', 'Another amount', '其他金额'), submitLabel: c('Usar', 'Use', '确定'), inputMode: 'numeric', maxLength: 9, onSubmit: s => { const n = parseAmount(s.replace(/[^\d.,]/g, '')); if (n >= 100 && n <= 1e7) { propose(); setBudget(n); close(); } } }}
                />
            ),
        },
    };

    const picture = (p: WholesaleProduct, className: string) => p.images[0]
        ? <img src={getOptimizedImageUrl(p.images[0], 'thumbnail')} alt="" loading="lazy" className={`${className} bg-gray-100 object-cover`} />
        : <span className={`${className} bg-gray-100`} aria-hidden="true" />;
    const steps = [
        c('Mandas tu lista por WhatsApp.', 'Send your list on WhatsApp.', '用 WhatsApp 把清单发过来。'),
        c('Te confirmamos existencia, envío y total.', 'We confirm stock, shipping and total.', '我们确认库存、运费和总价。'),
        c('Acordamos el pago ahí mismo y te lo mandamos por paquetería.', 'We agree on payment there and ship it to you.', '在聊天里商定付款，然后快递发货。'),
    ];

    return (
        <main className="mx-auto w-full min-w-0 max-w-4xl px-4 pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))] pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <Sentence
                words={words}
                className="max-w-3xl"
                render={w => listed && !empty ? (language === 'zh' ? <>给{w('shop')}的进货清单，送到{w('city')}。</> : language === 'en' ? <>A list for {w('shop')} in {w('city')}{city && '.'}</> : <>Lista para {w('shop')} en {w('city')}{city && '.'}</>) : (language === 'zh' ? <>给{w('shop')}进货，送到{w('city')}，预算 {w('budget')}。</> : language === 'en' ? <>Stock {w('shop')} in {w('city')} with {w('budget')}.</> : <>Surte {w('shop')} en {w('city')} con {w('budget')}.</>)}
            />

            {isLoading ? (
                <div className="mt-7 animate-pulse space-y-4" role="status" aria-label={t('common.loading')}>{[0, 1, 2].map(i => <div key={i} className="flex gap-3.5"><div className="h-[76px] w-[76px] rounded-2xl bg-gray-100" /><div className="flex-1 space-y-2 pt-2"><div className="h-4 w-3/4 rounded-full bg-gray-100" /><div className="h-4 w-1/3 rounded-full bg-gray-100" /></div></div>)}</div>
            ) : isError ? (
                <div className="mt-6 rounded-3xl bg-gray-100 p-5">
                    <p className="text-[15px] leading-[22px]">{c('No pude cargar el catálogo. Puedes pedir directo por WhatsApp.', "I couldn't load the catalogue. You can order directly on WhatsApp.", '商品目录没加载出来，可以直接用 WhatsApp 下单。')}</p>
                    <Button size="sm" variant="secondary" className="mt-3" onClick={() => refetch()}>{c('Reintentar', 'Retry', '重试')}</Button>
                </div>
            ) : empty ? (
                <section className="mt-6 rounded-[28px] bg-blush p-5 md:p-7">
                    <AgentLine>{c('Estamos subiendo el catálogo', 'The catalogue is on its way', '商品目录正在上架')}</AgentLine>
                    <p className="mt-2 max-w-xl text-[17px] leading-[26px]">{c('Dinos qué vendes y cuánto quieres gastar. Te mandamos opciones y precios de mayoreo por WhatsApp.', 'Tell us what you sell and how much you want to spend. We send you options and wholesale prices on WhatsApp.', '告诉我们你卖什么、想花多少，我们用 WhatsApp 发给你货品和批发价。')}</p>
                </section>
            ) : (
                <>
                    <section className="mt-7">
                        <AgentLine>
                            {lines.length === 0
                                ? c('Con ese presupuesto no llego al mínimo de ningún producto. Súbelo o elige tú.', "That budget doesn't reach any product's minimum. Raise it or choose yourself.", '这个预算达不到任何商品的起订量，可以加一点，或者自己选。')
                                : mine
                                    ? c(`Tu pedido: ${lines.length} ${lines.length === 1 ? 'producto' : 'productos'}`, `Your order: ${lines.length} ${lines.length === 1 ? 'product' : 'products'}`, `你的订单：${lines.length} 种商品`)
                                    : c(`Repartí tu presupuesto entre ${lines.length} productos. Cambia lo que quieras`, `I split your budget between ${lines.length} products. Change whatever you like`, `我把预算分给了 ${lines.length} 种商品，随便改`)}
                        </AgentLine>
                        {gone > 0 && <p className="mt-2 text-[15px] leading-[22px] text-gray-500">{c(gone === 1 ? 'Un producto de esta lista ya no está disponible.' : `${gone} productos de esta lista ya no están disponibles.`, gone === 1 ? 'One product on this list is no longer available.' : `${gone} products on this list are no longer available.`, `这份清单里有 ${gone} 种商品已经没有了。`)}</p>}
                        <ul className="mt-3 border-b border-gray-200">
                            {lines.map(p => {
                                const pieces = order[p.id];
                                const next = nextTier(p, pieces);
                                return (
                                    <li key={p.id} className="flex gap-3.5 border-t border-gray-200 py-4">
                                        <button type="button" onClick={() => setOpen(p)} aria-label={nameOf(p)} className="h-[76px] flex-shrink-0 rounded-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">{picture(p, 'block h-[76px] w-[76px] rounded-2xl')}</button>
                                        <div className="min-w-0 flex-1">
                                            <p className="line-clamp-2 text-[15px] font-semibold leading-5">{nameOf(p)}</p>
                                            <p className="mt-0.5 text-[13px] text-gray-500">{money(unitPrice(p, pieces))} {c('c/u', 'each', '/件')} · {c('mín.', 'min.', '起订')} {minimum(p)}</p>
                                            {next && <p className="mt-0.5 text-[13px] font-semibold text-brand-700">{c(`${next.missing} más y sale a ${money(next.price)}`, `${next.missing} more and it is ${money(next.price)}`, `再加 ${next.missing} 件，单价 ${money(next.price)}`)}</p>}
                                            <div className="mt-2 flex items-center justify-between gap-2">
                                                <Stepper product={p} pieces={pieces} name={nameOf(p)} onChange={n => setPieces(p, n)} />
                                                <span className="text-base font-bold">{money(lineTotal(p, pieces))}</span>
                                            </div>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                        {mine && <button type="button" className="mt-1 min-h-11 text-sm font-bold text-brand-700" onClick={propose}>{c('Volver a armarlo por mí', 'Build it for me again', '重新帮我配货')}</button>}
                    </section>
                    {(others.length > 0 || category !== 'all') && (
                        <section ref={catalogue} className="mt-9">
                            <h2 className="text-base font-bold">{c('Agrega más', 'Add more', '再加点别的')}</h2>
                            {categories.length > 1 && <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">{['all', ...categories].map(id => <ChoiceChip key={id} selected={category === id} onClick={() => setCategory(id)} className="flex-shrink-0">{id === 'all' ? c('Todo', 'All', '全部') : wholesaleCategoryName(id, language)}</ChoiceChip>)}</div>}
                            <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4 md:gap-x-5">
                                {others.map(p => (
                                    <li key={p.id} className="min-w-0">
                                        <button type="button" onClick={() => setOpen(p)} className="block w-full rounded-[20px] text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                            {picture(p, `block aspect-square w-full rounded-[20px] ${p.in_stock ? '' : 'opacity-50 grayscale'}`)}
                                            <span className="mt-2 block text-base font-bold">{money(p.tiers[0].price)} <span className="text-[13px] font-medium text-gray-500">{c('c/u', 'each', '/件')}</span></span>
                                            <span className="line-clamp-2 text-sm leading-[19px]">{nameOf(p)}</span>
                                            <span className="block text-[13px] text-gray-500">{p.in_stock ? c(`Desde ${minimum(p)} piezas`, `From ${minimum(p)} pieces`, `${minimum(p)} 件起`) : c('Agotado', 'Out of stock', '缺货')}</span>
                                        </button>
                                        {p.in_stock && <Button size="sm" variant="subtle" block className="mt-2" onClick={() => setPieces(p, minimum(p))}>{c('Agregar', 'Add', '加入')}</Button>}
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                </>
            )}

            <section className="mt-10 border-t border-gray-200 pt-6">
                <h2 className="text-base font-bold">{c('Cómo funciona', 'How it works', '怎么进货')}</h2>
                <ol className="mt-3 space-y-2.5">
                    {steps.map((s, i) => <li key={s} className="flex gap-3 text-[15px] leading-[22px]"><span className="w-5 flex-shrink-0 font-bold text-brand-700">{i + 1}</span>{s}</li>)}
                </ol>
            </section>

            <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-gray-200 bg-white">
                <div className="mx-auto flex max-w-4xl items-center gap-4 px-4 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] pt-3 md:px-6">
                    <div className="hidden min-w-0 flex-1 md:block">
                        <p className="text-[13px] text-gray-500">{c('WhatsApp de ventas', 'Sales WhatsApp', '销售 WhatsApp')}</p>
                        <p className="text-[15px] font-semibold">{PHONE}</p>
                    </div>
                    {lines.length > 0 && <div className="flex-shrink-0"><p className="text-[13px] text-gray-500">{c('Total', 'Total', '合计')}</p><p className="text-xl font-bold leading-6">{money(total)}</p></div>}
                    <a href={whatsappLink(message)} target="_blank" rel="noopener noreferrer" className={buttonClass('whatsapp', 'lg', 'min-w-0 flex-1 md:flex-none')}>
                        <span className="truncate">{lines.length > 0 ? c('Pedir por WhatsApp', 'Order on WhatsApp', '用 WhatsApp 下单') : c('Escríbenos por WhatsApp', 'Write to us on WhatsApp', '用 WhatsApp 联系')}</span>
                    </a>
                </div>
            </div>

            <Sheet open={!!open} onClose={() => setOpen(null)} variant="bottom" size="md" title={open ? nameOf(open) : ''} closeLabel={t('modal.close')}
                footer={open && open.in_stock ? (
                    order[open.id]
                        ? <div className="flex items-center justify-between gap-3"><Stepper product={open} pieces={order[open.id]} name={nameOf(open)} onChange={n => setPieces(open, n)} /><span className="text-lg font-bold">{money(lineTotal(open, order[open.id]))}</span></div>
                        : <Button block size="lg" onClick={() => { setPieces(open, minimum(open)); setOpen(null); }}>{c(`Agregar ${minimum(open)} piezas`, `Add ${minimum(open)} pieces`, `加入 ${minimum(open)} 件`)}</Button>
                ) : undefined}
            >
                {open && (
                    <div className="pb-5">
                        {open.images.length > 0 && <div className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-2 overflow-x-auto px-5">{open.images.map(src => <img key={src} src={getOptimizedImageUrl(src, 'medium')} alt="" className="h-64 w-full flex-shrink-0 snap-center rounded-3xl bg-gray-100 object-contain" />)}</div>}
                        {open.description_es && <p className="mt-4 whitespace-pre-wrap text-[15px] leading-[23px]">{open.description_es}</p>}
                        <table className="mt-4 w-full text-[15px]">
                            <thead><tr className="text-left text-[13px] text-gray-500"><th className="pb-1.5 font-medium">{c('Piezas', 'Pieces', '数量')}</th><th className="pb-1.5 text-right font-medium">{c('Precio c/u', 'Price each', '单价')}</th></tr></thead>
                            <tbody>{open.tiers.map((tier, i) => <tr key={tier.min} className="border-t border-gray-200"><td className="py-2.5">{open.tiers[i + 1] ? `${tier.min} – ${open.tiers[i + 1].min - 1}` : c(`${tier.min} o más`, `${tier.min} or more`, `${tier.min} 件以上`)}</td><td className="py-2.5 text-right font-bold">{money(tier.price)}</td></tr>)}</tbody>
                        </table>
                        <p className="mt-3 text-[13px] text-gray-500">{[open.code, open.box_units ? c(`Caja de ${open.box_units}`, `Box of ${open.box_units}`, `每箱 ${open.box_units} 件`) : '', open.box_weight_kg ? `${open.box_weight_kg} kg` : '', open.in_stock ? '' : c('Agotado', 'Out of stock', '缺货')].filter(Boolean).join(' · ')}</p>
                    </div>
                )}
            </Sheet>
        </main>
    );
};
