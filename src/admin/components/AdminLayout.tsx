import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { AdminSidebar } from '../components/AdminSidebar';
import { supabase } from '../../services/supabase';
import { adminApi, AdminApiError } from '../services/adminApi';
import { dontCount } from '@/lib/events';
import { DescuLogo } from '@/components/DescuLogo';
import { Menu, User } from 'lucide-react';

export const AdminLayout: React.FC = () => {
    const drawer = React.useRef<HTMLDialogElement>(null);
    const [menuOpen, setMenuOpen] = useState(false);
    const mobile = React.useSyncExternalStore(React.useCallback((update) => {
        const mq = window.matchMedia('(max-width: 767px)');
        mq.addEventListener('change', update);
        return () => mq.removeEventListener('change', update);
    }, []), () => window.matchMedia('(max-width: 767px)').matches);
    useEffect(() => {
        if (!mobile) setMenuOpen(false);
        else if (menuOpen) drawer.current?.showModal();
        else drawer.current?.close();
    }, [menuOpen, mobile]);
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [adminInfo, setAdminInfo] = useState<any>(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const navigate = useNavigate();

    useEffect(() => {
        let current = true;
        adminApi.getAdminInfo().then(result => {
            // What the team does on the site says nothing about customers.
            dontCount();
            if (current) setAdminInfo(result.data);
        }).catch(error => {
            if (!current) return;
            if (error instanceof AdminApiError && [401, 403].includes(error.status)) {
                navigate('/admin/login', { replace: true });
            } else {
                setFailed(true);
            }
        });
        return () => { current = false; };
    }, [navigate, attempt]);

    const handleLogout = async () => {
        if (confirm('确定要退出登录吗？')) {
            await supabase.auth.signOut();
            navigate('/admin/login');
        }
    };

    if (failed) {
        return <div className="min-h-screen grid place-items-center text-center">
            <div role="alert">
                <p>暂时无法验证管理员权限</p>
                <button className="mt-4 rounded-xl bg-brand-600 px-5 py-3 text-white" onClick={() => {
                    setFailed(false);
                    setAttempt(n => n + 1);
                }}>重试</button>
            </div>
        </div>;
    }
    if (!adminInfo) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="text-center">
                    <div className="w-16 h-16 border-4 border-orange-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                    <p className="text-gray-600">正在验证管理员权限...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="flex h-dvh bg-gray-50">
            {mobile ? (
                <dialog ref={drawer} className="m-0 h-dvh max-h-none p-0 backdrop:bg-black/40" aria-label="DESCU"
                    onClose={() => setMenuOpen(false)}
                    onClick={e => { if (e.target === e.currentTarget || (e.target as Element).closest('a')) setMenuOpen(false); }}>
                    <AdminSidebar isCollapsed={false} onToggleCollapse={() => setMenuOpen(false)} onLogout={handleLogout} />
                </dialog>
            ) : <AdminSidebar
                isCollapsed={isCollapsed}
                onToggleCollapse={() => setIsCollapsed(!isCollapsed)}
                onLogout={handleLogout}
            />}

            {/* Main Content */}
            <div className="flex-1 flex flex-col overflow-hidden">
                {/* Header */}
                <header className="bg-white border-b border-gray-200 px-3 py-2 md:px-6 md:py-4 flex items-center gap-3 md:justify-end">
                    <button type="button" aria-label="展开侧栏" aria-expanded={menuOpen} className="md:hidden flex items-center gap-3 min-h-11" onClick={() => setMenuOpen(true)}>
                        <Menu size={22} /><DescuLogo wordmark="hidden" />
                    </button>
                    <div className="flex min-w-0 ml-auto items-center gap-4">
                        {/* Admin Profile */}
                        <div className="flex min-w-0 items-center gap-3">
                            <div className="min-w-0 text-right">
                                <p className="text-sm font-medium text-gray-900 truncate">
                                    {adminInfo?.email || '管理员'}
                                </p>
                                <p className="text-xs text-gray-500">
                                    {adminInfo?.role === 'super_admin' ? '超级管理员' : '管理员'}
                                </p>
                            </div>
                            <div className="shrink-0 w-10 h-10 bg-orange-600 rounded-full flex items-center justify-center">
                                <User className="w-5 h-5 text-white" />
                            </div>
                        </div>
                    </div>
                </header>

                {/* Content Area */}
                <main className="flex-1 min-w-0 overflow-y-auto p-3 md:p-6 max-md:[&_h1]:text-2xl max-md:[&_.glass-panel]:p-3">
                    <Outlet />
                </main>
            </div>
        </div>
    );
};
