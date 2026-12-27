import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useSEO } from '@/hooks/useSEO';
import { useRegion } from '@/contexts/RegionContext';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { useScrollMemory } from '@/lib/useScrollMemory';
import { notify } from '@/lib/toast';
import { track } from '@/lib/track';
import { about, sentList, tell } from '@/lib/events';
import { parseAmount } from '@/features/discovery/intent';
import { SiteFooter } from '@/components/SiteFooter';
import { Choices, Sentence } from '@/components/ui/Sentence';
import { AgentLine, Button, IconButton, Segmented, buttonClass } from '@/components/ui/primitives';
import { ShareSheet } from '@/features/products/components/ShareSheet';
import { SHOPS, isShop, shopName, type ShopType } from '@/features/mayoreo/shops';
import { MAX_LIST, WHATSAPP, listPath, orderMessage, readList, whatsappLink, wholesaleCategoryPath, wholesalePath, writeList, type WholesaleProduct } from '@/features/mayoreo/order';
import { nameOf } from '@/features/mayoreo/catalogue';
import { CatalogueView } from '@/features/mayoreo/CatalogueView';
import { ListView } from '@/features/mayoreo/ListView';
import { ProductSheet } from '@/features/mayoreo/ProductSheet';
import { Questions } from '@/features/mayoreo/Questions';
import { PageLinks } from '@/features/pages/PageLinks';
import { remember } from '@/features/mayoreo/goods';
import { BUDGETS, FIRST_SHOP, list as listNow, replaceList } from '@/features/mayoreo/listStore';
import { lastSent, numberFor, recordAgain, sendOrder } from '@/features/mayoreo/sentOrder';
import { broughtBy } from '@/features/mayoreo/partner';
import { usePer } from '@/features/mayoreo/ProductFacts';
import { useShelf, type Looking } from '@/features/mayoreo/useShelf';
import { useWholesaleList } from '@/features/mayoreo/useWholesaleList';
import { categoryById, groupById } from '../../api/_lib/domain/wholesaleGroups';
import { isSettled } from '@/lib/queryClient';
import { breadcrumbSchema, faqSchema } from '../../api/_lib/seo/schema';
import { crumbsTo, listSchema } from '../../api/_lib/seo/wholesaleSchema';
import { categoryText, homeText, typeFacts, typeText } from '../../api/_lib/seo/wholesaleText';
import { ENOUGH, typeBySlug, typePath } from '../../api/_lib/domain/wholesaleTypes';

const PHONE = `+${WHATSAPP.slice(0, 2)} ${WHATSAPP.slice(2, 4)} ${WHATSAPP.slice(4, 8)} ${WHATSAPP.slice(8)}`;
type View = 'catalogue' | 'list';
/** Kept with the entry of the history, not in the address. */
interface Here { /** The address was written by this page: the list on the device is the newer one. */ own?: boolean; /** Opened from the catalogue, so going back returns there. */ browsing?: boolean; /** Code of the product shown over the page. */ open?: string }
/** What one looks at, as the address says it. */
const PARAM: Record<Exclude<keyof Looking, 'slug' | 'cheap'>, string> = { kind: 'motivo', size: 'tamano', depot: 'bodega', q: 'q' };

/**
 * Wholesale for small shops, without an account. Everything has its own address, so going back and sharing work:
 *   /mayoreo             the catalogue: say what shop and how much and get a list, or go by category
 *   /mayoreo/c/{slug}    one category or group
 *   /mayoreo/de/{thing}  what shops ask for by its name: "termos", searched in its group
 *   /mayoreo?lista=…     the list, to check and to send by WhatsApp; a link with it opens the same list on any phone
 * What goes out by WhatsApp is also recorded for the sales team, under the same number.
 */
export const WholesalePage: React.FC<{ /** The visitor's town, when the app knows it. */ town?: string }> = ({ town = '' }) => {
    const c = useCopy();
    const { language, t } = useLanguage();
    const { formatCurrency } = useRegion();
    const money = useCallback((n: number) => formatCurrency(n, 'MXN'), [formatCurrency]);
    const navigate = useNavigate();
    const location = useLocation(), here = (location.state ?? {}) as Here;
    const moved = useNavigationType();
    const { slug: chosen = '', thing } = useParams();
    /** What the page is about, when it is one thing with a name of its own. */
    const type = typeBySlug(thing), slug = type?.where ?? chosen;
    const [params, setParams] = useSearchParams();
    const list = useWholesaleList();
    const { lines, order, total, proposing, propose } = list, per = usePer();
    const shop = list.shop, budget = list.budget, city = list.city ?? town;

    // ---------- What is shown ----------

    const wished = !params.has('lista') && (params.has('monto') || params.has('tienda'));
    const view: View = params.has('lista') || wished ? 'list' : 'catalogue';
    const by: Looking = { slug, kind: params.get(PARAM.kind) ?? '', size: params.get(PARAM.size) ?? '', depot: params.get(PARAM.depot) ?? '', q: params.get(PARAM.q) ?? type?.ask ?? '', cheap: params.get('orden') === 'barato' };
    const shelf = useShelf(by);
    const { first } = shelf;
    const place = groupById(slug) ?? categoryById(slug), above = type && (groupById(type.home) ?? categoryById(type.home));
    const parent = above ?? (groupById(slug) && first?.group === slug && first.groups!.length > 1 ? categoryById(groupById(slug)!.category) : undefined);
    /** The search is the page itself, nobody typed it. */
    const given = !!type && by.q === type.ask;
    // What is said about the page is about all of it, not about what a search or a filter leaves.
    const whole = view === 'catalogue' && !shelf.isOld && (!by.q || given) && !by.kind && !by.size && !by.depot ? first : undefined;
    const [text, schema] = useMemo(() => {
        if (type) {
            const facts = whole ? typeFacts(whole) : { designs: 0, from: null, to: null, least: null, usual: null, most: null }, said = typeText(type, facts, language);
            return [said, whole && [breadcrumbSchema([...crumbsTo(type.home, language), { name: type.name[language], path: typePath(type) }]), listSchema(said.heading, facts.designs, whole.cards.slice(0, facts.designs).map(x => x[0]), language), faqSchema(said.faq)]] as const;
        }
        const facts = { designs: whole?.designs ?? 0, from: whole?.from ?? null, to: whole?.to ?? null, least: whole?.least ?? null };
        const said = groupById(slug) ?? categoryById(slug) ? categoryText(slug, facts, language) : homeText(whole?.categories ?? [], facts, language);
        return [said, whole && [breadcrumbSchema(crumbsTo(slug, language)), listSchema(said.heading, whole.designs, whole.cards.map(x => x[0]), language), faqSchema(said.faq)]] as const;
    }, [whole, slug, type, language]);
    useSEO({ title: text.title, description: text.desc, image: whole?.cards[0]?.[0].images[0], schema, url: type && `https://descu.ai${typePath(type)}`, noindex: !!whole && (type ? typeFacts(whole).designs < ENOUGH : !!place && whole.designs === 0) });

    const goBack = useBackNavigation(place || type ? '/mayoreo' : '/');
    const leave = useScrollMemory(`mayoreo:${thing ?? slug}:${view === 'list' ? 'lista' : params.toString()}`, view === 'list' ? !list.reading && !proposing : !!first);
    const drawn = useRef(view);
    useLayoutEffect(() => {
        if (drawn.current === view) return;
        drawn.current = view;
        if (moved !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }, [view, moved]);

    const look = (change: Partial<Looking>) => {
        const next = { ...by, ...change }, to = new URLSearchParams();
        // Another word is another search: it leaves the page of this one.
        if (type && next.q !== type.ask) { navigate(`${slug ? wholesaleCategoryPath(slug) : '/mayoreo'}${next.q ? `?q=${encodeURIComponent(next.q)}` : ''}`, { replace: true }); return; }
        for (const [key, name] of Object.entries(PARAM)) if (next[key as keyof typeof PARAM] && !(type && key === 'q')) to.set(name, next[key as keyof typeof PARAM]);
        if (next.cheap) to.set('orden', 'barato');
        setParams(to, { replace: true });
    };
    const openList = () => { leave(); navigate(`/mayoreo?lista=${writeList(listNow().items)}`, { state: { own: true, browsing: true } satisfies Here }); };
    const show = (next: View) => {
        if (next === view) { if (place || type) { leave(); navigate('/mayoreo'); } else window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
        if (next === 'list') return openList();
        leave();
        if (here.browsing) navigate(-1); else navigate('/mayoreo');
    };

    // ---------- The list and its address ----------

    const failedToPropose = () => { notify.error(c('No pude armar la lista. Inténtalo otra vez.', "I couldn't put the list together. Please try again.", '没配成，请再试一次。')); };
    /** "Arma mi lista": the assistant makes one for this shop and budget. */
    const build = () => {
        tell('proposal', { side: 'mayoreo', value: budget, extra: { shop: shop ?? FIRST_SHOP } });
        track('mayoreo_proposal', { shop: shop ?? FIRST_SHOP, value: budget, currency: 'MXN' });
        openList();
        propose({ shop: shop ?? FIRST_SHOP }).catch(() => { failedToPropose(); navigate(-1); });
    };
    const arrived = useRef('');
    useEffect(() => {
        if (view !== 'list' || arrived.current === location.key) return;
        arrived.current = location.key;
        if (wished) {
            // A wish from the home page or a link: ?tienda=papeleria&monto=5000
            const asked = params.get('tienda'), amount = Number(params.get('monto'));
            propose({ shop: isShop(asked) ? asked : undefined, budget: amount >= 100 && amount <= 1e7 ? amount : undefined })
                .then(() => navigate(`/mayoreo?lista=${writeList(listNow().items)}`, { replace: true, state: { own: true } satisfies Here }))
                .catch(() => { failedToPropose(); navigate('/mayoreo', { replace: true }); });
            return;
        }
        const linked = readList(params.get('lista')), mine = listNow().items;
        // A link from somebody, or an older one of one's own. What was on the device can be brought back; and it is not for the town of whoever opens it.
        if (linked.length > 0 && writeList(linked) !== writeList(mine) && !(here.own && mine.length > 0)) {
            const asked = params.get('tienda');
            replaceList({ items: linked, shop: isShop(asked) ? asked : null, city: '' });
        }
        // Only when one arrives; from then on the address follows the list.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view, location.key]);
    const written = writeList(listNow().items);
    useEffect(() => {
        if (view !== 'list' || wished || proposing) return;
        const next = new URLSearchParams({ ...(shop ? { tienda: shop } : {}), lista: written });
        if (next.toString() !== params.toString() || !here.own) setParams(next, { replace: true, state: { ...here, own: true } satisfies Here });
        // Follows the list, not its own changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view, written, shop, proposing]);

    const setPieces = (p: WholesaleProduct, n: number) => {
        if (n > 0 && !order[p.id]) track('add_to_cart', { currency: 'MXN', value: p.tiers[0].price * n, items: [{ item_id: p.code, item_name: p.title_es, price: p.tiers[0].price, quantity: n }] });
        if (!list.setPieces(p, n)) notify.info(c(`Una lista lleva hasta ${MAX_LIST} productos. Manda esta y empieza otra.`, `A list holds up to ${MAX_LIST} products. Send this one and start another.`, `一份清单最多 ${MAX_LIST} 种商品，先发这份，再开一份新的。`));
    };

    // ---------- One product over the page: going back puts it away ----------

    const openProduct = (p: WholesaleProduct) => { remember([p]); navigate({ pathname: location.pathname, search: location.search }, { state: { ...here, open: p.code } satisfies Here }); };
    const swapProduct = (p: WholesaleProduct) => { remember([p]); navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: { ...here, open: p.code } satisfies Here }); };
    const closeProduct = () => navigate(-1);

    // ---------- Sending it ----------

    // The number travels in the message and names the same list in the back office. A changed list gets another one.
    const number = useMemo(() => numberFor(list.list), [list.list]);
    const [sent, setSent] = useState<{ number: string; list: string } | null>(lastSent);
    useEffect(recordAgain, []);
    /** What the share sheet is about: the list, one product or a category. */
    const [sharing, setSharing] = useState<{ path: string; text: string } | null>(null);
    const shopEs = shop ? shopName(shop, 'es') : 'tienda';
    const message = lines.length > 0
        ? orderMessage({ products: lines, order, shop: shopEs, shopId: shop ?? undefined, city, number, partner: broughtBy(), money })
        : place || type ? `Hola, DESCU Mayoreo. Me interesan: ${(type ?? place!).name.es}. ¿Me dan más información?`
            : `Hola, DESCU Mayoreo. Quiero surtir mi ${shopEs}${city ? ` en ${city}` : ''} con ${money(budget)}. ¿Qué me recomiendan?`;
    const send = () => {
        track('generate_lead', { method: 'whatsapp', currency: 'MXN', value: total, products: lines.length });
        sentList('mayoreo', lines.map(p => p.code), total, lines.reduce((n, p) => n + order[p.id], 0));
        if (lines.length === 0) return;
        sendOrder({ number, list: list.list, shop, city, language });
        setSent({ number, list: list.list });
    };

    // A link of the first version to one product.
    const oldLink = params.get('producto');
    if (oldLink) return <Navigate to={wholesalePath(oldLink.toUpperCase())} replace />;
    if (thing && !type) return <Navigate to="/mayoreo" replace />;

    const nothing = !!first && first.designs === 0 && !place && !by.q && !by.kind && !by.size && !by.depot;
    const words = {
        shop: {
            text: view === 'catalogue' || list.proposed || shop ? c(`mi ${shopName(shop ?? FIRST_SHOP, 'es')}`, `my ${shopName(shop ?? FIRST_SHOP, 'en')}`, `我的${shopName(shop ?? FIRST_SHOP, 'zh')}`) : c('¿qué tienda?', 'which shop?', '什么店'),
            label: c('Tu tienda', 'Your shop', '你的店'),
            panel: (close: () => void) => <Choices<ShopType> options={SHOPS.map(id => ({ value: id, label: shopName(id, language) }))} value={shop ?? undefined} onPick={v => { close(); if (view === 'list' && list.proposed) propose({ shop: v }).catch(failedToPropose); else list.setShop(v); }} />,
        },
        city: {
            text: city || c('¿qué ciudad?', 'which city?', '哪个城市'),
            label: c('Ciudad', 'City', '城市'),
            panel: (close: () => void) => <Choices<string> options={[]} value={undefined} onPick={() => undefined} custom={{ placeholder: c('Ciudad o municipio', 'City or town', '城市'), submitLabel: c('Usar', 'Use', '确定'), initial: city, maxLength: 60, onSubmit: v => { list.setCity(v); close(); } }} />,
        },
        budget: {
            text: money(budget),
            label: c('Presupuesto', 'Budget', '预算'),
            panel: (close: () => void) => {
                const pick = (n: number) => { close(); if (view === 'list' && list.proposed) propose({ budget: n }).catch(failedToPropose); else list.setBudget(n); };
                return (
                    <Choices<number>
                        options={BUDGETS.map(n => ({ value: n, label: money(n) }))}
                        value={budget}
                        onPick={pick}
                        custom={{ placeholder: c('Otra cantidad', 'Another amount', '其他金额'), submitLabel: c('Usar', 'Use', '确定'), inputMode: 'numeric', maxLength: 9, onSubmit: s => { const n = parseAmount(s.replace(/[^\d.,]/g, '')); if (n >= 100 && n <= 1e7) pick(n); } }}
                    />
                );
            },
        },
    };
    const steps = [
        c('Mandas tu lista por WhatsApp.', 'Send your list on WhatsApp.', '用 WhatsApp 把清单发过来。'),
        c('Te confirmamos existencia, envío y total.', 'We confirm stock, shipping and total.', '我们确认库存、运费和总价。'),
        c('Acordamos el pago ahí mismo y sale por paquetería en 3 días o menos.', 'We agree on payment there and ship it within 3 days.', '在聊天里商定付款，3 天内快递发出。'),
        c('Si falta algo o llega dañado, mándanos fotos y lo resolvemos.', 'If something is missing or damaged, send photos and we sort it out.', '少货或破损，拍照发过来，我们负责解决。'),
    ];
    const share = (p: WholesaleProduct) => { about('share', 'mayoreo', p.code); setSharing({ path: wholesalePath(p.code), text: `${nameOf(p, language)} · ${money(p.tiers[0].price)} ${per(p)} ${c('de mayoreo', 'wholesale', '批发')}` }); };
    const shareList = () => { tell('share', { side: 'mayoreo', surface: 'list', items: lines.slice(0, 100).map(p => p.code), value: total }); setSharing({ path: listPath(lines, order, shop ?? undefined), text: c(`Lista de mayoreo: ${lines.length} ${lines.length === 1 ? 'producto' : 'productos'}, ${money(total)}`, `Wholesale list: ${lines.length} ${lines.length === 1 ? 'product' : 'products'}, ${money(total)}`, `批发清单：${lines.length} 种商品，${money(total)}`) }); };
    const listSentence = view === 'list' && !list.proposed && !wished;

    return (
        <main className="mx-auto w-full min-w-0 max-w-6xl px-4 pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))] pt-1 md:px-6 md:pt-8">
            <div className="flex min-h-11 items-center gap-1">
                <IconButton onClick={goBack} aria-label={t('detail.back')} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
                {(place || type) && view === 'catalogue' && (
                    <nav aria-label={c('Dónde estás', 'Where you are', '所在位置')} className="flex min-w-0 items-center gap-1.5 truncate text-sm text-gray-600">
                        <Link to="/mayoreo" onClick={leave} className="flex min-h-11 items-center rounded-lg font-semibold hover:text-gray-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">{c('Mayoreo', 'Wholesale', '批发')}</Link>
                        {parent && <><span aria-hidden="true">›</span><Link to={wholesaleCategoryPath(parent.id)} onClick={leave} className="flex min-h-11 min-w-0 items-center rounded-lg font-semibold hover:text-gray-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><span className="truncate">{parent.name[language]}</span></Link></>}
                    </nav>
                )}
            </div>

            {(place || type) && view === 'catalogue' ? (
                <h1 className="text-[31px] font-semibold leading-[38px] tracking-[-0.015em] [text-wrap:pretty] md:text-[44px] md:leading-[52px]">{type ? text.heading : place!.name[language]}</h1>
            ) : (
                <>
                    <Sentence
                        words={words}
                        className="max-w-3xl"
                        render={w => listSentence ? (language === 'zh' ? <>给{w('shop')}的进货清单，送到{w('city')}。</> : language === 'en' ? <>A list for {w('shop')} in {w('city')}{city && '.'}</> : <>Lista para {w('shop')} en {w('city')}{city && '.'}</>) : (language === 'zh' ? <>给{w('shop')}进货，送到{w('city')}，预算 {w('budget')}。</> : language === 'en' ? <>Stock {w('shop')} in {w('city')} with {w('budget')}.</> : <>Surte {w('shop')} en {w('city')} con {w('budget')}.</>)}
                    />
                    {view === 'catalogue' && !nothing && (
                        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1">
                            <Button variant="agent" onClick={build}>{c('Arma mi lista', 'Build my list', '帮我配一份')}</Button>
                            <Link to="/mayoreo/socios" onClick={leave} className="flex min-h-11 items-center rounded-lg text-sm font-bold text-brand-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">{c('Recomienda y gana 2%', 'Recommend and earn 2%', '推荐店主，赚 2% 佣金')}</Link>
                        </div>
                    )}
                </>
            )}

            {nothing ? (
                <section className="mt-6 max-w-3xl rounded-[28px] bg-blush p-5 md:p-7">
                    <AgentLine>{c('Estamos subiendo el catálogo', 'The catalogue is on its way', '商品目录正在上架')}</AgentLine>
                    <p className="mt-2 max-w-xl text-[17px] leading-[26px]">{c('Dinos qué vendes y cuánto quieres gastar. Te mandamos opciones y precios de mayoreo por WhatsApp.', 'Tell us what you sell and how much you want to spend. We send you options and wholesale prices on WhatsApp.', '告诉我们你卖什么、想花多少，我们用 WhatsApp 发给你货品和批发价。')}</p>
                </section>
            ) : (
                <>
                    <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top,0px))] z-sticky -mx-4 bg-white px-4 pb-1.5 pt-4 md:top-16 md:mx-0 md:px-0">
                        <Segmented<View>
                            className="md:max-w-sm"
                            label={c('Catálogo o tu lista', 'Catalogue or your list', '目录或清单')}
                            value={view}
                            onChange={show}
                            options={[{ value: 'catalogue', label: c('Catálogo', 'Catalogue', '目录') }, { value: 'list', label: proposing ? c('Tu lista', 'Your list', '清单') : c(`Tu lista (${lines.length})`, `Your list (${lines.length})`, `清单（${lines.length}）`) }]}
                        />
                    </div>
                    {view === 'list' ? (
                        <ListView list={list} money={money} waiting={proposing || wished || list.reading} sent={sent?.list === list.list ? sent.number : null} onOpen={openProduct} onBrowse={() => show('catalogue')} onDepot={depot => { leave(); navigate(`/mayoreo?${PARAM.depot}=${depot || '-'}`); }} onShare={shareList} onClear={list.clear} onPropose={() => { propose().catch(failedToPropose); }} />
                    ) : shelf.isError ? (
                        <div className="mt-6 max-w-3xl rounded-3xl bg-gray-100 p-5">
                            <p className="text-[15px] leading-[22px]">{place || !isSettled(shelf.error) ? c('No pude cargar el catálogo. Puedes pedir directo por WhatsApp.', "I couldn't load the catalogue. You can order directly on WhatsApp.", '商品目录没加载出来，可以直接用 WhatsApp 下单。') : c('Esta parte del catálogo ya no existe.', 'This part of the catalogue no longer exists.', '目录里没有这一类了。')}</p>
                            <Button size="sm" variant="secondary" className="mt-3" onClick={() => (place || !slug ? shelf.refetch() : navigate('/mayoreo', { replace: true }))}>{place || !slug ? c('Reintentar', 'Retry', '重试') : c('Ver el catálogo', 'See the catalogue', '看目录')}</Button>
                        </div>
                    ) : (
                        <CatalogueView key={slug} list={list} shelf={shelf} by={by} type={type} money={money} onLook={look} onLeave={leave} onOpen={openProduct} onPieces={setPieces}>
                            {whole && whole.designs > 0 && <Questions intro={text.intro} faq={text.faq} />}
                            {whole && <PageLinks about={type?.home || slug || undefined} kind={type || slug ? undefined : 'tema'} className="mt-10" />}
                            <p className="mt-8 max-w-3xl text-[15px] leading-[22px] text-gray-700">{c('¿Conoces tiendas que compran por mayoreo?', 'Do you know shops that buy wholesale?', '认识需要进货的店主？')} <Link to="/mayoreo/socios" onClick={leave} className="font-bold text-brand-700">{c('Recomiéndanos y gana 2% de cada pedido', 'Recommend us and earn 2% of every order', '推荐给他们，每单拿 2% 佣金')}</Link></p>
                        </CatalogueView>
                    )}
                </>
            )}

            {view === 'list' || nothing ? (
                <section className="mt-10 max-w-3xl border-t border-gray-200 pt-6">
                    <h2 className="text-base font-bold">{c('Cómo funciona', 'How it works', '怎么进货')}</h2>
                    <ol className="mt-3 space-y-2.5">
                        {steps.map((s, i) => <li key={s} className="flex gap-3 text-[15px] leading-[22px]"><span className="w-5 flex-shrink-0 font-bold text-brand-700">{i + 1}</span>{s}</li>)}
                    </ol>
                </section>
            ) : null}

            <SiteFooter className="mt-12" onLeave={leave} />

            <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-gray-200 bg-white">
                <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] pt-3 md:px-6">
                    <div className="hidden min-w-0 flex-1 md:block">
                        <p className="text-[13px] text-gray-500">{c('WhatsApp de ventas', 'Sales WhatsApp', '销售 WhatsApp')}</p>
                        <p className="text-[15px] font-semibold">{PHONE}</p>
                    </div>
                    {lines.length > 0 && (
                        <button type="button" onClick={() => (view === 'list' ? window.scrollTo({ top: 0, behavior: 'smooth' }) : openList())} aria-label={c('Ver tu lista', 'See your list', '看清单')} className="flex-shrink-0 rounded-xl text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                            <span className="block text-[13px] text-gray-500">{c(`${lines.length} ${lines.length === 1 ? 'producto' : 'productos'} + envío`, `${lines.length} ${lines.length === 1 ? 'product' : 'products'} + shipping`, `${lines.length} 种商品，运费另算`)}</span>
                            <span className="block text-xl font-bold leading-6">{money(total)}</span>
                        </button>
                    )}
                    <a href={whatsappLink(message)} target="_blank" rel="noopener noreferrer" onClick={send} className={buttonClass('whatsapp', 'lg', 'min-w-0 flex-1 md:flex-none')}>
                        <span className="truncate">{lines.length > 0 ? c('Pedir por WhatsApp', 'Order on WhatsApp', '用 WhatsApp 下单') : c('Escríbenos por WhatsApp', 'Write to us on WhatsApp', '用 WhatsApp 联系')}</span>
                    </a>
                </div>
            </div>

            <ProductSheet code={here.open ?? null} list={list} money={money} onProduct={swapProduct} onPieces={setPieces} onShare={share} onClose={closeProduct} />
            <ShareSheet open={!!sharing} onClose={() => setSharing(null)} path={sharing?.path ?? ''} text={sharing?.text ?? ''} />
        </main>
    );
};
