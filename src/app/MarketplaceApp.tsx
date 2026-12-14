import React, { useEffect, useMemo, useRef, useState } from 'react';
import { rememberGuestListing, resumeListing } from '@/features/products/listingDraft';
import { Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { Navbar } from '@/components/Navbar';
import { BottomNav, type NavTab } from '@/components/BottomNav';
import { useUnreadNotifications } from '@/features/notifications';
import { useLanguage } from '@/i18n';
import { useAuth } from '@/features/auth';
import { useGeolocation } from '@/features/location';
import { useProducts, useProductFilters, useFavorites, useCreateProduct } from '@/features/products';
import { normalizeCategory, ALL_CATEGORIES } from '@/features/products/categories';
import { useConversations } from '@/features/chat';
import { useOrders } from '@/features/orders';
import { notify } from '@/lib/toast';
import { getErrorMessage } from '@/lib/errors';
import { useUrlModal } from '@/lib/useUrlModal';
import { LocationSheet } from '@/components/LocationSheet';
import { REGION_CONFIG, useRegion } from '@/contexts/RegionContext';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import type { Criteria } from '@/features/discovery/intent';
import { PageLoader } from './PageLoader';

// Pages — code-split
const HomePage = React.lazy(() => import('@/pages/HomePage').then((m) => ({ default: m.HomePage })));
const ProductPage = React.lazy(() => import('@/pages/ProductPage').then((m) => ({ default: m.ProductPage })));
const ProfilePage = React.lazy(() => import('@/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const OrdersPage = React.lazy(() => import('@/pages/OrdersPage').then((m) => ({ default: m.OrdersPage })));
const ChatPage = React.lazy(() => import('@/pages/ChatPage').then((m) => ({ default: m.ChatPage })));
const UserProfilePage = React.lazy(() =>
    import('@/pages/UserProfilePage').then((m) => ({ default: m.UserProfilePage })),
);
const PrivacyPolicyPage = React.lazy(() => import('@/pages/PrivacyPolicyPage'));
const NotificationsPage = React.lazy(() =>
    import('@/pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })),
);
const HowItWorksPage = React.lazy(() =>
    import('@/pages/HowItWorksPage').then((m) => ({ default: m.HowItWorksPage })),
);

// Modals — code-split
const SellModal = React.lazy(() =>
    import('@/features/products/components/SellModal').then((m) => ({ default: m.SellModal })),
);
const LoginModal = React.lazy(() =>
    import('@/features/auth/components/LoginModal').then((m) => ({ default: m.LoginModal })),
);
const SavedPage = React.lazy(() => import('@/pages/SavedPage'));

const viewFromPath = (path: string): NavTab => {
    if (path.startsWith('/chat')) return 'chat-list';
    if (path.startsWith('/orders')) return 'chat-list';
    if (path.startsWith('/saved')) return 'saved';
    if (path.startsWith('/profile') || path.startsWith('/verify')) return 'profile';
    if (path.startsWith('/product')) return 'product';
    if (path === '/' || path.startsWith('/buy/')) return 'home';
    return 'other';
};

/**
 * Marketplace shell: navigation chrome, routes and global modals.
 * All data flows through feature hooks; pages receive plain props.
 */
export const MarketplaceApp: React.FC = () => {
    const { t, language } = useLanguage();
    const navigate = useNavigate();
    const { pathname } = useLocation();

    const {
        user,
        login,
        updateUser,
        markVerified,
        isLoginModalOpen,
        openLoginModal,
        closeLoginModal,
        isInitialising,
    } = useAuth();
    const { region } = useRegion();
    const geo = useGeolocation(region);
    const origin = geo.location;
    const [where, setWhere] = useState(false);
    const client = useQueryClient();
    const [selectedCategory, setSelectedCategory] = useState('all');
    const [criteria, setCriteria] = useState<Criteria>({ q: '' });
    useEffect(() => {
        if (!where && !origin && (criteria.radius_km || criteria.sort === 'nearest')) {
            setCriteria((prev) => ({
                ...prev,
                radius_km: undefined,
                sort: prev.sort === 'nearest' ? undefined : prev.sort,
            }));
        }
    }, [where, origin, criteria.radius_km, criteria.sort]);
    const feed = useProducts(origin, {
        ...criteria,
        category: selectedCategory,
        near: origin,
        country: region === 'Global' ? undefined : region,
    });
    const filters = useProductFilters(feed.products, origin);
    const { favorites, toggleFavorite } = useFavorites();
    const chat = useConversations();
    const { actionRequiredCount } = useOrders();
    const notificationCount = useUnreadNotifications(!!user);

    // The sell sheet lives in the URL (`?sell=1`) so the back button closes it and deep links open it.
    const { isOpen: isSellModalOpen, open: openSellModal, close: closeSellModal } = useUrlModal('sell');

    const { createProduct } = useCreateProduct(user, {
        onCreated: () => {
            if (user) client.invalidateQueries({ queryKey: queryKeys.products.mine(user.id) });
            // Land on the seller profile with the sheet closed, without stacking history entries.
            navigate('/profile', { replace: true });
        },
    });

    useEffect(() => {
        document.title = 'DESCU';
    }, [language]);

    const lastToastedError = useRef<unknown>(null);
    useEffect(() => {
        if (feed.error && feed.error !== lastToastedError.current) {
            lastToastedError.current = feed.error;
            notify.error(`${t('toast.load_failed')}: ${getErrorMessage(feed.error)}`);
        }
    }, [feed.error, t]);

    const currentView = useMemo(() => viewFromPath(pathname), [pathname]);

    // /buy/{category}/in/{city}: the SEO landing pages render the feed with that category selected
    // (crawlers get static HTML from api/prerender.ts; people get the live feed at the same URL).
    const productView = currentView === 'product';
    const landingMatch = pathname.match(/^\/buy\/([^/]+)\/in\/[^/]+$/);
    const landingCategory = landingMatch ? decodeURIComponent(landingMatch[1]).toLowerCase() : null;
    useEffect(() => {
        if (landingCategory === null) return;
        setSelectedCategory(landingCategory === 'all' ? ALL_CATEGORIES : normalizeCategory(landingCategory));
    }, [landingCategory]);

    const handleSellClick = openSellModal;
    const [readyFor, setReadyFor] = useState<string | null>(null);
    useEffect(() => {
        if (!user) {
            setReadyFor(null);
            return;
        }
        try {
            if (resumeListing(user.id) && !isSellModalOpen) openSellModal();
        } catch {
            notify.error(t('toast.load_failed'));
        }
        setReadyFor(user.id);
    }, [user, isSellModalOpen, openSellModal, t]);
    const loginToContinue = () => {
        if (isSellModalOpen && !user) {
            try {
                rememberGuestListing();
            } catch {
                notify.error(t('toast.load_failed'));
                return;
            }
        }
        return login();
    };

    const homeElement = (
        <HomePage
            sortedProducts={filters.filteredProducts}
            selectedCategory={selectedCategory}
            setSelectedCategory={setSelectedCategory}
            isLoadingLoc={false}
            failed={!!feed.error}
            retry={() => feed.refetch()}
            isLoadingProducts={feed.isLoading}
            permissionDenied={false}
            searchQuery={criteria.q}
            discovery={{
                value: criteria,
                apply: setCriteria,
                near: origin,
                category: selectedCategory,
                choose: setSelectedCategory,
                locate: () => setWhere(true),
            }}
            onSellClick={handleSellClick}
            hasMore={feed.hasMore}
            isLoadingMore={feed.isLoadingMore}
            onLoadMore={feed.loadMore}
            favorites={favorites}
            onToggleFavorite={toggleFavorite}
        />
    );

    return (
        <div className="min-h-dvh bg-white flex flex-col font-sans text-gray-900 selection:bg-brand-100 selection:text-brand-900">
            <Navbar
                hideOnMobile={productView}
                hasArea={!!origin}
                user={user}
                onLogin={login}
                onSellClick={handleSellClick}
                area={geo.place?.label || REGION_CONFIG[region].name}
                onLocation={() => setWhere(true)}
                onProfileClick={() => navigate('/profile')}
                onLogoClick={() => navigate('/')}
                onChatClick={() => navigate('/chat')}
                unreadCount={chat.unreadCount}
                notificationCount={notificationCount}
            />

            <div className={`flex-1 flex flex-col relative min-w-0 w-full md:pb-0 ${productView ? '' : 'pb-bottom-nav'}`}>
                <React.Suspense fallback={<PageLoader />}>
                    <Routes>
                        <Route path="/" element={homeElement} />
                        <Route path="/buy/:category/in/:city" element={homeElement} />
                        <Route
                            path="/product/:id"
                            element={
                                <ProductPage
                                    origin={origin}
                                    locate={() => setWhere(true)}
                                    products={feed.products}
                                    onContactSeller={chat.contactSeller}
                                    onRequireLogin={openLoginModal}
                                    user={user}
                                />
                            }
                        />
                        <Route
                            path="/profile"
                            element={
                                <ProfilePage
                                    user={user}
                                    products={feed.products}
                                    onLogin={login}
                                    onUpdateUser={updateUser}
                                    onVerifyUser={markVerified}
                                    onBoostProduct={(id) => feed.patchProduct(id, { is_promoted: true })}
                                    favorites={favorites}
                                    allProducts={filters.filteredProducts}
                                />
                            }
                        />
                        <Route
                            path="/chat/:id?"
                            element={
                                <ChatPage
                                    conversations={chat.conversations}
                                    user={user}
                                    onLogin={login}
                                    onSendMessage={chat.sendMessage}
                                />
                            }
                        />
                        <Route
                            path="/saved"
                            element={
                                <SavedPage
                                    origin={origin}
                                    onOpen={(v, category, place, market) => {
                                        setCriteria(v);
                                        setSelectedCategory(category);
                                        if (place || region !== market) geo.setPlace(place);
                                        navigate('/');
                                    }}
                                />
                            }
                        />
                        <Route path="/payment-success" element={<Navigate to="/orders?role=buyer" replace />} />
                        <Route path="/orders" element={<OrdersPage user={user} />} />
                        <Route path="/user/:id" element={<UserProfilePage currentUserId={user?.id} />} />
                        <Route path="/notifications" element={<NotificationsPage />} />
                        <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
                        <Route path="/como-funciona" element={<HowItWorksPage onSellClick={handleSellClick} />} />
                        <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                </React.Suspense>
            </div>

            {!productView && <BottomNav
                currentView={currentView}
                onChangeView={(view) => {
                    if (view === 'home' && currentView === 'home') {
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                        return;
                    }
                    if (view === 'home') navigate('/');
                    if (view === 'saved') navigate('/saved');
                    if (view === 'profile') navigate('/profile');
                    if (view === 'chat-list') navigate('/chat');
                }}
                onSellClick={handleSellClick}
                unreadCount={chat.unreadCount}
                orderCount={actionRequiredCount}
                user={user}
            />}

            <React.Suspense fallback={null}>
                {isSellModalOpen && !isInitialising && (!user || readyFor === user.id) && (
                    <SellModal
                        key={user?.id || 'guest'}
                        onSignIn={openLoginModal}
                        isOpen={isSellModalOpen}
                        onClose={closeSellModal}
                        onSubmit={createProduct}
                        user={user}
                        userLocation={origin}
                    />
                )}
                {isLoginModalOpen && (
                    <LoginModal isOpen={isLoginModalOpen} onClose={closeLoginModal} onLogin={loginToContinue} />
                )}
                <LocationSheet
                    open={where}
                    onClose={() => setWhere(false)}
                    place={geo.place}
                    choose={geo.setPlace}
                />
            </React.Suspense>
        </div>
    );
};
