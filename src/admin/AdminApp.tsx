import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AdminLogin } from './pages/AdminLogin';
import { AdminLayout } from './components/AdminLayout';
import { Dashboard } from './pages/Dashboard';
import { ProductList } from './pages/ProductList';
import { UserList } from './pages/UserList';
import { MessageMonitor } from './pages/MessageMonitor';
import { Reports } from './pages/Reports';
import { Settings } from './pages/Settings';
import { ProductReview } from './pages/ProductReview';
import DisputeList from './pages/DisputeList';
import OrderList from './pages/OrderList';
import PayoutManagement from './pages/PayoutManagement';
import { Verifications } from './pages/Verifications';
import { WholesaleProducts } from './pages/WholesaleProducts';
import { WholesaleOrders } from './pages/WholesaleOrders';
import { WholesaleChats } from './pages/WholesaleChats';
import { WholesalePartners } from './pages/WholesalePartners';
import { WholesalePromo } from './pages/WholesalePromo';
import { Numbers } from './pages/Numbers';
import { ContentPages } from './pages/ContentPages';
import { BuyRequests } from './pages/BuyRequests';
import { HotWords } from './pages/HotWords';
import { Promos } from './pages/Promos';
import { UserReports } from './pages/UserReports';
import { useAdminLanguage } from './i18n';

export const AdminApp: React.FC = () => {
    useAdminLanguage();
    return (
        <>
            <Toaster />
            <Routes>
                <Route path="login" element={<AdminLogin />} />
                <Route path="" element={<AdminLayout />}>
                    <Route index element={<Navigate to="dashboard" replace />} />
                    <Route path="dashboard" element={<Dashboard />} />
                    <Route path="products" element={<ProductList />} />
                    <Route path="users" element={<UserList />} />
                    <Route path="messages" element={<MessageMonitor />} />
                    <Route path="numbers" element={<Numbers />} />
                    <Route path="pages" element={<ContentPages />} />
                    <Route path="busco" element={<BuyRequests />} />
                    <Route path="hot-words" element={<HotWords />} />
                    <Route path="promo" element={<Promos />} />
                    <Route path="reports" element={<Reports />} />
                    <Route path="settings" element={<Settings />} />
                    <Route path="reviews" element={<ProductReview />} />
                    <Route path="orders" element={<OrderList />} />
                    <Route path="disputes" element={<DisputeList />} />
                    <Route path="payouts" element={<PayoutManagement />} />
                    <Route path="verifications" element={<Verifications />} />
                    <Route path="mayoreo" element={<WholesaleProducts />} />
                    <Route path="mayoreo-promo" element={<WholesalePromo />} />
                    <Route path="mayoreo-socios" element={<WholesalePartners />} />
                    <Route path="mayoreo-chats" element={<WholesaleChats />} />
                    <Route path="mayoreo-chats/:id" element={<WholesaleChats />} />
                    <Route path="mayoreo-orders" element={<WholesaleOrders />} />
                    <Route path="mayoreo-orders/:id" element={<WholesaleOrders />} />
                    <Route path="user-reports" element={<UserReports />} />
                </Route>
            </Routes>
        </>
    );
};
