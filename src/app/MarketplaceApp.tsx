import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { notify } from '@/lib/toast';
import { turnPage } from '@/lib/events';
import { queryKeys } from '@/lib/queryClient';
import { useRegion } from '@/contexts/RegionContext';
import { regionName } from '@/lib/regionName';
import { useAuth } from '@/features/auth';
import { useGeolocation } from '@/features/location';
import { waitingCount } from '@/features/chat/chatState';
import { useConversations } from '@/features/chat/useConversations';
import { useOrders } from '@/features/orders/useOrders';
import { useNotificationList, useUnreadNotifications } from '@/features/notifications/useNotifications';
import { useNoticeLink } from '@/features/notifications/useNotices';
import { useSeenNotices } from '@/features/notifications/useSeenNotices';
import { useProducts } from '@/features/products/useProducts';
import { useProductFilters } from '@/features/products/useProductFilters';
import { useFavorites } from '@/features/products/useFavorites';
import { useCreateProduct } from '@/features/products/useCreateProduct';
import { rememberGuestListing, resumeListing } from '@/features/products/listingDraft';
import { ALL_CATEGORIES, normalizeCategory } from '@/features/products/categories';
import { nextSearch, searchFromParams, searchPath, type Criteria } from '@/features/discovery/intent';
import { agentTasks } from '@/features/home/agentTasks';
import { ALL_MEXICO_SLUG, findCity } from '../../api/_lib/seo/cities';
import { Composer, type SellSeed } from '@/features/composer/Composer';
import { SELL_STEPS, useSellSteps } from '@/features/sell/useSellSteps';
import { AccountMenu } from '@/components/AccountMenu';
import { LocationSheet } from '@/components/LocationSheet';
import { TopBar } from '@/components/TopBar';
import { PageLoader } from './PageLoader';
import { useBackButton } from './useBackButton';

// Pages — code-split
const HomePage = React.lazy(() => import('@/pages/HomePage').then(m => ({ default: m.HomePage })));
const SearchPage = React.lazy(() => import('@/pages/SearchPage').then(m => ({ default: m.SearchPage })));
const ProductPage = React.lazy(() => import('@/pages/ProductPage').then(m => ({ default: m.ProductPage })));
const SalesPage = React.lazy(() => import('@/pages/SalesPage').then(m => ({ default: m.SalesPage })));
const ProfilePage = React.lazy(() => import('@/pages/ProfilePage').then(m => ({ default: m.ProfilePage })));
const OrdersPage = React.lazy(() => import('@/pages/OrdersPage').then(m => ({ default: m.OrdersPage })));
const ChatPage = React.lazy(() => import('@/pages/ChatPage').then(m => ({ default: m.ChatPage })));
const SavedPage = React.lazy(() => import('@/pages/SavedPage'));
const UserProfilePage = React.lazy(() => import('@/pages/UserProfilePage').then(m => ({ default: m.UserProfilePage })));
const NotificationsPage = React.lazy(() => import('@/pages/NotificationsPage').then(m => ({ default: m.NotificationsPage })));
const WholesalePage = React.lazy(() => import('@/pages/WholesalePage').then(m => ({ default: m.WholesalePage })));
const WholesaleProductPage = React.lazy(() => import('@/pages/WholesaleProductPage').then(m => ({ default: m.WholesaleProductPage })));
const WholesalePartnersPage = React.lazy(() => import('@/pages/WholesalePartnersPage').then(m => ({ default: m.WholesalePartnersPage })));
const HowItWorksPage = React.lazy(() => import('@/pages/HowItWorksPage').then(m => ({ default: m.HowItWorksPage })));
const WantedPage = React.lazy(() => import('@/pages/WantedPage').then(m => ({ default: m.WantedPage })));
const GuidePage = React.lazy(() => import('@/pages/GuidePage').then(m => ({ default: m.GuidePage })));
const GuidesPage = React.lazy(() => import('@/pages/GuidePage').then(m => ({ default: m.GuidesPage })));
const TextPage = React.lazy(() => import('@/pages/TextPage').then(m => ({ default: m.TextPage })));
const DeleteAccountPage = React.lazy(() => import('@/pages/DeleteAccountPage').then(m => ({ default: m.DeleteAccountPage })));

// Flows — code-split
const SellFlow = React.lazy(() => import('@/features/sell/SellFlow').then(m => ({ default: m.SellFlow })));
const LoginModal = React.lazy(() => import('@/features/auth/components/LoginModal').then(m => ({ default: m.LoginModal })));

/**
 * Marketplace shell: navigation chrome, routes and global flows.
 * All data flows through feature hooks; pages receive plain props.
 */
export const MarketplaceApp: React.FC = () => {
    const c = useCopy();
    const { t, language } = useLanguage();
    const navigate = useNavigate();
    const { pathname, search } = useLocation();
    const moved = useNavigationType();
    useBackButton();
    const client = useQueryClient();
    const { user, login, updateUser, markVerified, isLoginModalOpen, openLoginModal, closeLoginModal, isInitialising } = useAuth();
    const { region } = useRegion();
    const geo = useGeolocation(region);
    const origin = geo.location;
    const area = origin ? geo.place?.area ?? geo.place?.label ?? null : null;

    const [menu, setMenu] = useState(false);
    const [where, setWhere] = useState(false);
    const openPlace = useCallback(() => setWhere(true), []);
    /** The device's own position; when it cannot or may not tell, the person chooses the area by name. */
    const { locate } = geo;
    const measureHere = useCallback(() => locate().catch(openPlace), [locate, openPlace]);

    // /buy/{category}/in/{city}: landing pages show the feed of that category around that city
    // (crawlers get static HTML from api/prerender.ts; people get the live feed at the same URL).
    const landing = useMemo(() => {
        const m = pathname.match(/^\/buy\/([^/]+)\/in\/([^/]+)$/);
        return m ? { category: decodeURIComponent(m[1]).toLowerCase(), city: findCity(decodeURIComponent(m[2])) ?? null } : null;
    }, [pathname]);
    const [category, setCategory] = useState<string>(ALL_CATEGORIES);
    const city = landing?.city ?? null;
    const landingCategory = landing?.category ?? null;
    useEffect(() => {
        if (landingCategory !== null) setCategory(landingCategory === 'all' ? ALL_CATEGORIES : normalizeCategory(landingCategory));
    }, [landingCategory]);

    // The home feed: order and distance only; everything else is a search with its own address.
    const [criteria, setCriteria] = useState<Criteria>({ q: '' });
    useEffect(() => {
        // The area picker was closed without choosing: measuring distances is off again.
        if (!where && !origin && (criteria.radius_km || criteria.sort === 'nearest')) {
            setCriteria(prev => ({ ...prev, radius_km: undefined, sort: prev.sort === 'nearest' ? undefined : prev.sort }));
        }
    }, [where, origin, criteria.radius_km, criteria.sort]);
    const changeCriteria = (v: Criteria) => {
        setCriteria(v);
        if (!v.radius_km && v.sort !== 'nearest') return;
        if (!origin) openPlace();
        else if (city) navigate('/'); // "Near me" is no longer a page about one city.
    };
    const home = pathname === '/' || !!landing;
    const feed = useProducts(geo.from, city
        ? { sort: criteria.sort && criteria.sort !== 'nearest' ? criteria.sort : 'recommended', category, near: { latitude: city.lat, longitude: city.lng }, radius_km: city.km, country: 'MX' }
        : { ...criteria, sort: criteria.sort ?? 'recommended', category, near: origin, country: region === 'Global' ? undefined : region, enabled: home });
    const { filteredProducts } = useProductFilters(feed.products);

    const { favorites, toggleFavorite } = useFavorites();
    const chat = useConversations();
    const { orders, actionRequiredCount } = useOrders();
    useNoticeLink();
    const notices = useUnreadNotifications(!!user);
    const { data: inbox } = useNotificationList(!!user && notices > 0);
    useSeenNotices(inbox?.notifications);
    const waiting = useMemo(() => (user ? waitingCount(chat.conversations, orders, user.id) : 0), [user, chat.conversations, orders]);
    const tasks = useMemo(
        () => (user ? agentTasks({ userId: user.id, orders, conversations: chat.conversations, notifications: inbox?.notifications ?? [] }) : []),
        [user, orders, chat.conversations, inbox],
    );

    // ---------- Selling ----------

    const sell = useSellSteps();
    const { isOpen: selling, open: openSell } = sell;
    const [seed, setSeed] = useState<SellSeed | null>(null);
    const startSelling = (s?: SellSeed) => { setSeed(s ?? null); openSell(); };
    const { createProduct } = useCreateProduct(user, {
        onCreated: () => { if (user) client.invalidateQueries({ queryKey: queryKeys.products.mine(user.id) }); },
    });
    const [readyFor, setReadyFor] = useState<string | null>(null);
    useEffect(() => {
        if (!user) { setReadyFor(null); return; }
        try {
            const at = resumeListing(user.id);
            if (at && !selling) openSell(SELL_STEPS.find(s => s === at));
        } catch {
            notify.error(t('toast.load_failed'));
        }
        setReadyFor(user.id);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, selling, t]);
    const loginToContinue = () => {
        if (selling && !user) {
            try {
                rememberGuestListing(sell.step);
            } catch {
                notify.error(t('toast.load_failed'));
                return;
            }
        }
        return login();
    };

    // ---------- The text field ----------

    const searching = pathname === '/buscar';
    const goSearch = (value: Criteria, cat = 'all') => {
        navigate(searchPath(value, cat));
        if (!origin && (value.radius_km || value.sort === 'nearest')) openPlace();
    };
    const onSaid = (found: Criteria) => {
        const now = searching ? searchFromParams(new URLSearchParams(search)) : { value: { q: '' } as Criteria, category: 'all' };
        goSearch(nextSearch(now.value, found), found.q ? 'all' : now.category);
    };

    // ---------- Moving around ----------

    useLayoutEffect(() => {
        if (moved !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        // Only a new page starts at the top; opening a sheet or changing a filter does not move it.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname]);

    useEffect(() => turnPage(pathname.replace(/^\/(chat|user)\/.+/, '/$1/…')), [pathname]);

    const inThread = /^\/chat\/[^/]+/.test(pathname);
    const ownHeader = pathname.startsWith('/product/') || inThread;
    const composer = home || searching;

    const homeElement = (
        <HomePage
            products={filteredProducts}
            loading={feed.isLoading}
            failed={!!feed.error}
            retry={() => { void feed.refetch(); }}
            hasMore={feed.hasMore}
            isLoadingMore={feed.isLoadingMore}
            onLoadMore={feed.loadMore}
            criteria={criteria}
            onCriteria={changeCriteria}
            category={category}
            onCategory={setCategory}
            area={city ? null : area}
            country={city ? c(city.name, city.nameEn, city.nameZh) : regionName(region, language)}
            onPlace={openPlace}
            rough={geo.rough}
            onExact={measureHere}
            tasks={tasks}
            favorites={favorites}
            onToggleFavorite={toggleFavorite}
            onBuy={goSearch}
            onSell={startSelling}
            onStock={(shop, budget) => navigate(`/mayoreo?tienda=${shop}&monto=${budget}`)}
            landing={landing && { city: city && c(city.name, city.nameEn, city.nameZh), wide: city && `/buy/${landing.category}/in/${ALL_MEXICO_SLUG}` }}
        />
    );

    const town = region === 'MX' ? geo.place?.area ?? geo.rough?.city ?? undefined : undefined;
    const wholesaleElement = <WholesalePage town={town} />;
    const wantedElement = <WantedPage town={town} onSell={startSelling} />;

    return (
        <div className="flex min-h-dvh flex-col bg-white font-sans text-gray-900 selection:bg-brand-200 selection:text-brand-900">
            <TopBar user={user} onLogin={openLoginModal} onSell={() => startSelling()} onMenu={() => setMenu(true)} waiting={waiting} notices={notices} hideOnMobile={ownHeader} />

            <div className={`relative flex w-full min-w-0 flex-1 flex-col ${composer ? 'pb-composer' : ''}`}>
                <React.Suspense fallback={<PageLoader />}>
                    <Routes>
                        <Route path="/" element={homeElement} />
                        <Route path="/buy/:category/in/:city" element={homeElement} />
                        <Route path="/buscar" element={<SearchPage origin={origin} from={geo.from} rough={geo.rough} onExact={measureHere} area={area} onPlace={openPlace} favorites={favorites} onToggleFavorite={toggleFavorite} onAsk={(p, question) => { void chat.contactSeller(p, 'ask', question); }} />} />
                        <Route path="/product/:id" element={<ProductPage origin={geo.from} locate={measureHere} onContactSeller={chat.contactSeller} onRequireLogin={openLoginModal} user={user} />} />
                        <Route path="/ventas" element={<SalesPage user={user} chat={chat} onSell={() => startSelling()} />} />
                        <Route path="/profile" element={<ProfilePage user={user} onUpdateUser={updateUser} onVerifyUser={markVerified} />} />
                        <Route path="/chat/:id?" element={<ChatPage chat={chat} user={user} />} />
                        <Route
                            path="/saved"
                            element={
                                <SavedPage
                                    origin={geo.from}
                                    onOpen={(value, cat, place, market) => {
                                        if (place || region !== market) geo.setPlace(place);
                                        navigate(searchPath(value, cat));
                                    }}
                                />
                            }
                        />
                        <Route path="/payment-success" element={<Navigate to="/orders?role=buyer" replace />} />
                        <Route path="/orders" element={<OrdersPage user={user} />} />
                        <Route path="/user/:id" element={<UserProfilePage currentUserId={user?.id} />} />
                        <Route path="/notifications" element={<NotificationsPage />} />
                        <Route path="/mayoreo" element={wholesaleElement} />
                        <Route path="/mayoreo/c/:slug" element={wholesaleElement} />
                        <Route path="/mayoreo/de/:thing" element={wholesaleElement} />
                        <Route path="/mayoreo/socios" element={<WholesalePartnersPage user={user} onLogin={openLoginModal} />} />
                        <Route path="/mayoreo/t/:slug" element={<GuidePage kind="tema" />} />
                        <Route path="/mayoreo/:code" element={<WholesaleProductPage />} />
                        <Route path="/guias" element={<GuidesPage />} />
                        <Route path="/guias/:slug" element={<GuidePage kind="guia" />} />
                        <Route path="/busco" element={wantedElement} />
                        <Route path="/busco/:slug" element={wantedElement} />
                        <Route path="/privacy-policy" element={<TextPage page="privacy" />} />
                        <Route path="/envios-y-devoluciones" element={<TextPage page="returns" />} />
                        <Route path="/terminos" element={<TextPage page="terms" />} />
                        <Route path="/contacto" element={<TextPage page="contact" />} />
                        <Route path="/eliminar-cuenta" element={<DeleteAccountPage />} />
                        <Route path="/delete-account" element={<Navigate to="/eliminar-cuenta" replace />} />
                        <Route path="/como-funciona" element={<HowItWorksPage onSellClick={() => startSelling()} />} />
                        <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                </React.Suspense>
            </div>

            {composer && !selling && (
                <Composer
                    placeholder={searching ? c('Más barato, con envío…', 'Cheaper, shipped…', '便宜点、要邮寄…') : c('¿Qué buscas o vendes?', 'Looking for or selling?', '想找什么，或卖什么？')}
                    onSearch={onSaid}
                    onSell={startSelling}
                    onWholesale={text => {
                        // "Termos por mayoreo" is a search for termos there; "surtir mi papelería" is not a search.
                        const q = /surtir/i.test(text) ? '' : text.replace(/\b(?:(?:al|por|de|en) (?:mayoreo|mayor)|al por mayor|mayoreo|wholesale|in bulk|bulk)\b|批发|进货|拿货/gi, ' ').replace(/\s+/g, ' ').replace(/^ ?(?:de|del|of) /i, '').trim().slice(0, 60);
                        navigate(q.length > 1 ? `/mayoreo?q=${encodeURIComponent(q)}` : '/mayoreo');
                    }}
                />
            )}

            <AccountMenu
                open={menu}
                onClose={() => setMenu(false)}
                user={user}
                onLogin={openLoginModal}
                onRegion={() => setWhere(true)}
                regionName={[area, regionName(region, language)].filter(Boolean).join(', ')}
                orders={actionRequiredCount}
                notices={notices}
            />
            <LocationSheet open={where} onClose={() => setWhere(false)} place={geo.place} choose={p => { geo.setPlace(p); if (p && city) navigate('/'); }} onCountry={() => { if (city) navigate('/'); }} />

            <React.Suspense fallback={null}>
                {selling && !isInitialising && (!user || readyFor === user.id) && (
                    <SellFlow
                        key={user?.id || 'guest'}
                        user={user}
                        seed={seed}
                        steps={sell}
                        onSignIn={openLoginModal}
                        onCreate={createProduct}
                        origin={origin}
                    />
                )}
                {isLoginModalOpen && <LoginModal isOpen={isLoginModalOpen} onClose={closeLoginModal} onLogin={loginToContinue} />}
            </React.Suspense>
        </div>
    );
};
