import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useRegion } from '@/contexts/RegionContext';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { notify } from '@/lib/toast';
import { parseAmount } from '@/features/discovery/intent';
import { Choices, Sentence } from '@/components/ui/Sentence';
import { AgentLine, Button, IconButton, Segmented, buttonClass } from '@/components/ui/primitives';
import { ShareSheet } from '@/features/products/components/ShareSheet';
import { SHOPS, shopName, type ShopType } from '@/features/mayoreo/shops';
import { MAX_LIST, WHATSAPP, listPath, orderMessage, whatsappLink, wholesalePath, type WholesaleProduct } from '@/features/mayoreo/order';
import { EVERYTHING, designs, nameOf, type Narrowing } from '@/features/mayoreo/catalogue';
import { CatalogueView, PAGE } from '@/features/mayoreo/CatalogueView';
import { ListView } from '@/features/mayoreo/ListView';
import { ProductSheet } from '@/features/mayoreo/ProductSheet';
import { lastSent, numberFor, recordAgain, sendOrder } from '@/features/mayoreo/sentOrder';
import { useWholesaleCatalogue } from '@/features/mayoreo/useWholesaleCatalogue';
import { BUDGETS, useWholesaleList } from '@/features/mayoreo/useWholesaleList';
import { SITE_TEXT } from '../../api/_lib/seo/site';

const PHONE = `+${WHATSAPP.slice(0, 2)} ${WHATSAPP.slice(2, 4)} ${WHATSAPP.slice(4, 8)} ${WHATSAPP.slice(8)}`;
type View = 'list' | 'catalogue';

/**
 * /mayoreo: say what shop, where and how much; get an order to send by WhatsApp. No account needed.
 * Two views: the list, and the catalogue to choose from. The address carries the list (?lista=M-0003.40_M-0007.12),
 * so a link opens it on any phone. What goes out by WhatsApp is also recorded for the sales team, under the same number.
 */
export const WholesalePage: React.FC<{ /** The visitor's town, when the app knows it. */ town?: string }> = ({ town = '' }) => {
    const c = useCopy();
    const { language, t } = useLanguage();
    const { formatCurrency } = useRegion();
    const goBack = useBackNavigation('/');
    const money = useCallback((n: number) => formatCurrency(n, 'MXN'), [formatCurrency]);
    const { products, isLoading, isError, refetch } = useWholesaleCatalogue();
    const list = useWholesaleList(products);
    const { lines, order, shop, budget, listed, total } = list;
    const seo = SITE_TEXT[language].wholesale;
    useSEO({ title: seo.title, description: seo.desc });

    const location = useLocation();
    const [view, setView] = useState<View>((location.state as { view?: View } | null)?.view === 'catalogue' ? 'catalogue' : 'list');
    const [by, setBy] = useState<Narrowing>(EVERYTHING);
    const [shown, setShown] = useState(PAGE);
    const [open, setOpen] = useState<WholesaleProduct | null>(null);
    /** What the share sheet is about: the list, or one product. */
    const [sharing, setSharing] = useState<{ path: string; text: string } | null>(null);
    const [typedCity, setCity] = useState<string | null>(null);
    // Somebody else's list is not for the town of whoever opens it.
    const city = typedCity ?? (list.fromLink ? '' : town);

    // A link to one product (?producto=M-0001) opens it, once.
    const [params] = useSearchParams();
    const askedProduct = useRef(params.get('producto')?.toUpperCase());
    useEffect(() => {
        const found = askedProduct.current && products.find(p => p.code.toUpperCase() === askedProduct.current);
        if (!found) return;
        askedProduct.current = undefined;
        setOpen(found);
    }, [products]);

    // Each view keeps its place; the first time it starts at its top, right below the tabs.
    const tabs = useRef<HTMLDivElement>(null);
    const places = useRef<Partial<Record<View, number>>>({});
    const show = (next: View) => { if (next === view) return; places.current[view] = window.scrollY; setView(next); };
    const drawn = useRef(view);
    useLayoutEffect(() => {
        if (drawn.current === view || !tabs.current) return;
        drawn.current = view;
        const header = document.querySelector('header')?.getBoundingClientRect().height ?? 0;
        const top = tabs.current.getBoundingClientRect().top + window.scrollY - header;
        const before = places.current[view] ?? 0;
        window.scrollTo({ top: before > top ? before : Math.min(window.scrollY, top), behavior: 'instant' as ScrollBehavior });
    }, [view]);

    const look = (change: Partial<Narrowing>) => { setBy(now => ({ ...now, ...change })); setShown(PAGE); };
    const setPieces = (p: WholesaleProduct, n: number) => {
        if (!list.setPieces(p, n)) notify.info(c(`Una lista lleva hasta ${MAX_LIST} productos. Manda esta y empieza otra.`, `A list holds up to ${MAX_LIST} products. Send this one and start another.`, `一份清单最多 ${MAX_LIST} 种商品，先发这份，再开一份新的。`));
    };
    const clear = () => { list.clear(); places.current.catalogue = 0; show('catalogue'); };

    // The number travels in the message and names the same list in the back office. A changed list gets another one.
    const number = useMemo(() => numberFor(list.list), [list.list]);
    const [sent, setSent] = useState<{ number: string; list: string } | null>(lastSent);
    useEffect(recordAgain, []);
    const shopEs = shop ? shopName(shop, 'es') : 'tienda';
    const message = lines.length > 0
        ? orderMessage({ products, order, shop: shopEs, shopId: shop ?? undefined, city, number, money })
        : `Hola, DESCU Mayoreo. Quiero surtir mi ${shopEs}${city ? ` en ${city}` : ''} con ${money(budget)}. ¿Qué me recomiendan?`;
    const send = () => {
        if (lines.length === 0) return;
        sendOrder({ number, list: list.list, shop, city, language });
        setSent({ number, list: list.list });
    };

    const empty = !isLoading && !isError && products.length === 0;
    const words = {
        shop: {
            text: shop ? c(`mi ${shopName(shop, 'es')}`, `my ${shopName(shop, 'en')}`, `我的${shopName(shop, 'zh')}`) : c('¿qué tienda?', 'which shop?', '什么店'),
            label: c('Tu tienda', 'Your shop', '你的店'),
            panel: (close: () => void) => <Choices<ShopType> options={SHOPS.map(id => ({ value: id, label: shopName(id, language) }))} value={shop ?? undefined} onPick={v => { list.setShop(v); close(); }} />,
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
                    onPick={n => { list.setBudget(n); close(); }}
                    custom={{ placeholder: c('Otra cantidad', 'Another amount', '其他金额'), submitLabel: c('Usar', 'Use', '确定'), inputMode: 'numeric', maxLength: 9, onSubmit: s => { const n = parseAmount(s.replace(/[^\d.,]/g, '')); if (n >= 100 && n <= 1e7) { list.setBudget(n); close(); } } }}
                />
            ),
        },
    };
    const steps = [
        c('Mandas tu lista por WhatsApp.', 'Send your list on WhatsApp.', '用 WhatsApp 把清单发过来。'),
        c('Te confirmamos existencia, envío y total.', 'We confirm stock, shipping and total.', '我们确认库存、运费和总价。'),
        c('Acordamos el pago ahí mismo y te lo mandamos por paquetería.', 'We agree on payment there and ship it to you.', '在聊天里商定付款，然后快递发货。'),
    ];
    const share = (p: WholesaleProduct) => setSharing({ path: wholesalePath(p.code), text: `${nameOf(p, language)} · ${money(p.tiers[0].price)} ${c('c/u de mayoreo', 'each, wholesale', '/件（批发）')}` });
    const shareList = () => setSharing({ path: listPath(products, order, shop ?? undefined), text: c(`Lista de mayoreo: ${lines.length} ${lines.length === 1 ? 'producto' : 'productos'}, ${money(total)}`, `Wholesale list: ${lines.length} ${lines.length === 1 ? 'product' : 'products'}, ${money(total)}`, `批发清单：${lines.length} 种商品，${money(total)}`) });
    const amount = useMemo(() => designs(products).length, [products]);

    return (
        <main className="mx-auto w-full min-w-0 max-w-4xl px-4 pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))] pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <Sentence
                words={words}
                className="max-w-3xl"
                render={w => listed && !empty ? (language === 'zh' ? <>给{w('shop')}的进货清单，送到{w('city')}。</> : language === 'en' ? <>A list for {w('shop')} in {w('city')}{city && '.'}</> : <>Lista para {w('shop')} en {w('city')}{city && '.'}</>) : (language === 'zh' ? <>给{w('shop')}进货，送到{w('city')}，预算 {w('budget')}。</> : language === 'en' ? <>Stock {w('shop')} in {w('city')} with {w('budget')}.</> : <>Surte {w('shop')} en {w('city')} con {w('budget')}.</>)}
            />

            {isLoading || list.reading ? (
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
                    <div ref={tabs} />
                    <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top,0px))] z-sticky -mx-4 bg-white px-4 pb-1.5 pt-4 md:top-16 md:mx-0 md:px-0">
                        <Segmented<View>
                            className="md:max-w-sm"
                            label={c('Tu lista o el catálogo', 'Your list or the catalogue', '清单或目录')}
                            value={view}
                            onChange={show}
                            options={[{ value: 'list', label: c(`Tu lista (${lines.length})`, `Your list (${lines.length})`, `清单（${lines.length}）`) }, { value: 'catalogue', label: c(`Catálogo (${amount})`, `Catalogue (${amount})`, `目录（${amount}）`) }]}
                        />
                    </div>
                    {view === 'list'
                        ? <ListView list={list} products={products} money={money} sent={sent?.list === list.list ? sent.number : null} onOpen={setOpen} onBrowse={() => show('catalogue')} onDepot={depot => { look({ ...EVERYTHING, depot }); places.current.catalogue = 0; show('catalogue'); }} onShare={shareList} onClear={clear} />
                        : <CatalogueView list={list} products={products} money={money} by={by} shown={shown} onLook={look} onMore={() => setShown(n => n + PAGE)} onOpen={setOpen} onPieces={setPieces} onClear={clear} />}
                </>
            )}

            {(view === 'list' || empty) && (
                <section className="mt-10 border-t border-gray-200 pt-6">
                    <h2 className="text-base font-bold">{c('Cómo funciona', 'How it works', '怎么进货')}</h2>
                    <ol className="mt-3 space-y-2.5">
                        {steps.map((s, i) => <li key={s} className="flex gap-3 text-[15px] leading-[22px]"><span className="w-5 flex-shrink-0 font-bold text-brand-700">{i + 1}</span>{s}</li>)}
                    </ol>
                </section>
            )}

            <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-gray-200 bg-white">
                <div className="mx-auto flex max-w-4xl items-center gap-4 px-4 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] pt-3 md:px-6">
                    <div className="hidden min-w-0 flex-1 md:block">
                        <p className="text-[13px] text-gray-500">{c('WhatsApp de ventas', 'Sales WhatsApp', '销售 WhatsApp')}</p>
                        <p className="text-[15px] font-semibold">{PHONE}</p>
                    </div>
                    {lines.length > 0 && <div className="flex-shrink-0"><p className="text-[13px] text-gray-500">{c(`${lines.length} ${lines.length === 1 ? 'producto' : 'productos'} + envío`, `${lines.length} ${lines.length === 1 ? 'product' : 'products'} + shipping`, `${lines.length} 种商品，运费另算`)}</p><p className="text-xl font-bold leading-6">{money(total)}</p></div>}
                    <a href={whatsappLink(message)} target="_blank" rel="noopener noreferrer" onClick={send} className={buttonClass('whatsapp', 'lg', 'min-w-0 flex-1 md:flex-none')}>
                        <span className="truncate">{lines.length > 0 ? c('Pedir por WhatsApp', 'Order on WhatsApp', '用 WhatsApp 下单') : c('Escríbenos por WhatsApp', 'Write to us on WhatsApp', '用 WhatsApp 联系')}</span>
                    </a>
                </div>
            </div>

            <ProductSheet product={open} products={products} list={list} money={money} onProduct={setOpen} onPieces={setPieces} onShare={share} onClose={() => setOpen(null)} />
            <ShareSheet open={!!sharing} onClose={() => setSharing(null)} path={sharing?.path ?? ''} text={sharing?.text ?? ''} />
        </main>
    );
};
